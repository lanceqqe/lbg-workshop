import { oilVertex,oilFragment } from '../render/oil-flame';
import type { CombustionMap } from '../render/combustion-maps';
import { bindPlume } from '../render/transmission';
import { floorAt, towerCenter } from './views';
import {
  BackSide, BoxGeometry, Data3DTexture, LinearFilter, MathUtils, Mesh, RepeatWrapping, ShaderMaterial,
  Vector2, Vector3, type Object3D,
} from 'three';
import { gripOf } from './manual-drive';
import { makeHazeField } from '../render/haze';
import type { Strike } from './wreckage';

// RGB advects the flame in three directions. Alpha stores the distance to
// the nearest cell centre, so the surface rolls into rounded, broken lobes.
// Both fields wrap in 3D and are shared by all fires in this scene.
export function makeFireField(){
  const noise=makeHazeField(),n=noise.image.width,data=noise.image.data!;
  const field=new Uint8Array(n**3*4);
  for(let i=0;i<data.length;i++){
    field[4*i]=data[i];
    field[4*i+1]=data[(i+Math.floor(data.length*.3723))%data.length];
    field[4*i+2]=data[(i+Math.floor(data.length*.6931))%data.length];
  }
  noise.dispose();
  const cell=n/8;
  for(let z=0;z<n;z+=cell)for(let y=0;y<n;y+=cell)for(let x=0;x<n;x+=cell){
    const cx=x+Math.random()*cell,cy=y+Math.random()*cell,cz=z+Math.random()*cell;
    for(let k=Math.floor(cz)-cell;k<=cz+cell;k++)for(let j=Math.floor(cy)-cell;j<=cy+cell;j++){
      const row=(((k+n)%n)*n+(j+n)%n)*n;
      const d=(j-cy)**2+(k-cz)**2;
      for(let i=Math.floor(cx)-cell;i<=cx+cell;i++){
        const a=(row+(i+n)%n)*4+3;
        field[a]=Math.max(field[a],255*(1-((i-cx)**2+d)/(cell*cell)));
      }
    }
  }
  const texture=new Data3DTexture(field,n,n,n);
  texture.magFilter=texture.minFilter=LinearFilter;
  texture.wrapS=texture.wrapT=texture.wrapR=RepeatWrapping;
  texture.needsUpdate=true;
  return texture;
}

// Native-resolution oil and exhaust share a single box and a pool of
// materials. A cancelled test can immediately reuse the same GPU objects.
export function makePlumes(field:Data3DTexture,lite:boolean,oil:CombustionMap){
  const geometry=new BoxGeometry(2,2,2);
  function create(){
    const age={value:0},power={value:0},frame={value:0},blendFlow={value:0},salt={value:0};
    const venting={value:new Vector2(-1,-1)},bearing={value:0};
    const material=new ShaderMaterial({
      uniforms:{age,power,salt,flow:{value:field},oil:oil.texture,frame,blendFlow,venting,bearing},
      defines:{STEPS:lite?32:104},
      transparent:true,depthWrite:false,side:BackSide,premultipliedAlpha:true,
      vertexShader:oilVertex,fragmentShader:oilFragment,
    });
    Object.assign(material.uniforms,bindPlume(material,true));
    const mesh=new Mesh(geometry,material);
    return {mesh,age,power,frame,blendFlow,salt,venting,bearing};
  }
  const all:ReturnType<typeof create>[]=[],free:typeof all=[];
  function acquire(parent:Object3D,seed:number,exhaust=false){
    let item=free.pop();
    if(!item){item=create();all.push(item);}
    const {mesh,age,power,frame,blendFlow,salt,venting,bearing}=item;
    age.value=power.value=frame.value=blendFlow.value=bearing.value=0;
    salt.value=seed;
    venting.value.set(-1,-1);
    mesh.position.setScalar(0);mesh.rotation.set(0,0,0);mesh.scale.setScalar(1);
    mesh.name=exhaust?'Stalled bearing · smoke':'Bearing · oil fire';
    mesh.renderOrder=exhaust?5:6;
    mesh.visible=false;
    parent.add(mesh);
    return {mesh,bearing,update(t:number,strength:number,stopped=-1){
      if(exhaust)venting.value.set(t,stopped);
      mesh.visible=strength>.002;
      const dt=Math.max(0,t-age.value);
      if(oil.ready.value)blendFlow.value=age.value<=0?1:Math.min(1,blendFlow.value+3*dt);
      age.value=t;
      if(exhaust)t*=.59;
      frame.value=seed*11.73+t*(30.1+4.6*Math.sin(seed))+.72*Math.sin(t*4.6+seed);
      power.value=strength;
    },dispose(){
      if(!item)return;
      mesh.removeFromParent();
      free.push(item);
      item=undefined;
    }};
  }
  return {acquire,dispose(){
    for(const {mesh} of all){mesh.removeFromParent();mesh.material.dispose();}
    geometry.dispose();all.length=free.length=0;
  }};
}

