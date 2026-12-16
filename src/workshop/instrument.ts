import { reflectionShader } from '../render/baked-light';
import { bindGlass } from '../render/transmission';
import { CanvasTexture, Mesh, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, type Object3D } from 'three';
import { batchRigid, brass, cylinder, dark, finish, group, highDetail, place } from './parts';
import { bead } from './foundry';

export function pressureDial(backlit=false,unit="BAR",range=10,mark="L · B · G",setPoint=.68) {
  const face = document.createElement('canvas');
  face.width = face.height = 512;
  const ctx = face.getContext('2d')!;
  ctx.translate(256,256);
  // The cylinder cap has its U axis along +Z before turning it upright.
  ctx.rotate(-Math.PI/2);
  const glaze = ctx.createRadialGradient(-45,-56,18,0,0,256);
  glaze.addColorStop(0,'#f4e2b7');
  glaze.addColorStop(.78,'#cfbc8e');
  glaze.addColorStop(1,'#7c6443');
  ctx.fillStyle=glaze;
  ctx.fillRect(-256,-256,512,512);
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.strokeStyle='#7d2819';
  ctx.lineWidth=7;
  ctx.beginPath();
  ctx.arc(0,0,218,-.044*Math.PI,.23*Math.PI);
  ctx.stroke();
  ctx.strokeStyle='#745230';
  ctx.lineWidth=2;
  for(const r of [131,188,241]) {
    ctx.beginPath();ctx.arc(0,0,r,-1.23*Math.PI,.23*Math.PI);ctx.stroke();
  }
  ctx.fillStyle='#504131';
  ctx.font=unit==='L/min'||unit==='Pa'?'bold 24px Georgia':'bold 16px Georgia';
  ctx.fillText(mark,0,-70);
  ctx.font='15px Georgia';
  ctx.fillText('0 – '+range,0,143);
  ctx.save();
  ctx.rotate((setPoint-.5)*Math.PI*1.46);
  ctx.fillStyle='#136960';
  ctx.beginPath();ctx.moveTo(0,-224);ctx.lineTo(-12,-247);ctx.lineTo(12,-247);ctx.fill();ctx.restore();
  ctx.font=range>99?'bold 27px Georgia':'bold 34px Georgia';
  for(let i=0;i<=50;i++) {
    const angle = (i/50-.5)*Math.PI*1.46;
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = i>40 ? '#842719' : '#33271c';
    ctx.fillRect(-2,-225,i%5 ? 4 : 7,i%5 ? 18 : 35);
    if(i%5===0) {
      ctx.translate(0,-165);
      ctx.rotate(-angle);
      ctx.fillText(String(Number((i*range/50).toFixed(2))),0,0);
    }
    ctx.restore();
  }
  ctx.fillStyle='#493622';
  ctx.font=unit==='L/min'||unit==='Pa'?'bold 29px Georgia':'bold 24px Georgia';
  ctx.fillText(unit,0,96);
  for(const side of [-1,1]){
    ctx.save();ctx.translate(side*99,134);ctx.rotate(side*.72);
    ctx.beginPath();ctx.arc(0,0,9,0,2*Math.PI);ctx.fill();
    ctx.fillStyle='#d5bc8e';ctx.fillRect(-6,-1.6,12,3.2);ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0,0,231,0,2*Math.PI);
  ctx.lineWidth=4;
  ctx.strokeStyle='#68472b';
  ctx.stroke();
  const enamel = finish(0xe2d4bb,.06,.57);
  enamel.map = new CanvasTexture(face);
  enamel.map.colorSpace = SRGBColorSpace;
  enamel.map.anisotropy=8;
  if(backlit){
    enamel.emissiveMap=enamel.map;
    enamel.emissive.setHex(0xfac687);
    enamel.emissiveIntensity=.38;
  }
  return enamel;
}

// A slightly convex watch glass, set into the inner rebate. The edge of the
// spherical cap is in front of the needle's collet, even at full travel.
export function dialGlass(parent:Object3D,r:number,z:number){
  if(!highDetail())return;
  const cap=group(parent,0,0,z);
  const a=.43,R=r/Math.sin(a);
  const glass=finish(0x819397,.02,.092);
  glass.transparent=true;
  glass.depthWrite=false;
  glass.opacity=.115;
  glass.envMapIntensity=1.7;
  const room=bindGlass(glass,false);
  glass.customProgramCacheKey=()=> 'polished-instrument-glass';
  glass.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,room);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        uniform bool localAvailable;
        ${reflectionShader}`)
      .replace('#include <opaque_fragment>',`
        vec3 eye=normalize(vViewPosition);
        float c=clamp(dot(normal,eye),0.,1.);
        float fresnel=.039+.961*pow(1.-c,5.);
        if(localAvailable){
          vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix)-vec3(0.,0.,-4.);
          vec3 ray=reflect(-eye,normal)*mat3(viewMatrix);
          vec3 highlight=reflectedRoom(p,ray,.109);
          outgoingLight=.47*outgoingLight+.83*highlight;
        }
        diffuseColor.a=.061+.83*fresnel;
        #include <opaque_fragment>`);
  };
  const window=place(cap,new Mesh(new SphereGeometry(R,56,10,0,Math.PI*2,0,a),glass),0,0,-R*Math.cos(a));
  window.rotation.x=Math.PI/2;
  bead(cap,r,.0022,brass);
  bead(cap,r*.976,.0012,dark,0,0,.001);
}

// Leaf profile, counterpoise and a two-piece brass collet. All dimensions
// are relative to the printed scale, with the point just below the ticks.
export function dialHand(parent:Object3D,r:number){
  const blade=new Shape();
  blade.moveTo(0,r*.822);
  for(const [x,y] of [[-.037,.25],[-.021,.18],[-.026,-.197],[-.065,-.25],
    [0,-.331],[.065,-.25],[.026,-.197],[.021,.18],[.037,.25]])blade.lineTo(x*r,y*r);
  blade.closePath();
  const blue=finish(0x111823,.33,.31);
  const assembly=group(parent);
  place(assembly,new Mesh(new ShapeGeometry(blade),blue));
  cylinder(assembly,r*.103,.004,blue).rotation.x=Math.PI/2;
  cylinder(assembly,r*.063,.005,brass,0,0,.001).rotation.x=Math.PI/2;
  if(highDetail())cylinder(assembly,r*.032,.003,dark,0,0,.003).rotation.x=Math.PI/2;
  batchRigid(assembly);
}
