import { InstancedMesh, Matrix4, type Camera, type Object3D, type Scene, type WebGLRenderer } from 'three';

// Some drivers don't finish creating the pipeline until its first draw.
// Run the effect layouts once with the real lights and HDR target behind
// the camera. The opening screen remains up until this frame is ready.
const effects=new WeakMap<Scene,{rack:Object3D;pending:boolean}>();
export function queueEffects(room:Scene,objects:Object3D){
  effects.set(room,{rack:objects,pending:true});
  return ()=>effects.delete(room);
}

// Three tracks the instance matrices separately from vertex buffers.
// The batches move from the staging group into the room at rupture.
export function releaseInstanceBuffers(room:Scene){
  const release=(node:Object3D)=>{if(node instanceof InstancedMesh)node.dispose();};
  room.traverse(release);
  effects.get(room)?.rack.traverse(release);
}

export function compileRoom(renderer:WebGLRenderer,room:Scene,camera:Camera){
  renderer.compile(room,camera);
  const batch=effects.get(room);
  if(batch&&!room.userData.ruined){
    renderer.compile(batch.rack,camera,room);
    batch.pending=true;
  }
}

export function renderRoom(renderer:WebGLRenderer,room:Scene,camera:Camera){
  const batch=effects.get(room);
  if(!batch?.pending){renderer.render(room,camera);return;}
  batch.pending=false;
  const {rack}=batch;
  const hidden:Object3D[]=[],culled:Object3D[]=[],batches:InstancedMesh[]=[];
  rack.traverse(node=>{
    if(!node.visible){hidden.push(node);node.visible=true;}
    if(node.frustumCulled){culled.push(node);node.frustumCulled=false;}
    if(node instanceof InstancedMesh&&node.count===0){
      batches.push(node);
      node.setMatrixAt(0,new Matrix4());
      node.count=1;
    }
  });
  rack.position.set(0,0,8).applyMatrix4(camera.matrixWorld);
  room.add(rack);
  rack.updateMatrixWorld(true);
  try{renderer.render(room,camera);}
  finally{
    rack.removeFromParent();
    for(const n of hidden)n.visible=false;
    for(const n of culled)n.frustumCulled=true;
    for(const batch of batches){
      batch.count=0;
      batch.instanceMatrix.array.fill(0,0,16);
      batch.instanceMatrix.needsUpdate=true;
    }
  }
}
