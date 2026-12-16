import {
  BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, MathUtils, Mesh,
  Quaternion, Vector3, type MeshStandardMaterial, type Object3D,
} from 'three';
import { place } from './parts';
import { morphNormals } from './dynamic-normals';

const bell=(n:number)=>Math.exp(-n*n);
const {lerp,smoothstep:ease,clamp}=MathUtils;
const {sin,cos}=Math;
type Last={p:Float32Array;index:Uint16Array};
let hand:Last;

// The same continuous hand is cut for every glove. Coordinates are measured
// from the wrist towards the thumb, fingertips and dorsum, respectively.
export async function loadGlove(){
  if(hand)return;
  const response=await fetch(`${import.meta.env.BASE_URL}media/glove.bin`);
  if(!response.ok||!response.body)throw Error('Missing glove last');
  const stream=response.body.pipeThrough(new DecompressionStream('deflate'));
  const buf=await new Response(stream).arrayBuffer(),view=new DataView(buf);
  if(view.getUint32(0)!==0x4c424732)throw Error('Unknown glove pattern');
  const n=view.getUint32(4,true),f=view.getUint32(8,true);
  const words=new Uint16Array(buf,12),p=new Float32Array(3*n),index=new Uint16Array(3*f);
  let at=0;
  for(let d=0;d<6;d++){
    let sum=0;
    for(let i=0;i<(d<3?n:f);i++){
      sum=(sum+words[at++])&65535;
      if(d<3)p[3*i+d]=((sum<<16)>>16)*(d===1?-1:1)/128;
      else index[3*i+d-3]=sum;
    }
  }
  hand={p,index};
}

// Joint centres in the sculpt, including its splayed little finger.
// Z is measured at the middle of the pad, not at the fingernail.
const axes=[
  [[92,32,1],[110,35,3],[125,40,2],[141,45,2],[154,48,-2],[169,52,-8],[183,54,-12],[192,54,-14]],
  [[92,10,3],[112,10,4],[131,12,4],[148,14,3],[160,15,0],[176,17,-6],[193,18,-13],[206,18,-14]],
  [[91,-10,-1],[112,-11,0],[126,-12,.7],[142,-14,0],[152,-14,-4],[167,-14,-11],[182,-12,-19],[195,-12,-21]],
  [[84,-29,-6],[105,-35,-6],[115,-39,-8],[126,-42,-10],[140,-47,-14],[152,-49,-18],[168,-51,-20]],
];
const starts=[101,101,98,91],ends=[191.2,205.9,194.7,167.2];
const across=[32,10.48,-9.98,-28.87],breadths=[10.52,10.16,9.43,8.52];
const lower=[-10.87,-9.78,-8.93,-9.49],upper=[11.18,10.31,9.46,8.25];
const thumbAxis=new CatmullRomCurve3([[29,23,-14],[43,37,-12],[56,55,-14],
  [67,75,-21],[79,99,-24],[89,113,-24]].map(k=>new Vector3(...k)));
const thumbGuide=Array.from({length:101},(_,i)=>thumbAxis.getPointAt(i/100));

function landmark(j:number,h:number){
  const line=axes[j];
  let i=1;
  while(i<line.length-1&&line[i][0]<h)i++;
  const [a,x,z]=line[i-1],[b,x1,z1]=line[i];
  const t=(h-a)/(b-a);
  return [lerp(x,x1,t),lerp(z,z1,t)];
}

