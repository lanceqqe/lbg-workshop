import { fabric } from './textiles';
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Uint16BufferAttribute,
  type MeshStandardMaterial, type SkinnedMesh,
} from 'three';
import { builds } from './build';
import type { Role } from './rounds';
import { finish } from './parts';
import { trouserPattern } from './trousers';
import { finishCoat } from './worsted';

const {smoothstep:ease,lerp}=MathUtils;
const tau=Math.PI*2;
const bell=(n:number)=>Math.exp(-n*n);
const sat=(u:number)=>Math.min(1,Math.max(0,u));
const power=(a:number,n:number)=>Math.sign(a)*Math.abs(a)**n;

// Pattern heights and radii in mm. Each station has its own chest, waist,
// balance at the seat, front overlap, hem, collar, lapels and fastenings.
const styles={
  1:{hem:886,tail:26,break:1283,lapel:47,neck:55,shirt:0xc2ac8c,velvet:0x513834,trim:0x996547,tie:0x743838},
  2:{hem:956,tail:32,break:1307,lapel:28,neck:48,shirt:0xdec89e,velvet:0x193737,trim:0xb99362,tie:0x822b39},
  4:{hem:929,tail:13,break:1311,lapel:24,neck:61,shirt:0xd9bf95,velvet:0x5c392a,trim:0x95613b,tie:0x8c4334},
  5:{hem:909,tail:17,break:1265,lapel:42,neck:53,shirt:0xc1bba4,velvet:0x233145,trim:0x715741,tie:0x2e5e5c},
  7:{hem:888,tail:42,break:1284,lapel:37,neck:52,shirt:0xd2c6af,velvet:0x402333,trim:0xb27b58,tie:0x254437},
  9:{hem:875,tail:37,break:1444,lapel:25,neck:55,shirt:0xaeb4ac,velvet:0x273b56,trim:0xc49456,tie:0x223044},
};

type Leg=ReturnType<ReturnType<typeof trouserPattern>['point']>['leg'];
type Vertex={leg?:Leg;x:number;y:number;z:number;shade?:number;color?:number;u?:number;v?:number;neck?:number};
type Grid=(u:number,v:number)=>Vertex;
type Suit=ReturnType<typeof pattern>;

