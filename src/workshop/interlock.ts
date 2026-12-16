import {
  CanvasTexture, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3,
  type PerspectiveCamera, type Raycaster, type Scene,
} from 'three';
import { casting, screw, turned } from './foundry';
import { batchRigid, box, brass, cylinder, dark, finish, group, place, ring, steel } from './parts';
import { radial, towerRadius } from './views';

export const panelBay=18;
export const panelAngle=(panelBay+.5)*Math.PI/14;
const travel=.604;
const mounts=new WeakMap<Scene,ReturnType<typeof mount>>();
export const interlock=(room:Scene)=>mounts.get(room);
export function fitInterlock(room:Scene){mounts.set(room,mount(room));}

function enamel(){
  const c=document.createElement('canvas');
  c.width=1280;c.height=340;
  const g=c.getContext('2d')!;
  g.fillStyle='#651510';g.fillRect(0,0,c.width,c.height);
  g.strokeStyle='#e2b47c';g.lineWidth=7;g.strokeRect(16,16,1248,308);
  g.lineWidth=2;g.strokeRect(27,27,1226,286);
  g.fillStyle='#fff0c2';g.textAlign='center';g.textBaseline='middle';
  g.font='900 151px Georgia, serif';g.fillText('НЕ НАЖИМАТЬ',640,133,1090);
  g.font='bold 59px Georgia, serif';g.fillText('D O   N O T   P R E S S',640,252);
  for(const x of [154,895])g.fillRect(x,251,231,3);
  let seed=910;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<5800;i++){
    const x=random()*1280,y=random()*340;
    g.fillStyle=random()>.48?'#120f0b5c':'#d99d6331';
    const wear=1+3*(1-MathUtils.smoothstep(Math.min(x,y,1280-x,340-y),0,45));
    g.fillRect(x,y,random()*2*wear,random()*wear);
  }
  const map=new CanvasTexture(c);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  return new MeshStandardMaterial({map,emissiveMap:map,emissive:0xffe6bf,emissiveIntensity:.71,roughness:.48,metalness:.18});
}

