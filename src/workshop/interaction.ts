import { gripOf, transmits } from './manual-drive';
import { pickSurface } from './pick-surface';
import { pieceAt } from './picked-part';
import { Mesh, Raycaster, Sphere, Vector2, Vector3, type Object3D, type PerspectiveCamera } from 'three';

type Response = {
  reach:number;
  centre:Vector3;
  value:number;
  rate:number;
  advance:number;
};

const bindings=new WeakMap<Object3D,Response>();

// The hit volume belongs to the actual joint. Its pose is always evaluated
// by the machine itself, so no accumulated transform can pull a crank apart.
export function respond(node:Object3D,reach:number,x=0,y=0,z=0) {
  const state={reach,centre:new Vector3(x,y,z),value:0,rate:0,advance:0};
  bindings.set(node,state);
  return state;
}

export function makeInteraction(scene:Object3D) {
  const items:{joint:Object3D;state:Response;station:number;root:Object3D}[]=[];
  // The room is assembled before the very first renderer traversal.
  scene.updateMatrixWorld(true);
  const guards:Mesh[]=[];
  for(const root of scene.children){
    if(!/^(Pattern stores|Hall · |Terrace flight|Gallery · master trip|Line · supply|station-|central-engine|Gallery drive )/.test(root.name))continue;
    root.traverse(n=>{
      if(n instanceof Mesh&&n.geometry.attributes.normal&&!n.userData.fluidParticle
        &&!n.material.transparent&&!n.material.isSpriteMaterial)guards.push(n);
    });
  }
  scene.traverse(joint=>{
    const state=bindings.get(joint);
    if(!state)return;
    let station=-1,root=joint;
    joint.traverseAncestors(node=>{
      if(node.name.startsWith('station-'))station=Number(node.name.slice(8))-1;
      if(node.parent===scene)root=node;
    });
    items.push({joint,state,station,root});
  });
  const ray=new Raycaster(),cursor=new Vector2(),sphere=new Sphere(),hit=new Vector3();
  let selected:Response|undefined;
  // A sphere is a broad phase only. Recheck the first visible surface
  // when the cursor moves, and periodically while a nearby part moves.
  let probed:Response|undefined,visible=true,age=0,px=NaN,py=NaN;
  const eye=new Vector3(),direction=new Vector3();
  function step(camera:PerspectiveCamera,position:number,dt:number,x?:number,y?:number) {
    age+=dt;
    let pick:typeof items[number]|undefined;
    if(x!==undefined&&y!==undefined && Math.abs(position-Math.round(position))<.17){
      camera.updateWorldMatrix(true,false);
      ray.setFromCamera(cursor.set(x,y),camera);
      let nearest=Infinity;
      for(const item of items){
        const {joint,state,station,root}=item;
        const grip=gripOf(joint);
        if((scene.userData.lineDamaged||root.userData.damaged)&&transmits(root,grip))continue;
        if(station!==-1 && station!==Math.round(position))continue;
        joint.updateWorldMatrix(true,false);
        sphere.center.copy(state.centre).applyMatrix4(joint.matrixWorld);
        sphere.radius=state.reach*joint.matrixWorld.getMaxScaleOnAxis();
        // Keep a small exit margin, otherwise the pendulum can retrigger
        // itself at the pointer boundary while it is already swinging.
        if(selected===state)sphere.radius*=1.17;
        if(!ray.ray.intersectSphere(sphere,hit))continue;
        const distance=hit.distanceToSquared(ray.ray.origin);
        if(distance<nearest){
          nearest=distance;
          pick=item;
        }
      }
    }
    if(pick){
      if(probed!==pick.state||age>.11||Math.abs(cursor.x-px)+Math.abs(cursor.y-py)>.007
        ||eye.distanceToSquared(ray.ray.origin)>.0004||direction.dot(ray.ray.direction)<.99995){
        probed=pick.state;px=cursor.x;py=cursor.y;age=0;
        eye.copy(ray.ray.origin);direction.copy(ray.ray.direction);
        sphere.center.copy(pick.state.centre).applyMatrix4(pick.joint.matrixWorld);
        const d=sphere.center.distanceTo(eye);
        pick.root.updateWorldMatrix(true,true);
        ray.far=d;
        const front=pickSurface(ray,guards);
        visible=!front||front.distance>=d-.002;
        if(front&&!visible){
          const mesh=front.object as Mesh,part=pieceAt(mesh,front.faceIndex!);
          const grip=gripOf(mesh);
          visible=!!pick.joint.getObjectById(mesh.id)||!!grip&&grip.hub===gripOf(pick.joint)?.hub||
            (front.distance>d-pick.state.reach*.9&&part?.mount?.handling!=='fixed'&&!part?.mount?.shelf&&part?.kind!=='support');
        }
        ray.far=Infinity;
      }
      if(!visible)pick=undefined;
    }
    const next=pick?.state;
    // Exact damped spring, independent of RAF rate. Unloaded weights swing
    // past vertical before resting, shafts coast without running backwards.
    const decay=4.8,frequency=11.6;
    const c=Math.cos(frequency*dt),s=Math.sin(frequency*dt),k=Math.exp(-decay*dt);
    for(const {state} of items){
      const target=next===state?1:0;
      if(!target && !state.rate && !state.value)continue;
      const a=state.value-target,b=(state.rate+decay*a)/frequency;
      const rest=k*(a*c+b*s);
      state.rate=k*frequency*(b*c-a*s)-decay*rest;
      const old=state.value;
      state.value=rest+target;
      state.advance+=dt*Math.max(0,(old+state.value)*.5);
      if(Math.abs(rest)+Math.abs(state.rate)<.0001){state.value=target;state.rate=0;}
    }
    selected=next;
    return pick?.joint.name;
  }
  return {step};
}