// A continuous loft from the lower hem to the neck. Use a deeper cross
// section behind the hip and a squarer one through the shoulder blades.
function pattern(id:Role){
  const cut=styles[id],build=builds[id],waist=build.waist,arm=build.yoke;
  const vest=id===2||id===7;
  const peak=build.belly*1000;
  const w=(n:number)=>n*(1+.79*(waist-1));
  const ax=(n:number)=>n*(1+.89*(arm-1));
  // Height, half breadth, front Z, back Z, roundness exponent.
  const table=[
    [802,w(189),177,-149,.84],
    [910,w(181),180+peak*.22,-140,.86],
    [985,w(172),174+peak*.5,-121,.85],
    [1055,w(153),167+peak*.93,-98,.84],
    [1116,w(142),164+peak*1.29,-82,.89],
    [1170,w(145),172+peak*1.23,-75,.91],
    [1240,ax(154)+(waist-1)*65,186+peak*.85+(arm-1)*112,-77,.91],
    [1314,ax(161)+(waist-1)*25,192+peak*.37+(arm-1)*125,-85,.85],
    [1374,ax(173),179+peak*.19+(arm-1)*115,-93,.82],
    [1412,ax(185),155+(arm-1)*80,-91,.78],
    [1458,ax(187),128+(arm-1)*52,-82,.79],
    [1488,ax(173),101,-69,.86],
    [1512,ax(128),78,-52,.87],
    [1534,86,60,-35,.93],
    [1548,45,51,-7,1],
  ];
  // Monotone cubic tangent at a measured section. The sleeve cap has to
  // sit below the trapezius with no extra sphere over the shoulder joint.
  function size(y:number){
    let k=1;
    while(k<table.length-1&&table[k][0]<y)k++;
    const b=table[k-1],c=table[k],a=table[Math.max(0,k-2)],d=table[Math.min(k+1,table.length-1)];
    const step=c[0]-b[0],t=sat((y-b[0])/step);
    const field=(i:number)=>{
      const s=(c[i]-b[i])/step;
      const tangent=(l:number,r:number)=>l*r>0?2*l*r/(l+r):0;
      const l=b===a?s:tangent((b[i]-a[i])/(b[0]-a[0]),s);
      const r=c===d?s:tangent(s,(d[i]-c[i])/(d[0]-c[0]));
      return lerp(b[i],c[i],t*t*(3-2*t))+step*t*(1-t)*(l*(1-t)-r*t);
    };
    return [field(1),field(2),field(3),field(4)];
  }
  function section(y:number,s:number,c:number,dims=size(y)):Vertex{
    const [width,front,back,exponent]=dims;
    const side=power(s,exponent),across=power(c,exponent);
    const x=width*side,a=Math.abs(x);
    const angle=Math.atan2(s,c),flank=ease(Math.abs(s),.22,.95);
    const upper=ease(y,1210,1330),lower=1-ease(y,956,1115);
    const dart=a-80-.0012*(y-1170)**2;
    const pull=y-1328-.43*(a-106)+16*Math.sin(.024*x+id);
    const pinch=y-1137+.34*x+21*Math.sin(angle*3.1+id);
    const vent=y-cut.hem;
    const drag=(5.1*bell((pull-20)/17)-6.3*bell(pull/11)+4.4*bell((pull+16)/20))
      *flank*upper;
    const stack=(5.3*bell((pinch-27)/14)-5.9*bell((pinch-11)/9)
      +2.6*bell((pinch+6)/14)+1.2*Math.sin(.084*pinch))*bell(pinch/110);
    const waistDart=bell(dart/5.3)*bell((y-1124)/151);
    const breakLine=bell((x-9-3.1*Math.sin(y*.018+id))/3.25)*ease(c,.61,.92);
    const backPleat=bell(x/4)*ease(-c,.62,.94);
    const hem=bell((vent-17)/3)*lower;
    // Two underfolds leave the leather belt behind the hips. Bias the
    // grain towards the side seams so the cloth hangs under its own weight.
    const release=ease(1093-y,14,147);
    const line=(Math.abs(angle)-2.54+.082*release+.029*Math.sin(.024*y+id+angle));
    const pleat=3.9*bell((line-.094)/.073)-3.4*bell(line/.055)+2.7*bell((line+.091)/.078);
    const drape=(3.9*Math.sin(angle*8+.012*y+id)+2.4*Math.cos(angle*13-.006*y))*lower+pleat*release;
    const grain=1.41*Math.sin(angle*8+.023*y+id)+.67*Math.sin(angle*17-.039*y+.76*id);
    const pad=vest?.4:1;
    const seam=1.86*waistDart+2.01*backPleat+1.41*hem+1.98*breakLine;
    const apron=id===1||id===4||id===5;
    const ventFold=bell((y-1049-27*Math.sin(2.6*angle+id))/18)*flank;
    const turn=(apron?.78:1.04)*stack*(.37+.63*flank)+2.75*ventFold;
    const fullness=id===2?10*bell((y-1331)/53)*bell((a-69)/39)*ease(c,.2,.77):0;
    const nap=(drag*pad+turn+grain+drape-seam+fullness)*(1-ease(y,1483,1541));
    const centre=lerp(38,30,ease(y,1300,1490));
    const z=centre+Math.abs(across)*((c>=0?front:back)-centre);
    const peakSeam=bell((y-1418+.23*a)/4.3)*ease(-c,.3,.81);
    const polish=bell((vent-8)/7.8)*(.44+.37*Math.sin(25*angle+id)+.17*Math.cos(41*angle));
    const shade=(1-.115*seam-.18*peakSeam+.027*nap+.51*polish)
      *(1-.21*lower*flank)*(1-.11*ease(y,1477,1536));
    return {x:x+s*nap,y,z:z+c*(nap-1.6*peakSeam),shade};
  }
  function surface(x:number,y:number){
    const dims=size(y),s=power(MathUtils.clamp(x/dims[0],-.999,.999),1/dims[3]);
    const v=section(y,s,Math.sqrt(Math.max(0,1-s*s)),dims);
    return v.z;
  }
  return {id,cut,vest,section,surface};
}

