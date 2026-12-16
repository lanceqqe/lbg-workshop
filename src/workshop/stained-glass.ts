import {
  BoxGeometry, CanvasTexture, LightShadow, Mesh, MeshStandardMaterial, OrthographicCamera, SpotLight, SRGBColorSpace, Vector3,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { group, place } from './parts';
import { towerCenter, towerRadius } from './views';
import { raisedLead } from './leadwork';
import { daylight } from './daylight';

const tau=Math.PI*2;
const width=640,height=768;
const {sill:bottom,head:top}=daylight;

// Leaded twin lancets under the existing six-petal rose. The drawing is
// used twice: in the glass and as the transmission mask of the window light.
function glazing() {
  const panel=document.createElement('canvas');
  panel.width=width;panel.height=height;
  const g=panel.getContext('2d')!;
  const lead='#0b1014', oxblood='#813536', honey='#cb9960', smoke='#365366';
  let state=4071;
  const rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  g.lineJoin='round';
  g.fillStyle=lead;
  g.fillRect(0,0,width,height);
  function paint(path:Path2D,glass:string,weight=5){
    g.fillStyle=glass;g.fill(path);
    g.strokeStyle=lead;g.lineWidth=weight;g.stroke(path);
  }
  function round(x:number,y:number,r:number,colour:string,weight=5){
    const path=new Path2D();
    path.arc(x,y,r,0,tau);
    paint(path,colour,weight);
  }
  function bars(path:Path2D,colour:string,w:number){
    g.strokeStyle=colour;g.lineWidth=w;g.stroke(path);
  }
  const main=new Path2D('M16 768 V514 Q33 204 320 12 Q607 204 624 514 V768 Z');
  paint(main,'#334555',21);
  bars(main,'#956f4b',3);
  g.save();g.clip(main);
  for(const s of [-1,1]){
    g.save();
    g.translate(320,0);g.scale(s,1);
    // Spearhead between the lancets and the roundel.
    paint(new Path2D('M19 362 Q111 264 174 258 Q148 184 130 163 Q119 283 19 307Z'),oxblood,7);
    paint(new Path2D('M125 230 L148 255 85 277Z'),honey,4);
    g.translate(148,0);
    const arch=new Path2D('M-144 771 V525 Q-140 358 0 270 Q140 358 144 525 V771Z');
    paint(arch,smoke,12);
    g.save();g.clip(arch);
    // Hand-cut lozenges. Adjacent panes have slightly different thickness.
    const blues=['#55788b','#829aa2','#7a949e','#94b0b9','#648093','#496d83'];
    for(let i=0;i<13;i++)for(let j=-2;j<=2;j++){
      const x=j*80+40*(i%2),y=292+i*42;
      const lozenge=new Path2D();
      lozenge.moveTo(x,y-42);lozenge.lineTo(x+40,y);lozenge.lineTo(x,y+42);
      lozenge.lineTo(x-40,y);lozenge.closePath();
      const tint=((i+2*j+9)%7===0)?'#9c744b':blues[Math.floor(rnd()*blues.length)];
      paint(lozenge,tint,3.8);
    }
    const inner=new Path2D('M-116 775 V520 Q-113 384 0 309 Q113 384 116 520 V775');
    bars(inner,lead,29);bars(inner,oxblood,20);bars(inner,'#b78353',3);
    for(const x of [-116,116])for(const y of [537,630,723])round(x,y,10,honey,4);
    // Grisaille, a dark vesica and a small sun set in the pale field.
    const eye=new Path2D('M0 375 Q177 506 0 653 Q-177 506 0 375Z');
    paint(eye,'#1d3746',8);
    bars(eye,'#bf965f',2.3);
    g.save();
    g.translate(0,508);
    for(let i=0;i<12;i++){
      g.rotate(tau/12);
      paint(new Path2D('M-10 -38 L0 -78 10 -38Z'),i%3?'#7d472f':honey,3.1);
    }
    round(0,0,45,oxblood);round(0,0,32,'#d0a76d',4);
    round(7,-4,23,'#302b31',1);
    g.restore();
    for(const y of [366,661,726])paint(new Path2D(`M0 ${y-23} l16 23 -16 23 -16 -23Z`),honey,4);
    for(const y of [462,621,739])bars(new Path2D(`M-156 ${y}H156`),lead,5);
    g.restore();g.restore();
  }
  g.restore();
  round(320,203,103,'#122637',8);
  round(320,203,91,oxblood,6);
  g.save();g.translate(320,203);
  for(let i=0;i<6;i++) {
    g.rotate(tau/6);
    paint(new Path2D('M12 0 Q33 -39 85 0 Q33 39 12 0Z'),i%2?'#966b3d':'#ac4e3e',4);
    round(51,0,13,honey,3);
  }
  g.restore();round(320,203,21,'#dab77d');
  // Uneven furnace glass: thicker edges, long blown streaks and a
  // refractive normal at each lead seam. Keep the centre of each cell clear.
  const pixels=g.getImageData(0,0,width,height);
  const c=pixels.data;
  const normal=document.createElement('canvas');normal.width=width;normal.height=height;
  const ng=normal.getContext('2d')!;
  const n=ng.createImageData(width,height);
  const coarse=Array.from({length:41*49},rnd);
  const field=new Float32Array(width*height);
  const edge=Float64Array.from({length:width},(_,x)=>1-.46*(Math.abs(x-320)/320)**4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const base=(y>>4)*41+(x>>4),u=(x&15)/16,v=(y&15)/16;
    const cloud=(1-v)*((1-u)*coarse[base]+u*coarse[base+1])+v*((1-u)*coarse[base+41]+u*coarse[base+42]);
    const i=y*width+x,k=i*4;
    const ripple=.032*Math.sin(x*.55+4*cloud+Math.sin(y*.092))+.067*Math.sin(y*.173+x*.078+8*cloud);
    const relief=.83+.36*cloud+ripple+.08*(rnd()-.5);
    const stain=(.92+.19*Math.sin(y*.006))*edge[x];
    for(let j=0;j<3;j++)c[k+j]*=relief*stain;
    field[i]=c[k]+c[k+1]+c[k+2]<85?.21:relief;
  }
  for(let i=0;i<field.length;i++) {
    const k=4*i;
    n.data[k]=128+76*((field[i-1]??1)-(field[i+1]??1));
    n.data[k+1]=128+76*((field[i+width]??1)-(field[i-width]??1));
    n.data[k+2]=250;n.data[k+3]=255;
  }
  g.putImageData(pixels,0,0);ng.putImageData(n,0,0);
  const map=new CanvasTexture(panel);
  map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  return {map,normalMap:new CanvasTexture(normal),pixels:c};
}

// The sun uses one orthographic light-space atlas. In this projection
// a flat pane maps by an affine transform, even at grazing incidence.
// Paint the actual inner faces, not arcs of the surrounding cylinder.
// A black texel means masonry. The unglazed roof aperture is colourless.
function transmission(light:SpotLight,colour:Uint8ClampedArray,wall:number,halfBay:number,count:number,lite:boolean) {
  const cell=document.createElement('canvas');
  cell.width=width;cell.height=height;
  const c=cell.getContext('2d')!;
  const image=c.createImageData(width,height),d=image.data;
  for(let i=0;i<colour.length;i+=4){
    const l=.27*colour[i]+.61*colour[i+1]+.12*colour[i+2];
    // Keep lead opaque. Diffusion by wet, irregular crown glass reduces
    // chroma, leaving the leadwork and the ruby medallions identifiable.
    if(l>30)for(let j=0;j<3;j++)d[i+j]=Math.max(0,1.26*(.62*colour[i+j]+.38*l-22));
    d[i+3]=255;
  }
  c.putImageData(image,0,0);
  const atlas=document.createElement('canvas');
  const w=atlas.width=lite?1152:3072,h=atlas.height=lite?864:2304;
  const g=atlas.getContext('2d')!;
  g.fillStyle='#000';g.fillRect(0,0,w,h);
  const turn=new Vector3(0,1,0);
  const project=(x:number,y:number,z:number,bearing:number)=>{
    const q=new Vector3(x,y,z).applyAxisAngle(turn,bearing).add(towerCenter).applyMatrix4(light.shadow.matrix);
    return [q.x*w,(1-q.y)*h];
  };
  for(let i=0;i<count;i++){
    const a=tau*(i+.5)/count;
    const incidence=Math.sin(a)*daylight.sun.x+Math.cos(a)*daylight.sun.z;
    if(incidence<=0)continue;
    const [x,y]=project(-halfBay,top,wall-.024,a);
    const [u,v]=project(halfBay,top,wall-.024,a);
    const [s,t]=project(-halfBay,bottom,wall-.024,a);
    g.setTransform((u-x)/width,(v-y)/width,(s-x)/height,(t-y)/height,x,y);
    g.globalAlpha=Math.min(1,incidence/.33);
    g.drawImage(cell,0,0);
  }
  g.resetTransform();g.globalAlpha=1;
  g.fillStyle='#fff';g.beginPath();
  for(let j=0;j<192;j++){
    const [x,y]=project(0,daylight.roof,daylight.oculus,tau*j/192);
    if(j)g.lineTo(x,y);else g.moveTo(x,y);
  }
  g.closePath();g.fill();
  const soft=document.createElement('canvas');
  soft.width=w;soft.height=h;
  const blur=soft.getContext('2d')!;
  blur.filter='blur('+w*.00057+'px)';blur.drawImage(atlas,0,0);
  blur.globalAlpha=.21;
  blur.filter='blur('+w*.00188+'px)';blur.drawImage(atlas,0,0);
  const pattern=new CanvasTexture(soft);
  pattern.colorSpace=SRGBColorSpace;
  pattern.anisotropy=4;
  pattern.name='Clerestory and oculus · parallel transmission';
  return pattern;
}

export function stainedGlass(parent:Object3D,count:number,lite:boolean) {
  const step=tau/count,radius=towerRadius-.22;
  const wall=radius*Math.cos(step/2)+.052,halfBay=wall*Math.tan(step/2);
  const window=glazing();
  const windows=group(parent,0,0,towerCenter.z);
  windows.name='Leaded clerestory';
  if(!lite)raisedLead(windows,count,wall,halfBay,width,height);
  const tiers:Array<BoxGeometry[]>=[[],[],[]];
  for(let i=0;i<count;i++){
    const a=(i+.5)*step;
    const facing=Math.sin(a)*daylight.sun.x+Math.cos(a)*daylight.sun.z;
    const pane=new BoxGeometry(2*halfBay,top-bottom,.048);
    const uv=pane.attributes.uv;
    for(let k=20;k<24;k++)uv.setX(k,1-uv.getX(k));
    pane.translate(0,(top+bottom)/2,wall).rotateY(a);
    tiers[facing>.645?2:facing>.016?1:0].push(pane);
  }
  for(const [i,parts] of tiers.entries()){
    const material=new MeshStandardMaterial({
      color:0x637b8b,map:window.map,normalMap:window.normalMap,roughness:.316,metalness:.095,
      emissive:[0xc7e3ff,0xe2efff,0xfff1d9][i],emissiveMap:window.map,emissiveIntensity:[1.53,2.27,3.64][i],
    });
    material.name='Crown glass · '+i;
    material.normalScale.setScalar(.55);
    material.fog=false;
    place(windows,new Mesh(mergeGeometries(parts),material)).name='Leaded glass · '+i;
    for(const part of parts)part.dispose();
  }

  // Three binds a cookie to a SpotLight. Its stock perspective camera
  // would make shafts diverge. Use LightShadow's orthographic matrices
  // and a parallel, non-attenuating BRDF in local-light.ts instead.
  const aim=towerCenter.clone().setY(4);
  const eye=aim.clone().addScaledVector(daylight.sun,32);
  const light=place(parent,new SpotLight(daylight.direct,daylight.irradiance,0,.785,0,0),eye.x,eye.y,eye.z);
  place(parent,light.target,aim.x,aim.y,aim.z);
  light.name='Window · arched panes';
  light.castShadow=!lite;
  const camera=new OrthographicCamera(-13.6,13.6,10.2,-10.2,14,50);
  camera.layers.set(1);
  Object.assign(light.shadow,{camera,updateMatrices:LightShadow.prototype.updateMatrices});
  light.shadow.mapSize.set(3072,2304);
  light.shadow.normalBias=.006;
  light.shadow.bias=-.000095;
  light.shadow.radius=1.46;
  light.updateWorldMatrix(true,false);light.target.updateWorldMatrix(true,false);
  light.shadow.updateMatrices(light);
  light.map=transmission(light,window.pixels,wall,halfBay,count,lite);
}