function opposition(fitter:boolean,r:number,release:number,rest:number){
  const pressure=r-21;
  const closed=fitter?
    [[22,-65,-12],[32,-52,-20],[43,-33,-29],[45,-16,-35.4],[42,-4,-36.8],[34,10,-35.5]]:
    [[23,-63,3],[34,-51,0],[43,-42,-7],[44,-33,-20],[37,-22,-31-pressure],[20,-12,-36-pressure]];
  const clear=fitter?
    [[22,-65,-12],[36,-52,-19],[48,-35,-30],[54,-19,-40],[54,-4,-42],[51,8,-40]]:
    [[23,-63,3],[35,-53,0],[47,-48,-6],[56,-46,-16],[57,-42,-25],[54,-36,-31]];
  const loose=fitter?
    [[22,-65,-12],[35,-54,-16],[49,-41,-21],[58,-25,-22],[62,-10,-21],[62,3,-17]]:
    [[23,-63,3],[36,-53,3],[48,-43,3],[57,-25,0],[61,-9,-5],[61,9,-7]];
  const curve=new CatmullRomCurve3(closed.map((p,i)=>
    new Vector3(...p).lerp(new Vector3(...clear[i]),release).lerp(new Vector3(...loose[i]),rest)));
  return thumbGuide.map((src,i)=>{
    const t=i/100,q=new Quaternion().setFromUnitVectors(thumbAxis.getTangentAt(t),curve.getTangentAt(t));
    return {src,q,centre:curve.getPointAt(t)};
  });
}

// Parallel transport of a section along the phalanges. An open hand keeps
// the arc lengths of the closed grip. Only the two interphalangeal joints
// and the proximal knuckle turn when the fingertips leave the metal.
function arc(j:number,r:number,fitter:boolean,release:number,rest:number,unload:number){
  const start=(fitter?[-.385,-.376,-.4,-.511]:[-.071,-.035,-.08,-.225])[j];
  const sweep=(fitter?[2.67,2.88,2.73,2.4]:[2.97,3.105,2.96,2.67])[j];
  const base=r+breadths[j]+.61-(fitter?[.38,0,0,.68][j]:0);
  const straighten=release*(1-rest)+rest*(.77-.039*j);
  const span=sweep*(1-.947*straighten-.102*unload);
  let a=start,y=base*cos(a),z=base*sin(a);
  const path:{a:number;y:number;z:number}[]=[];
  for(let i=0;i<=100;i++){
    const t=i/100;
    const hinge=.118*t+.53*ease(t,.29,.51)+.352*ease(t,.597,.813);
    const angle=start+span*lerp(t,hinge,.82*release)+.135*release*(fitter?1:-.83)*ease(t,0,.25);
    if(i){
      const midpoint=.5*(angle+a);
      y-=base*sweep*sin(midpoint)/100;
      z+=base*sweep*cos(midpoint)/100;
    }
    path.push({y,z,a:angle});
    a=angle;
  }
  return (t:number)=>{
    const i=clamp(Math.floor(t*100),0,99),s=100*t-i;
    const a=path[i],b=path[i+1];
    return {y:lerp(a.y,b.y,s),z:lerp(a.z,b.z,s),angle:lerp(a.a,b.a,s)};
  };
}

// A vertical tool rests diagonally across the palm. The wrist lies
// below the grip centre, while the finger pads stay on horizontal rings.
export const palmPitch=(side:number)=>side>0?.305:0;