// A single skin with contiguous material groups. All added layers share
// bone weights with the fabric below them, including the floating end of
// each welt. No new joint, material or draw call per button.
function cutter(mesh:SkinnedMesh,cloth:MeshStandardMaterial,jacket:MeshStandardMaterial,id:Role){
  const groups:number[][]=[[],[],[],[]];
  const positions:number[]=[],uv:number[]=[],colors:number[]=[],joints:number[]=[],weights:number[]=[];
  const bone=(name:string)=>mesh.skeleton.bones.findIndex(b=>b.name===name);
  const pelvis=bone('pelvis'),spine=bone('spine'),chest=bone('chest'),neck=bone('neck');
  const legs=['r','l'].map(side=>[pelvis,bone(side+'_thigh'),bone(side+'_shin'),bone(side+'_foot')]);
  const dye=new Color();
  function grid(group:number,cols:number,rows:number,shape:Grid,reverse=false){
    const index=groups[group],first=positions.length/3;
    for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){
      const p=shape(c/cols,r/rows),h=p.y;
      positions.push(p.x*.001,h*.001,p.z*.001);
      uv.push(p.u??p.x*.0022,p.v??p.y*.0022);
      dye.setHex(p.color??0xffffff).multiplyScalar(Math.max(.12,p.shade??1));
      colors.push(dye.r,dye.g,dye.b);
      if(p.leg){
        const {side,hip,thigh,shin,ankle}=p.leg;
        joints.push(...legs[side>0?1:0]);
        weights.push(hip,thigh,shin,ankle);
      }else{
        const root=1-ease(h,958,1166),rib=ease(h,1127,1300),cervical=p.neck??0;
        joints.push(pelvis,spine,chest,neck);
        weights.push(root,(1-root)*(1-rib),(1-root)*rib-cervical,cervical);
      }
      if(!r||!c)continue;
      const k=first+r*(cols+1)+c,a=k-cols-2,b=a+1,j=k-1;
      if(reverse)index.push(a,j,b,b,j,k);
      else index.push(a,b,j,b,k,j);
    }
  }
  function finishCut(){
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
    g.setAttribute('color',new Float32BufferAttribute(colors,3));
    g.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4));
    g.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
    g.setIndex(groups.flat());
    g.computeVertexNormals();
    let start=0;
    for(const [i,list] of groups.entries()){
      if(list.length)g.addGroup(start,list.length,i);
      start+=list.length;
    }
    const trim=jacket.clone();
    fabric(trim,'linen',2,1.86,.8);
    trim.name='Shirt linen, facing and silk';
    trim.color.setHex(0xffffff);
    const brass=finish(0xffffff,.62,.39);
    brass.name='Turned stud and inset';
    finishCoat(jacket,id);
    jacket.side=trim.side=brass.side=DoubleSide;
    brass.vertexColors=trim.vertexColors=jacket.vertexColors=true;
    mesh.geometry=g;
    mesh.material=[cloth,jacket,trim,brass];
  }
  return {grid,finishCut};
}

type Cut=ReturnType<typeof cutter>;

function shell({grid}:Cut,{section,id,cut,vest}:Suit){
  grid(1,144,112,(u,v)=>{
    const a=tau*(u-.5),s=u===0||u===1?0:Math.sin(a),c=Math.cos(a);
    const slit=bell((s-.027)/.162)*ease(c,.79,.96);
    const point=bell((Math.abs(s)-.29)/.19)*ease(c,.65,.95);
    const vent=bell((s+.03)/.084)*ease(-c,.78,.96);
    const hem=cut.hem-cut.tail*ease(-c,-.39,.74)+slit*(vest?31:21)+vent*(vest?9:24)
      -(vest?21:3)*point+4.9*Math.sin(3*a+id)+5.5*s;
    // The hem returns inside the lower panels. The last row comes
    // up under the folded lip instead of exposing a zero-width sheet.
    const bottom=v<.027;
    const t=bottom?v/.027:0;
    const y=bottom?hem+14*(1-t)**2:lerp(hem,1548,(v-.027)/.973);
    const p=section(y,s,c);
    // Stop the outer wool under the collar stand, following the slope
    // of the linen instead of leaving a horizontal rim against the neck.
    const tuck=ease(y,1482,1548);
    const opening=cut.neck+7;
    p.x=lerp(p.x,opening*s,tuck);
    p.y=lerp(p.y,1504-23*c,tuck);
    p.z=lerp(p.z,34+(opening+5)*c,tuck);
    const inset=bottom?7.2*(1-t)**.65:0;
    p.x-=inset*s;p.z-=inset*c;
    p.shade!*=bottom?.39+.61*t:1;
    p.u=u*2;p.v=y*.002;
    return p;
  });
}

