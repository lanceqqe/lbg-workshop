import { DoubleSide, MathUtils, Mesh, PlaneGeometry, SphereGeometry, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { batchDetails, group, place } from './parts';
import { bead, bend } from './foundry';
import { patternFor } from './garment-fit';

// Both knots have a tucked collar, two folded wings, a gathered centre
// and two overlapping ends. Draft the visible silk on the shirt front.
// The old closed lathe went straight through the back of the standing collar.
export function neckerchief(worker:Object3D,harness:Object3D,printer:boolean,felt:MeshStandardMaterial,gold:MeshStandardMaterial){
  const cut=patternFor(worker,harness.parent!);
  if(!cut)return;
  const silk=felt.clone();
  silk.name=printer?'Bottle green bow':'Garnet cravat';
  silk.color.multiplyScalar(printer?1.39:1.04);
  silk.side=DoubleSide;
  silk.roughness=.65;
  const trim=silk.clone();
  trim.name='Silk piping';
  trim.color.multiplyScalar(1.95);
  const tie=group(harness);
  const level=printer?.154:.142;
  const ease=MathUtils.smoothstep;
  // Bridge the crease between the lapels and the tie underneath.
  function front(x:number,y:number){
    const sample=(dx:number,dy:number)=>cut!.sample(x+dx,y+dy,1,true)?.depth??0;
    return Math.max(sample(0,0),sample(.004,0)-.001,sample(-.004,0)-.001,
      sample(0,-.005)-.004,.107-.59*(y-.147)-3.4*x*x);
  }
  function fold(shape:(u:number,t:number)=>Vector3,edge:boolean){
    const across=16,along=24,geo=new PlaneGeometry(1,1,across,along);
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const v=shape(2*p.getX(i),.5-p.getY(i));
      p.setXYZ(i,v.x,v.y,front(v.x,v.y)+v.z);
    }
    // A folded ribbon bridges small ridges instead of printing each
    // vertex of the weave underneath through its surface.
    for(let j=0;j<4;j++){
      const prev=p.clone();
      for(let i=0;i<p.count;i++){
        const c=i%(across+1),r=Math.floor(i/(across+1));
        const l=prev.getZ(c?i-1:i),h=prev.getZ(c<across?i+1:i);
        const a=prev.getZ(r?i-across-1:i),b=prev.getZ(r<along?i+across+1:i);
        p.setZ(i,Math.max(prev.getZ(i),.25*(l+h+a+b)));
      }
    }
    geo.computeVertexNormals();
    place(tie,new Mesh(geo,silk));
    if(edge)for(const col of [0,across]){
      const hem=Array.from({length:along+1},(_,r)=>new Vector3().fromBufferAttribute(p,r*(across+1)+col).toArray());
      bend(tie,hem,.00116,trim,along);
    }
  }
  for(const s of [-1,1]){
    fold((u,t)=>{
      const x=s*(.008+.05*t+.006*u*t);
      const y=level+.036*t+.011*u+.005*t*t;
      return new Vector3(x,y,.0067+.0022*Math.cos(4.7*u+1.9*t)-.0006*ease(t,.69,1));
    },false);
    // The printer's broad bow opens laterally. The winder's long
    // crossed ends fall diagonally over the front of the waistcoat.
    fold((u,t)=>{
      const w=(printer?.012:.018)+.008*t;
      const x=s*(.005+(printer?.018:.012)*t)+w*u+(printer?-.011:.015)*t*t;
      const length=(printer?.066:.115)+(s>0?.012:0);
      const y=level-length*t+(.012*Math.abs(u)+.006*u*s)*t**5;
      const crease=.0038*Math.cos(4.7*u+s*2.7*t)+.0018*Math.sin(7*u-t*4.2);
      return new Vector3(x,y,(s>0?.015:.008)+crease+.001*t);
    },true);
    if(printer)fold((u,t)=>{
      const x=s*(.004+.052*t-.004*u*u*t);
      const y=level+(.01+.016*t)*u+.005*t+.003*s*t;
      return new Vector3(x,y,.023+.008*Math.sin(Math.PI*t)+.004*Math.cos(5.2*u+2*t));
    },true);
  }
  const knot=place(tie,new Mesh(new SphereGeometry(1,28,18),silk),0,level,front(0,level)+.024);
  knot.scale.set(printer?.018:.025,printer?.017:.023,.016);
  knot.rotation.z=printer?.17:-.24;
  if(!printer){
    const z=knot.position.z+.0155;
    const cameo=place(tie,new Mesh(new SphereGeometry(1,24,16),gold),0,level,z);
    cameo.scale.set(.008,.0105,.0029);
    bead(tie,.0104,.0012,gold,0,level,z).scale.x=.834;
  }
  batchDetails(tie,0);
  for(const m of [...tie.children]){
    m.userData.onShirt=true;
    harness.add(m);
  }
  tie.removeFromParent();
}
