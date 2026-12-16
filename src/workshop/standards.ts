import { CanvasTexture, DoubleSide, Mesh, PlaneGeometry, SRGBColorSpace, type Object3D } from 'three';
import { box, cylinder, finish, group, place } from './parts';
import { textureMaterial } from './material-maps';

// A pendulum and an eclipsed sun, repeated on the woven standards above the gallery.
export function guildStandard(){
  const canvas=document.createElement('canvas');
  canvas.width=384;canvas.height=1024;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#711525';c.fillRect(0,0,384,1024);
  c.strokeStyle='#d19c57';c.fillStyle='#daa058';
  for(const w of [14,26,38]){
    c.lineWidth=w===26?7:2;c.strokeRect(w,w,384-2*w,1024-2*w);
  }
  c.translate(192,370);
  function circle(r:number,width:number){
    c.lineWidth=width;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
  }
  for(let i=0;i<24;i++){
    c.rotate(Math.PI/12);c.beginPath();c.moveTo(-5,89);c.lineTo(0,i%3?109:135);c.lineTo(5,89);c.fill();
  }
  circle(83,7);circle(67,2);
  c.beginPath();c.arc(0,0,53,0,Math.PI*2);c.fill();
  c.fillStyle='#591321';c.beginPath();c.arc(16,-10,47,0,Math.PI*2);c.fill();
  for(const s of [-1,1]){
    c.beginPath();c.moveTo(0,-281);c.bezierCurveTo(9*s,-199,148*s,-176,148*s,0);
    c.bezierCurveTo(148*s,187,24*s,194,0,482);c.lineWidth=6;c.stroke();
  }
  c.fillStyle='#dda956';c.fillRect(-3,90,6,286);
  c.translate(0,370);circle(24,8);
  let seed=147;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  c.resetTransform();
  for(let j=0;j<16500;j++){
    c.fillStyle=j%4?'#210e1b55':'#debba322';
    c.fillRect(rand()*384,rand()*1024,.45+rand(),rand()*14);
  }
  const velvet=textureMaterial(finish(0xffffff,.03,.86),'tweed',4,9,.026);
  velvet.map!.dispose();velvet.map=new CanvasTexture(canvas);velvet.map.colorSpace=SRGBColorSpace;
  velvet.emissiveMap=velvet.map;velvet.emissive.setHex(0xe4835b);velvet.emissiveIntensity=.51;
  velvet.side=DoubleSide;
  const trim=finish(0xad7341,.63,.36);
  return (pier:Object3D,phase:number)=>{
    const mount=group(pier,0,6.89,-.53);
    cylinder(mount,.032,1.38,trim,0,0,0,10).rotation.z=Math.PI/2;
    box(mount,.064,.085,.51,trim,0,0,.25);
    const geo=new PlaneGeometry(1.02,2.56,32,12), p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), t=.5-p.getY(i)/2.56;
      const drape=.066*Math.cos(x*21+.7*t+phase)+.021*Math.sin(x*42-t*2);
      p.setXYZ(i,x,-t*2.56+Math.abs(x)*.94*t**5-.042*t*(1-4*x*x),drape*(.34+t)-.05*t);
    }
    geo.computeVertexNormals();
    place(mount,new Mesh(geo,velvet));
  };
}