function neckline({grid}:Cut,{id,cut,vest,surface}:Suit){
  const n=cut.neck,uniform=id===9;
  const silk=id===4||uniform;
  const stand=uniform?46:id===4?25:32;
  // Inner lining, standing collar, return, upper and lower folds. Let
  // the inside band travel with the base of the neck as the head turns.
  const band=[
    [-14,3,.32],[-11,13,.4],[-6,stand-3,.51],[0,stand,.94],[3,stand+1,1.08],
    [5,stand,.94],[6,stand-2,.67],[9,stand-5,.96],[12,stand-7,1],
    [16,8,.95],[19,4,.85],[21,2,.63],[23,-2,.78],[22,-14,.6],[10,-28,.45],
  ];
  grid(2,104,band.length-1,(u,v)=>{
    const a=tau*(u-.5),s=u===0||u===1?0:Math.sin(a),c=Math.cos(a);
    const row=Math.round(v*(band.length-1));
    const [r,h,tone]=band[row];
    const y=1511-28*c+1.6*Math.cos(4*a+id*.53);
    const pleat=1.5*Math.sin(10*a+.27*h)+.68*Math.cos(7*a-.37*h);
    const rad=n+r+pleat*(silk?.94:.38)+9*s*s*s*s;
    const trim=row===6&&uniform;
    return {x:s*rad,y:y+h,z:34+c*(rad+5),u:u*.88,v:h*.0026,shade:tone,
      color:trim?cut.trim:silk?cut.tie:cut.shirt,neck:(1-ease(v,.22,.93))*.74};
  },true);
  // Raised pleats in the linen shirt, below the V of the coat.
  if(!uniform)grid(2,48,38,(u,t)=>{
    const a=2*u-1;
    const y=lerp(cut.break-4,1497,t)+9*a*a*t;
    const x=(7+75*t-15*ease(t,.78,1))*a+4*(1-t);
    const placket=3.5*bell(x/9.3);
    const pintuck=Math.cos(x*.7+.46*Math.sin(y*.073))*ease(Math.abs(x),10,23);
    const full=(1-a*a)*Math.sin(t*2.7);
    return {x,y,z:surface(x,y)+2.4+full*6.2+placket+(vest?1.44:.76)*pintuck,
      shade:.88+.114*pintuck+.08*full,color:cut.shirt};
  });
  // Each side rolls from the front overlap through a notched lapel to
  // the collar stand. Put the piping on the actual curved edge.
  for(const side of [-1,1]){
    const lapel=(u:number,t:number):Vertex=>{
      const top=1511,notch=bell((t-.823)/.019);
      const rise=lerp(cut.break-12,top,t);
      const width=(cut.lapel+6*t)*ease(t,-.13,.37)*(1-.18*ease(t,.78,1));
      const overlap=side*6.5*(1-t);
      const atNeck=1-ease(t,.76,1);
      const v=1-2*u;
      const start=lerp(2,71,t)+5.5*Math.sin(t*3.23)-21*(1-atNeck);
      const x=side*(start+u*(width-14*notch)+overlap);
      const y=rise+u*(13.5-21*ease(t,.76,.826))*t;
      const cord=bell((u-.925)/.037);
      const undercut=bell((u-.99)/.038);
      const cushion=5.1*Math.sin(Math.PI*u)+4.2*v**4;
      const lift=7.6+4*bell((t-.78)/.18)+cushion+1.5*cord-4*undercut;
      const lip=1-ease(u,.946,1);
      return {x,y,z:surface(x,y)+lift*lip*(1-ease(t,.94,1))-.66,shade:(.94+.14*v-.31*undercut)*(1-.25*notch*u),
        color:cord>.61&&(vest||id===5)?cut.trim:cut.velvet,u:u*.153,v:t*.55};
    };
    if(!uniform)grid(2,26,52,lapel,side<0);
    // Fold down the two shirt points. A return covers the inside line
    // of the collar even when seen from above.
    if(!silk)grid(2,20,20,(u,v)=>{
      const x=side*lerp(6+53*u,38+7*u,v);
      const y=lerp(1501+11*u,1438+22*u+7*u*u,v);
      const z=surface(x,y)+13+5*Math.sin(Math.PI*u)*(1-v)+2.1*bell((v-.93)/.061)
        -14*(1-ease(v,0,.19))-3.2*ease(v,.944,1);
      return {x,y,z,shade:.98-.19*bell((u-.915)/.034)-.16*bell((v-.94)/.03),color:cut.shirt};
    },side>0);
  }
  if(!vest&&!uniform){
    // Crushed damask below the throat. The other two cravats have long
    // lobes following the independent harness cut (neckerchief.ts).
    grid(2,28,40,(u,t)=>{
      const a=2*u-1;
      const taper=1-ease(t,.78,.92);
      const w=id===4?15+37*t:12+11*taper+7*bell((t-.87)/.077);
      const x=a*w+6*(1-t),y=lerp(cut.break+4,1509,t)-12*t*a*a;
      const drape=Math.cos(7.5*a-2.1*t)*Math.sin(4.29*t+1.2);
      const knot=bell((t-.901)/.066);
      return {x,y,z:surface(x,y)+17.5+17*knot+4.4*drape+3.1*(1-a*a),
        shade:.93+.24*drape-.14*bell((t-.787)/.024),color:cut.tie};
    });
  }
}