function mount(room:Scene){
  const pos=radial(panelAngle,towerRadius-.59,3.376);
  const base=group(room,pos.x,pos.y,pos.z);
  base.name='Gallery · master trip';
  base.rotation.y=panelAngle+Math.PI;
  const casing=group(base);
  const black=finish(0x243633,.61,.41),gilt=finish(0xd5a45e,.82,.29);
  const garnet=finish(0xa32c1c,.29,.31);
  garnet.emissive.setHex(0xe01804);garnet.emissiveIntensity=.33;
  const ax=Math.PI/2;
  for(const x of [-.298,.298]){
    casting(casing,.073,1.08,.44,.011,dark,x,-.18,-.21);
    for(const y of [-.529,.29])casting(casing,.105,.112,.12,.011,steel,x,y,-.021);
  }
  casting(casing,.84,1.024,.12,.038,black,0,-.116,0);
  casting(casing,.811,.993,.043,.019,gilt,0,-.116,.056);
  casting(casing,.781,.967,.046,.023,black,0,-.116,.064);
  casting(casing,.739,.205,.033,.014,brass,0,-.47,.098);
  place(casing,new Mesh(new PlaneGeometry(.716,.189),enamel()),0,-.47,.116);
  for(const s of [-1,1]){
    const x=.322*s;
    // The channels stand clear of the two gallery steam mains behind them.
    casting(casing,.074,1.291,.113,.009,dark,x,.282,.137);
    casting(casing,.043,1.291,.028,.007,gilt,x,.282,.217);
    casting(casing,.009,1.228,.006,.003,steel,x,.282,.233);
    for(const y of [-.331,.319,.895]){
      casting(casing,.093,.058,.062,.007,brass,x,y,.208);
      screw(casing,x,y,.239,.014,3.53*y+s);
    }
    for(const y of [-.468,.319])screw(casing,x*1.04,y,.121,.011,y*4.85+s);
    // Opposed upward chevrons, visible through the shield.
    for(const y of [-.025,.036])for(const d of [-1,1]){
      const arrow=box(casing,.042,.011,.006,gilt,.246*s+.014*d,y,.094);
      arrow.rotation.z=-d*.77;
    }
  }
  casting(casing,.71,.043,.063,.008,brass,0,.919,.166);
  cylinder(casing,.219,.044,steel,0,0,.096,72).rotation.x=ax;
  cylinder(casing,.207,.042,gilt,0,0,.115,80).rotation.x=ax;
  cylinder(casing,.177,.04,dark,0,0,.123,80).rotation.x=ax;
  ring(casing,.179,.006,brass,0,0,.143);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    screw(casing,.192*Math.cos(a),.192*Math.sin(a),.137,.008,a+.3);
  }
  batchRigid(casing);
  const plunger=group(base);
  plunger.name='Master trip · push button';
  turned(plunger,[[0,.106],[.122,.106],[.144,.137],[.145,.154],[.14,.167],[.132,.173],[.114,.176],[.069,.18],[0,.181]],
    garnet,0,0,0,96).rotation.x=ax;
  ring(plunger,.123,.0025,gilt,0,0,.174);
  const guard=group(base);
  guard.name='Master trip · sliding glass';
  const glass=new MeshStandardMaterial({color:0x9bd5dc,transparent:true,opacity:.225,metalness:.21,
    roughness:.125,envMapIntensity:2.66,depthWrite:false,emissive:0x184653,emissiveIntensity:.38});
  const edge=glass.clone();edge.opacity=.57;edge.color.setHex(0x6bb8ad);
  casting(guard,.62,.556,.016,.006,glass,0,0,.203).renderOrder=4;
  for(const x of [-.287,.287])box(guard,.006,.55,.013,edge,x,0,.205);
  for(const y of [-.276,.276]){
    casting(guard,.612,.028,.042,.004,brass,0,y,.205);
    casting(guard,.554,.007,.008,.002,dark,0,y,.227);
  }
  for(const x of [-.178,.178]){
    cylinder(guard,.028,.072,brass,x,-.239,.237).rotation.x=ax;
    screw(guard,x,-.239,.291,.012,13.2*x);
  }
  cylinder(guard,.021,.426,brass,0,-.239,.271,32).rotation.z=ax;
  cylinder(guard,.022,.248,dark,0,-.239,.271,32).rotation.z=ax;
  for(let i=-6;i<=6;i++)cylinder(guard,.023,.004,gilt,i*.019,-.239,.271,24).rotation.z=ax;
  batchRigid(guard);
  let owner=-1,phase:'glass'|'button'='glass',startY=0,startValue=0,pixels=1;
  let lift=0,goal=0,depressed=false,press=0;
  let capture:Element|undefined;
  const low=new Vector3(),high=new Vector3();
  function hit(ray:Raycaster){
    if(depressed||ray.ray.origin.distanceToSquared(pos)>10.89)return;
    const g=ray.intersectObject(guard,true)[0];
    if(g)return 'glass';
    if(lift>.98&&goal===1&&ray.intersectObject(plunger,true).length)return 'button';
  }
  return {
    position:pos,
    active:()=>owner!==-1,
    hit,
    state:()=>depressed?'pressed':owner!==-1&&phase==='glass'?'sliding':lift>.98?'open':'closed',
    down(event:PointerEvent,ray:Raycaster,camera:PerspectiveCamera,height:number){
      const what=hit(ray);
      if(!what||owner!==-1)return false;
      phase=what;
      owner=event.pointerId;
      capture=event.target as Element;
      capture.setPointerCapture(owner);
      startY=event.clientY;startValue=lift;
      low.copy(pos).project(camera);
      high.copy(pos);high.y+=travel;high.project(camera);
      pixels=Math.max(42,Math.abs(high.y-low.y)*height*.5);
      event.preventDefault();
      return true;
    },
    move(event:PointerEvent){
      if(event.pointerId!==owner||phase!=='glass')return;
      const previous=lift;
      lift=MathUtils.clamp(startValue+(startY-event.clientY)/pixels,0,1);
      guard.position.y=lift*travel;
      return lift-previous;
    },
    release(event?:PointerEvent,abort=false,ray?:Raycaster){
      if(owner===-1||event&&event.pointerId!==owner)return false;
      if(phase==='glass'){
        if(!abort)goal=lift>=(goal?.41:.66)?1:0;
      }else if(!abort&&ray&&hit(ray)==='button')depressed=true;
      const id=owner;owner=-1;
      if(capture?.hasPointerCapture(id))capture.releasePointerCapture(id);
      capture=undefined;
      return depressed;
    },
    reset(){depressed=false;goal=0;},
    update(dt:number){
      if(owner===-1||phase!=='glass'){
        lift=MathUtils.damp(lift,goal,19,dt);
        if(Math.abs(lift-goal)<.002)lift=goal;
        guard.position.y=lift*travel;
      }
      press=MathUtils.damp(press,depressed||owner!==-1&&phase==='button'?1:0,26,dt);
      plunger.position.z=-press*.029;
      garnet.emissiveIntensity=depressed?.034:.33+.91*lift;
    },
  };
}
