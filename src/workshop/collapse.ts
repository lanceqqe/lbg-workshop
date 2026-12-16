import type { fireLights } from './firelight';
import { makeCombustion } from '../render/combustion';
import { ambientVolume } from '../render/baked-light';
import { queueEffects } from '../render/effect-programs';
import { pressureKick, type BlastView } from './blast-view';
import { isMachine } from './line-shaft';
import {
  AmbientLight, BackSide, DoubleSide, Group, HemisphereLight, Light, SpotLight, MathUtils, Matrix4, Mesh, MeshDepthMaterial, PlaneGeometry, Quaternion, Vector3, Vector4, type Data3DTexture, type Object3D,
  type PerspectiveCamera, type Scene, type PointLight,
} from 'three';
import { floorAt, towerCenter } from './views';
import { ashFall } from './ash';
import { makePlumes } from './fire';
import { ignitionSparks } from './ignition-sparks';
import { pressureRelease, type ReleaseSource } from './pressure-release';
import { planDamage, prepareShards, wreckage, type prepareFractures } from './wreckage';

const up=new Vector3(0,1,0);
const {smoothstep,clamp,lerp}=MathUtils;

// Warm the GPU resources now. Damage depends on the scene at rupture.
export function prepareCollapse(room:Scene,field:Data3DTexture,lite:boolean){
  const rack=new Group();
  const roots=room.children.filter(isMachine);
  const shards=prepareShards(rack,roots.length,lite);
  const ash=ashFall(rack,field,lite,roots);
  const gas=makeCombustion(room,field,roots.length+2);
  const plumes=makePlumes(field,lite,gas.oil);
  plumes.acquire(rack,0);
  const sparks=ignitionSparks(rack,room);
  // A plain casting can enter a lamp's shadow after a textured batch.
  // Warm its map-free depth variant with the same lights before the first
  // frame. The staging rack is removed as soon as that frame is drawn.
  const plane=lite?undefined:new PlaneGeometry(.01,.01);
  // The grouped window casters have positions only. A normal attribute
  // would select a different depth program at the first moving shadow.
  const positions=plane?.clone().deleteAttribute('normal');
  const depths=plane&&positions?[
    new Mesh(plane,new MeshDepthMaterial({side:BackSide})),
    new Mesh(positions,new MeshDepthMaterial({side:DoubleSide})),
    new Mesh(positions,new MeshDepthMaterial({side:BackSide})),
  ]:[];
  for(const mesh of depths)rack.add(mesh);
  const cancel=queueEffects(room,rack);
  return {
    ash,shards,gas,sparks,plumes,
    dispose(){
      cancel();plumes.dispose();
      plane?.dispose();positions?.dispose();
      for(const mesh of depths)mesh.material.dispose();
      sparks.dispose();
      gas.dispose();
      shards.dispose();ash.dispose();
    },
  };
}