function details({grid}:Cut,{id,cut,vest,surface}:Suit){
  const gold=id===2?0xc49456:id===9?0xd4a75d:0xa27b4f;
  function stud(x:number,y:number,r:number){
    const base=surface(x,y);
    const dx=(surface(x+r,y)-surface(x-r,y))/(2*r);
    const dy=(surface(x,y+r)-surface(x,y-r))/(2*r);
    const profile=[[.55,0,.4],[.88,1,.6],[1,2.1,.69],[1,4.2,.95],[.89,5,1.16],[.73,5,.95],[.66,4.2,.43],[.42,5,.94],[.03,5.6,1.16]];
    grid(3,24,profile.length-1,(u,t)=>{
      const [radius,d,shade]=profile[Math.round(t*(profile.length-1))];
      const px=r*radius*Math.cos(u*tau),py=r*radius*Math.sin(u*tau);
      return {x:x+px,y:y+py,z:base+d+dx*px+dy*py,shade,color:gold};
    });
  }
  if(vest)for(let y=1164;y<cut.break-9;y+=38)stud(6,y,6.6);
  else if(id===9)for(let y=1166;y<1393;y+=55)for(const side of [-1,1])stud(side*(51+.038*(y-1166)),y,9.3);
  // An Albert chain sits between two fastenings. Each link has a round
  // section and alternates its plane. Space by arc length so the lower
  // tail cannot turn into a smooth line of metal at a steep angle.
  function chain(x0:number,y0:number,x1:number,y1:number,drop:number,slender=false){
    const wire=slender?.73:.97;
    const curve=(u:number)=>({x:lerp(x0,x1,u),y:lerp(y0,y1,u)-4*drop*u*(1-u)});
    const dist=[0];
    for(let i=1;i<=80;i++){
      const a=curve((i-1)/80),b=curve(i/80);
      dist.push(dist[i-1]+Math.hypot(b.x-a.x,b.y-a.y));
    }
    const n=Math.ceil(dist[80]/(6.65*wire));
    for(let j=0;j<=n;j++){
      const at=j*dist[80]/n;
      let i=1;
      while(i<80&&dist[i]<at)i++;
      const u=(i-1+(at-dist[i-1])/(dist[i]-dist[i-1]))/80;
      const middle=curve(u),slope=Math.atan2(y1-y0+4*drop*(2*u-1),x1-x0);
      const tilt=(j%2?1.13:-.27)+.14*Math.sin(u*11+id);
      const z=5.1+3.2*Math.sin(u*Math.PI);
      const front=surface(middle.x,middle.y);
      const dz=(surface(middle.x+5,middle.y)-surface(middle.x-5,middle.y))*.1;
      const dy=(surface(middle.x,middle.y+5)-surface(middle.x,middle.y-5))*.1;
      grid(3,14,6,(s,t)=>{
        const a=tau*s,b=tau*t;
        const ex=wire*(4.42+Math.cos(b))*Math.cos(a);
        const ey=wire*(2.76+Math.cos(b))*Math.sin(a),ez=wire*Math.sin(b);
        const v=ey*Math.cos(tilt)-ez*Math.sin(tilt);
        const x=ex*Math.cos(slope)-v*Math.sin(slope),y=ex*Math.sin(slope)+v*Math.cos(slope);
        return {x:middle.x+x,y:middle.y+y,z:front+dz*x+dy*y+z+ez*Math.cos(tilt)+ey*Math.sin(tilt),
          color:gold,shade:.79+.32*Math.sin(b)};
      });
    }
  }
  if(vest||id===9){
    const print=id===7,x=print?-94:id===9?108:89;
    const y=print?1217:id===9?1235:1204;
    chain(vest?6:55,vest?1240:1276,x,y,print?47:id===9?53:34,id===2);
    stud(x,y,print?10:7.6);
    if(id===9)chain(55,1276,x,y,37,true);
    if(print){
      // A printer's fob has a milled rim and a dark convex enamel inset.
      const rim=[[1,4,.63],[1,8,.95],[.94,9,1.14],[.87,9,.51],
        [.79,10,.97],[.75,10,1.15],[.69,9,.8],[.54,10,.92],[0,12,1]];
      grid(3,52,rim.length-1,(u,t)=>{
        const j=Math.round(t*(rim.length-1)),[r,d,shade]=rim[j];
        const radius=r*15+.46*Math.cos(26*tau*u)*(j<3?1:0);
        const px=x+radius*Math.cos(u*tau),py=y+radius*Math.sin(u*tau);
        return {x:px,y:py,z:surface(px,py)+d,shade,color:j>=6?0x18312e:gold};
      });
    }
  }
  // Angled pocket openings with rolled piping and a shallow bag behind
  // the flap. All corners follow the torso when bending at the spine.
  for(const side of [-1,1]){
    const at=id===2?1043:id===7?1050:1020;
    const opening=vest?86:106;
    grid(2,32,14,(u,t)=>{
      const v=2*u-1;
      const x=side*(87+v*opening*.5);
      const y=at+13*v+lerp(-17,14,t)+7*v*v*ease(t,.35,0.94);
      const seam=bell((t-.8)/.091);
      const rim=bell((t-.56)/.103)+bell((t-.94)/.071);
      const edge=1-ease(Math.abs(v),.85,1.04);
      const full=6.6*Math.sin(t*2.75)+4.8*rim-3.1*seam;
      return {x,y,z:surface(x,y)+1.85+edge*full,shade:1-.73*seam-.25*bell(t/.22)+.19*rim,
        color:t>.865&&vest?cut.trim:cut.velvet};
    },side<0);
  }
}

export function dress(mesh:SkinnedMesh,cloth:MeshStandardMaterial,jacket:MeshStandardMaterial,id:Role){
  const suit=pattern(id),cut=cutter(mesh,cloth,jacket,id);
  for(const side of [-1,1]){
    const leg=trouserPattern(id,side);
    cut.grid(0,72,leg.steps,leg.point,side<0);
  }
  shell(cut,suit);
  neckline(cut,suit);
  details(cut,suit);
  cut.finishCut();
}