const morphs=['Lift index and middle','Lift ring and little','Open proximal joints','Clear handle','Full extension','Resting hand','Thumb release','Thumb opposition'];
const cache=new Map<number,BufferGeometry>();
function makePattern(radius:number,side:number,fitter:boolean){
  const key=radius*side;
  const known=cache.get(key);
  if(known)return known;
  const n=hand.p.length/3,geo=new BufferGeometry();
  const base=new Float32BufferAttribute(new Float32Array(hand.p.length),3);
  const regions=new Float32Array(n),coords=new Float32Array(2*n),colours=new Float32Array(n*3);
  const point=new Vector3(),tint=new Color(),input=new Vector3();
  const index=hand.index.slice();
  if((fitter?side:-side)<0)for(let k=0;k<index.length;k+=3){
    const t=index[k];index[k]=index[k+1];index[k+1]=t;
  }
  geo.setIndex(Array.from(index));
  geo.setAttribute('position',base);
  const targets=morphs.map(name=>{
    const a=base.clone();a.name=name;return a;
  });
  const grips=[0,1,1,0,0,0,0],opening=[0,0,0,1/3,2/3,1,1];
  const shapes=opening.map((open,m)=>axes.map((_,j)=>{
    const turn=open+(.156-.112*j)*open*(1-open);
    const unload=grips[m]*(m===(j<2?1:2)?1:0);
    return {line:arc(j,radius,fitter,turn,m===6?1:0,unload),open:turn,unload};
  }));
  const thumb=[opposition(fitter,radius,0,0),opposition(fitter,radius,1,0),opposition(fitter,radius,1,1)];
  for(let i=0;i<n;i++){
    const x=hand.p[i*3],h=hand.p[i*3+1],b=hand.p[i*3+2];
    const w=ease(h,-10,83),dorsal=ease(b,0,13);
    const u=(x-2*w)*lerp(1.09,.947,w);
    const arm=fitter?-82:-83;
    const f=arm+(fitter?.729:.805)*h;
    const palmDepth=lerp(fitter?0:16,radius+11.15,ease(h,2,91));
    const dart=(bell((x-15-.056*h)/1.58)+bell((x+14+.051*h)/1.58)+bell(x/1.49))
      *ease(h,6,23)*(1-ease(h,72,93))*dorsal;
    const wrist=bell((h+1-.094*x)/2.9)+.7*bell((h-9+.052*x)/2.7);
    const tension=bell((h-54+.61*x)/3.3)*bell((x+19)/21)+.53*bell((h-40-.64*x)/3);
    const thenar=bell((x-25)/15)*bell((h-48)/25)*(1-dorsal);
    const knuckles=across.reduce((d,q)=>d+bell((u-q)/8),0)*bell((h-98)/18);
    const depth=palmDepth+(b+4.46*bell((h-53)/35))*lerp(1.12,.93,w)
      +2.46*dart+(3.4*knuckles-.91)*dorsal-2.8*thenar-(1.4*wrist+1.29*tension)*Math.tanh(b*.11);
    const thumbWeight=ease(x,23+.265*h,42+.199*h)*ease(h,21,58)*(1-ease(h,115,133));
    const j=x>22+.23*Math.max(0,h-106)?0:x>=0?1:x> -27-.09*Math.max(0,h-110)?2:3;
    const little=j===3;
    const bend=ease(h,starts[j]-13,starts[j]+18)*(1-thumbWeight);
    const t=clamp((h-starts[j])/(ends[j]-starts[j]),-.19,1);
    const [axis,d]=landmark(j,h);
    const finger=x-axis,back=b-d;
    const pip=bell((t-.404)/.065),dip=bell((t-.702)/.069);
    const crease=bell((t-.46-.001*finger)/.022)+bell((t-.754+.0018*finger)/.023);
    const ruffle=.8*bell((t-.359+.0022*finger)/.02)+.52*bell((t-.655-.0014*finger)/.017);
    const pad=ease(-back,1,6),peak=ease(back,0,7);
    const dorsalSeam=bell((Math.abs(finger)-breadths[j]*.82)/1.17)*peak;
    const bulge=peak*(1.73*pip+1.11*dip+.78*dorsalSeam-1.42*crease-.89*ruffle)
      +pad*(.72*crease+.56*ruffle);
    const seam=bell((Math.abs(finger)-breadths[j]*.86)/1.35)*ease(back,-1,4);
    let at=0;
    if(thumbWeight){
      input.set(x,h,b);
      let nearest=Infinity;
      for(let k=0;k<thumbGuide.length;k++){
        const d=thumbGuide[k].distanceToSquared(input);
        if(d<nearest){nearest=d;at=k}
      }
    }
    // Motion and lighting are shared across the webs. No separate finger
    // cylinders, thumb cap or floating fingers when the palm turns over.
    regions[i]=thumbWeight>.95&&at>41?5:h>(little?119:126)&&thumbWeight<.01?j+1:0;
    coords[i*2]=(x+60)*.0063+.0017*b;coords[i*2+1]=(h+50)*.0042;
    const shade=lerp(1+.48*dart-.31*wrist-.15*tension,.92+.23*seam-.36*crease-.21*ruffle+.14*pip,bend);
    const baseTint=fitter?0x593528:radius===20?0x5c3c2a:0x684331;
    tint.setHex(baseTint).multiplyScalar(shade*(.82+.18*dorsal));
    if(h<2)tint.multiplyScalar(.75);
    if(thumbWeight)tint.multiplyScalar(1-.14*thumbWeight*bell((at-68)/3));
    colours[3*i]=tint.r;colours[3*i+1]=tint.g;colours[3*i+2]=tint.b;
    for(let m=0;m<=targets.length;m++){
      const target=m?targets[m-1]:base;
      const shape=shapes[m>=7?0:m][j];
      let acrossBar=u,forward=f,up=depth;
      if(bend){
        const {y,z,angle}=shape.line(t);
        const knuckle=1.69*pip+1.41*dip;
        const fit=clamp(t,0,1);
        const compress=lerp(.96,.86,fit)-.043*crease;
        const wide=(little?1.13:.974)*(.99-.028*crease);
        const contact=back*compress+bulge+knuckle-.98*fit+1.47*shape.unload*fit;
        const splay=shape.open*(1.5-j)*fit*(fitter?1.54:2.5);
        const lane=across[j]+clamp(finger*wide,lower[j],upper[j])+splay;
        const slope=lerp(.08,.15,shape.open);
        acrossBar=lerp(u,lane,bend);
        forward=lerp(f,z+contact*sin(angle)+slope*finger*.24,bend);
        up=lerp(depth,y+contact*cos(angle),bend);
      }
      if(thumbWeight){
        const {src,q,centre}=thumb[m===7?1:m===8?2:0][at];
        point.copy(input).sub(src).applyQuaternion(q).multiplyScalar(1-.09*bell((at-65)/3.7)).add(centre);
        acrossBar=lerp(acrossBar,point.x,thumbWeight);
        forward=lerp(forward,point.y,thumbWeight);
        up=lerp(up,point.z,thumbWeight);
      }
      if(fitter){
        // Roll the proximal half of the palm into the wrist, fading
        // out before the metacarpal heads and the opposing thumb.
        const angle=palmPitch(side)*(1-ease(h,9,83))*(1-thumbWeight);
        const run=forward*cos(angle)-acrossBar*sin(angle);
        acrossBar=forward*sin(angle)+acrossBar*cos(angle);
        forward=run;
      }
      const clearance=(radius+(fitter?.457:.56))*(m===8?1-thumbWeight:1);
      const radial=Math.hypot(forward,up);
      if(radial<clearance){
        if(!bend&&thumbWeight<.3)up=Math.sqrt(clearance*clearance-forward*forward);
        else {forward*=clearance/radial;up*=clearance/radial;}
      }
      if(fitter)target.setXYZ(i,forward*.001,acrossBar*.001,side*up*.001);
      else target.setXYZ(i,-side*acrossBar*.001,up*.001,forward*.001);
    }
  }
  geo.setAttribute('uv',new Float32BufferAttribute(coords,2));
  geo.setAttribute('color',new Float32BufferAttribute(colours,3));
  geo.setAttribute('digit',new Float32BufferAttribute(regions,1));
  geo.computeVertexNormals();
  geo.morphAttributes.position=targets;
  morphNormals(geo);
  cache.set(key,geo);
  return geo;
}