export function collapse(room:Scene,eye:PerspectiveCamera,lite:boolean,resources:ReturnType<typeof prepareCollapse>,
  prepared:ReturnType<typeof prepareFractures>,first:Object3D,origin:Vector3,joint:Vector3,view?:BlastView){
  room.userData.ruined=true;
  const startPos=eye.position.clone(),startRot=eye.quaternion.clone();
  const startLens=eye.projectionMatrix.clone();
  const lookAt=towerCenter.clone().setY(2.46);
  const endRot=new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(startPos,lookAt,up));
  const releases:ReleaseSource[]=[];
  const dispose:Array<()=>void>=[];
  const lights:Array<{light:Light;power:number}>=[];
  const sky:Array<{light:Light;power:number}>=[];
  let elapsed=0;
  const random=Math.random;
  const flash=joint.clone(),kick=pressureKick(eye,flash);
  const scattering=new Vector4(flash.x,flash.y,flash.z,0);
  room.userData.blastLight=scattering;
  dispose.push(()=>{delete room.userData.blastLight;});
  const jet=flash.clone().sub(towerCenter).setY(0).normalize();
  const strikes=planDamage(room,first,origin,jet);
  // Reuse the existing shadow map. The beam originates at the broken lip
  // and crosses the mechanism. Keep its light slot and shader layout.
  const beam=room.getObjectByName('Tower · downlight') as SpotLight;
  const saved=beam.position.clone(),aim=beam.target.position.clone(),initial=beam.intensity;
  const skylight=towerCenter.clone().addScaledVector(jet,-1.11).setY(7.8);
  const floor=towerCenter.clone().addScaledVector(jet,.82).setY(.43);
  const colour=beam.color.clone();
  beam.position.copy(flash);
  beam.target.position.copy(towerCenter).addScaledVector(jet,-2).setY(1.05);
  beam.color.setHex(0xffce82);
  dispose.push(()=>{
    beam.position.copy(saved);beam.target.position.copy(aim);beam.color.copy(colour);beam.intensity=initial;
    for(const {light,power} of [...lights,...sky])light.intensity=power;
  });
  // The intact architecture is still a useful daylight environment, but
  // the local probes contain the outlines of the machines that just fell.
  const probes=ambientVolume(room);
  if(probes){
    const before=probes.weight.value;
    probes.weight.value=0;
    dispose.push(()=>{probes.weight.value=before;});
  }
  const environment=room.environmentIntensity;
  dispose.push(()=>{room.environmentIntensity=environment;});
  room.updateMatrixWorld(true);
  room.traverse(n=>{
    if(n instanceof AmbientLight||n instanceof HemisphereLight)sky.push({light:n,power:n.intensity});
    else if(n instanceof Light&&n!==beam&&!n.name.startsWith('Window · ')&&
      n.name!=='Bearing heat'&&n.name!=='Inspection lamp')lights.push({light:n,power:n.intensity});
    if(n.name==='Steam plume')n.visible=false;
  });
  const {ash,shards}=resources;
  const debris=wreckage(room,eye.position,strikes,lite,shards,prepared,jet);
  dispose.push(debris.dispose);
  ash.release(room,strikes);
  const {gas}=resources;
  gas.setOrigin(flash);
  function wave(position:Vector3,wait:number,scale:number,kind:ReleaseSource['kind'],bed?:number){
    const vent=new Group();
    vent.name='Line failure · plume';vent.position.copy(position);vent.scale.setScalar(scale);
    vent.rotation.y=Math.atan2(position.x,position.z-towerCenter.z);
    room.add(vent);
    const radius=Math.hypot(position.x,position.z-towerCenter.z);
    const floor=bed??(radius<2.18?.55:floorAt(radius));
    const source=pressureRelease(vent.position,wait,scale,floor,kind,random());
    releases.push(source);
    dispose.push(()=>vent.removeFromParent());
    return source;
  }
  const main=strikes.find(s=>s.root.name==='central-engine')!;
  const front=startPos.clone().sub(towerCenter).setY(0).normalize();
  const survey=towerCenter.clone().addScaledVector(front,8.94).setY(6.34);
  const surveyRot=new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(survey,towerCenter.clone().setY(.91),up));
  const outlet=wave(flash,0,1.73+main.power*.63,'outlet');
  const seam=flash.clone().lerp(towerCenter,.58).setY(3.19);
  const core=wave(seam,.064,3.68+main.power*.99,'core');
  wave(seam.clone().addScaledVector(jet,-2.31).setY(1.54),.164,2.58,'return');
  const stations=new Map<ReleaseSource,Object3D>();
  for(const {root,point,wait,power,damage} of strikes){
    if(root===main.root)continue;
    const bench=root.name.startsWith('station-');
    const bed=root.position.y;
    const source=wave(point,wait,(damage==='ash'?1.35:damage==='shattered'?1.04:.68)*Math.sqrt(power),
      bench&&damage!=='stripped'?'station':'vent',bed);
    if(bench&&damage!=='stripped')stations.set(source,root);
  }
  gas.release(releases);
  const clouds=releases.map(release=>release.cloud);
  return {
    strikes,
    tick(dt:number,glow:PointLight,lamps:ReturnType<typeof fireLights>){
      const steps=Math.max(1,Math.ceil(dt*90));
      for(let i=0;i<steps;i++){
        elapsed+=dt/steps;
        if(!room.userData.debrisSettled)debris.integrate(dt/steps,elapsed);
      }
      debris.moveLights(elapsed);
      ash.tick(elapsed);
      let outletPower=0,corePower=0;
      for(const source of releases){
        const level=source.tick(elapsed);
        if(source===outlet)outletPower=level;
        if(source===core)corePower=level;
        const station=stations.get(source);
        if(station&&level>.003){
          const c=source.cloud;
          lamps.add(station,c.centre,level*.68,.18+.61*c.heat,3.26+source.size*1.42);
        }
      }
      const clear=smoothstep(elapsed,.94,5.68);
      room.environmentIntensity=environment*(.92+.43*clear);
      for(const {light,power} of sky)light.intensity=power*(1.07+.63*clear);
      const flashPower=main.power*318*Math.exp(-elapsed*19)+outletPower;
      lamps.add(main.root,core.cloud.centre,corePower*.76,.27+.55*core.cloud.heat,9.3);
      const drift=smoothstep(elapsed,.046,.29),centre=core.cloud.centre;
      scattering.set(lerp(flash.x,centre.x,drift),lerp(flash.y,centre.y,drift),
        lerp(flash.z,centre.z,drift),Math.min(6.5,.016*flashPower+.029*corePower));
      glow.color.setRGB(1,.074+.51*Math.exp(-elapsed*4.9),.007+.18*Math.exp(-elapsed*8.8));
      glow.distance=lerp(11.45,3.54,smoothstep(elapsed,.31,1.91));
      if(flashPower>glow.intensity){
        glow.position.copy(flash).lerp(outlet.cloud.centre,smoothstep(elapsed,.03,.29));
        glow.intensity=flashPower;
      }
      const fade=1-.83*smoothstep(elapsed,.39,1.74);
      for(const {light,power} of lights)light.intensity=power*fade;
      if(elapsed<1.9){
        beam.intensity=flashPower*1.33+corePower*.59;
        beam.color.setRGB(1,.123+.48*Math.exp(-elapsed*5.4),.015+.25*Math.exp(-elapsed*9.));
      }
      else{
        beam.position.copy(skylight);beam.target.position.copy(floor);
        beam.color.setRGB(1,.903,.77);
        beam.intensity=(53+75*clear)*smoothstep(elapsed,1.9,2.97);
      }
      if(view)view.apply();
      else{
        const aim=smoothstep(elapsed,.24,1.89);
        const reveal=MathUtils.smootherstep(elapsed,1.52,4.7);
        eye.position.lerpVectors(startPos,survey,reveal);
        eye.quaternion.slerpQuaternions(startRot,endRot,aim).slerp(surveyRot,reveal);
        const m=eye.projectionMatrix.elements,ref=startLens.elements;
        const wider=Math.min(ref[5],1.28);
        m[5]=lerp(lerp(ref[5],wider,aim),Math.min(1.48,eye.aspect*2.34),reveal);m[0]=m[5]/eye.aspect;
        m[8]=ref[8]*(1-aim);m[9]=ref[9]*(1-aim);
        eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      }
      kick(elapsed);
      eye.updateMatrixWorld(true);
      gas.update(clouds,elapsed,eye);
      room.userData.debrisSettled=elapsed>=3.32&&debris.settled();
      // Moving casters use the ordinary rotating shadow and reflection
      // updates. A light cut is the only reason to refill every tile.
      if(elapsed>=1.9&&elapsed-dt<1.9)room.userData.shadowChange=true;
      room.userData.ruinTime=elapsed;
      return clamp(elapsed,0,20);
    },
    dispose(){for(const f of dispose)f();},
  };
}