type Mount={angle:number;radius:number};
export function bearingFire(parent:Object3D,plumes:ReturnType<typeof makePlumes>,at:Vector3,
  delay:number,size:number,machine:Object3D,mount?:Mount){
  const seed=Math.random()*17;
  const volume=plumes.acquire(parent,seed),flame=volume.mesh;
  const contact=new Vector3();
  flame.position.copy(at);
  const axle=machine.getObjectByName(machine.name==='station-1'?'Drive · crank':'Flywheel');
  const radius=mount?.radius??(axle?(gripOf(axle)?.radius||.17):0);
  // The long side of the pool lies along the wheel face. Its depth and
  // spill direction never follow the camera.
  const angle=mount?.angle??(axle?machine.rotation.y:seed);
  flame.rotation.y=angle+(seed>8.5?Math.PI:0);
  let time=-delay,bed=at.y,wait=0,life=8.3;
  return {
    fall(strike:Strike){
      wait=strike.wait;
      const {root,damage}=strike;
      const radius=Math.hypot(at.x,at.z-towerCenter.z);
      const gallery=root.name.startsWith('Gallery drive');
      bed=root.name==='central-engine'&&radius<2.18?.55:floorAt(radius)+.012;
      if(root.name.includes('extractor')&&damage==='stripped')bed=at.y;
      life=damage==='ash'?1.92+Math.random()*.77:gallery?2.28+Math.random()*2.63:
        root.name==='central-engine'?12.7+Math.random()*7.8:6.35+Math.random()*5.3;
    },
    tick(dt:number,ruin:number){
      time+=dt;
      ruin=Math.max(0,ruin-wait);
      const spread=MathUtils.smoothstep(time,-.17,.62);
      const caught=MathUtils.smoothstep(time,-.176,.035);
      const dying=1-MathUtils.smoothstep(ruin,.58,life);
      const pulse=.26+.74*spread+.24*Math.exp(-((time-.17)**2)*42);
      const power=caught*pulse*dying;
      volume.bearing.value=radius*(1-MathUtils.smoothstep(ruin,.018,.33));
      volume.update(time,power);
      if(!flame.visible)return 0;
      const flutter=.94+.062*Math.sin(5.15*time+seed)+.046*Math.cos(9.8*time+seed*.37);
      const r=size*(.975+.08*Math.sin(seed*4.2))*(.56+.44*spread)*(.31+.69*dying);
      flame.scale.set(.729*r,1.34*r*flutter,.64*r);
      flame.position.y=MathUtils.lerp(at.y,bed,MathUtils.smoothstep(ruin,.06,.79))+.916*flame.scale.y;
      contact.copy(at);
      contact.y=flame.position.y-(.783-.113*spread)*flame.scale.y;
      contact.x+=r*.039*Math.sin(time*6.73+seed);
      contact.z+=r*.031*Math.cos(time*9.4+seed*2.);
      return power*flutter*(1+.117*Math.sin(14.*time+seed)*Math.cos(25.*time+2.*seed));
    },
    contact:at,position:contact,seed,get age(){return time;},
    spent(ruin:number){return ruin>=wait+life;},
    heat(){
      return MathUtils.smoothstep(time,-.53,.22)*(1-MathUtils.smoothstep(time,1.09,2.04));
    },
    dispose:volume.dispose,
  };
}