// A turned leather keeper bridges the moving glove and the coat lining.
// Its two rolled edges and press stud stay on the carpal bones. No
// knuckle weight should ever stretch this part when the hand opens.
const bands=new Map<number,BufferGeometry>();
function wristKeeper(side:number,r:number,fitter:boolean){
  const key=side*r;
  const known=bands.get(key);
  if(known)return known;
  const g=new BufferGeometry(),xyz:number[]=[],tri:number[]=[],rgb:number[]=[],uv:number[]=[];
  const base=fitter?-82:-83;
  const color=new Color();
  function point(x:number,h:number,b:number,dye:number,shade:number){
    const z=(fitter?0:16)+b;
    if(fitter)xyz.push((base+h)*.001,x*.001,z*side*.001);
    else xyz.push(-side*x*.001,z*.001,(base+h)*.001);
    uv.push(x*.005,h*.009);
    color.setHex(dye).multiplyScalar(shade);
    rgb.push(color.r,color.g,color.b);
  }
  function quad(k:number,stride:number,reverse=false){
    const j=k-stride;
    if(reverse)tri.push(j-1,k-1,j,j,k-1,k);
    else tri.push(j-1,j,k-1,j,k,k-1);
  }
  const profile=[[-18,-9,.45],[-19,-2,.54],[-19,.9,.71],[-18,2,1.12],[-16,2.1,1],
    [-15,1,.62],[-14.3,1.45,1.34],[-13.4,1.26,.78],[-10,1.5,.95],[-5,1.73,1],
    [-2,1.4,.74],[-1.1,1.66,1.25],[0,.66,.54],[.9,1.8,.89],[2.5,2.1,1.23],
    [3.4,1,.92],[3.6,-1,.71],[2,-9,.45]];
  const cols=108;
  for(const [j,[h,lift,tone]] of profile.entries())for(let k=0;k<=cols;k++){
    const a=2*Math.PI*k/cols,tab=bell((a-1.42)/.51);
    const bias=1.6*cos(a+.44)-.98*sin(3*a);
    const thickness=lift+2.25*tab+.64*sin(3*a+.47);
    const stitch=(j===6||j===11)&&k%3;
    point(.8+(36.1+thickness)*cos(a),h+bias+tab*(h+9)*.39,
      (28.2+thickness)*sin(a)+.72,stitch?0xb48658:fitter?0x472a20:0x503329,tone);
    if(k&&j)quad(xyz.length/3-1,cols+1,fitter?side<0:side>0);
  }
  const stud=[[6.2,29,.54],[7,32,.54],[6.8,33,1.11],[5.7,33.6,1.26],
    [4.9,33.5,.48],[4,34,.97],[2,34.8,1.23],[.04,34.9,1.08]];
  for(const [j,[r,h,tone]] of stud.entries())for(let k=0;k<=28;k++){
    const a=2*Math.PI*k/28,u=r*cos(a);
    point(5.4+u,-8+r*sin(a),h-.092*u,0xc59655,tone);
    if(k&&j)quad(xyz.length/3-1,29,fitter?side>0:side<0);
  }
  g.setIndex(tri);
  g.setAttribute('position',new Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setAttribute('color',new Float32BufferAttribute(rgb,3));
  g.computeVertexNormals();
  if(fitter)g.rotateZ(palmPitch(side));
  bands.set(key,g);
  return g;
}

export function tailoredHand(parent:Object3D,side:number,r:number,material:MeshStandardMaterial){
  const fitter=r===26;
  const mesh=place(parent,new Mesh(makePattern(r,side,fitter),material));
  mesh.name=fitter?'Fitted leather':'Palm leather';
  place(parent,new Mesh(wristKeeper(side,r,fitter),material)).name='Glove keeper';
  const w=mesh.morphTargetInfluences!;
  return (lift:number,last:number,clear:number,rest:number,thumb=clear)=>{
    w[0]=lift*(1-clear);w[1]=last*(1-clear);
    for(let i=0;i<3;i++)w[i+2]=Math.max(0,1-Math.abs(3*clear-i-1))*(1-rest);
    w[5]=rest;w[6]=thumb*(1-rest);w[7]=rest;
  };
}
