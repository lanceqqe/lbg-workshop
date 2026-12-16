import {
  BufferAttribute, BufferGeometry, Mesh, StaticDrawUsage, Vector3,
  type PerspectiveCamera, type Scene,
} from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { shorten, type IndexSource, type ShortIndex } from './index-stream';
import { background } from './preparation';

// Only the index changes. The simplifier respects hard edges, separate
// islands and UV seams. No attribute copy, no new material or program.
// The error returned by meshopt is in local units, before the root scale.
type Reduction = { geometry:BufferGeometry; error:number };
function streams(source:BufferGeometry):IndexSource|undefined{
  const {position}=source.attributes;
  const index=source.index;
  if(!index||index.count<1050||index.version||source.drawRange.count!==Infinity||
    !position||position.itemSize!==3||!(position instanceof BufferAttribute)||
    position.usage!==StaticDrawUsage||position.version||!(position.array instanceof Float32Array)||
    source.morphAttributes.position||source.attributes.skinIndex)return;

  const normals=source.attributes.normal;
  if(!(normals instanceof BufferAttribute)||!(normals.array instanceof Float32Array))return;
  return {index:index.array,positions:position.array,normals:normals.array};
}

const prepared=new WeakMap<BufferGeometry,ShortIndex>();

// Work on copies of immutable streams. The originals never leave the
// main thread, which also uses them for picking and loose-part physics.
export function prepareIndices(scene:Scene){
  if(!MeshoptSimplifier.supported)return;
  const jobs=new Map<BufferGeometry,IndexSource>();
  eachCasting(scene,mesh=>{
    if(jobs.has(mesh.geometry)||prepared.has(mesh.geometry))return;
    const data=streams(mesh.geometry);
    if(data)jobs.set(mesh.geometry,data);
  });
  // Leave room for the main thread, paving and the winding worker. More
  // than four simultaneous copies gain little on a ten-core machine.
  const cores=globalThis.navigator?.hardwareConcurrency||4;
  const parallelism=Math.min(4,Math.max(1,Math.floor(cores/2)));
  const queues=Array.from({length:parallelism},()=>({cost:0,sources:[] as BufferGeometry[],input:[] as IndexSource[]}));
  for(const [source,data] of [...jobs].sort((a,b)=>b[1].index.length-a[1].index.length)){
    const group=queues.reduce((a,b)=>a.cost<b.cost?a:b);
    group.cost+=data.index.length;
    group.sources.push(source);
    group.input.push(data);
  }
  const tasks=queues.filter(q=>q.cost>0).map(({sources,input})=>background(
    ()=>new Worker(new URL('./indices-worker.ts',import.meta.url),{type:'module'}),input,
    (result:ShortIndex[]|null)=>{
      if(result)for(let i=0;i<sources.length;i++)prepared.set(sources[i],result[i]);
    }));
  return {ready:Promise.all(tasks.map(t=>t.ready)),stop(){for(const task of tasks)task.stop();}};
}

function reduce(source:BufferGeometry):Reduction[]|undefined{
  const data=streams(source);
  if(!data)return;
  const result=prepared.has(source)?prepared.get(source):shorten(data);
  if(!result)return;
  return result.map(({indices,error})=>{
    const geometry=new BufferGeometry();
    geometry.attributes={...source.attributes};
    geometry.setIndex(new BufferAttribute(indices,1));
    geometry.boundingSphere=source.boundingSphere;
    geometry.boundingBox=source.boundingBox;
    geometry.userData.rasterError=error;
    return {geometry,error};
  });
}

function eachCasting(scene:Scene,visit:(mesh:Mesh)=>void){
  for(const root of scene.children){
    if('isCamera' in root||root.children.some(c=>c.name.startsWith('placard-')))continue;
    root.traverse(mesh=>{
      if(!(mesh instanceof Mesh)||mesh.material.transparent||mesh.material.userData?.terrace||
        Array.isArray(mesh.material)||'isInstancedMesh' in mesh||!mesh.geometry.attributes.normal)return;
      visit(mesh);
    });
  }
}

// Choose once per visible pose, never from a frame-rate measurement.
// Hide the change below a quarter pixel at the closest point on each
// casting. Editing, ray picking and inspection always see the source mesh.
export function rasterGeometry(scene:Scene){
  const cache=new Map<BufferGeometry,Reduction[]|undefined>();
  const entries:{mesh:Mesh;source:BufferGeometry;reduced:Reduction[];centre:Vector3;half:Vector3}[]=[];
  const centre=new Vector3();
  eachCasting(scene,mesh=>{
      const source=mesh.geometry;
      if(!cache.has(source))cache.set(source,reduce(source));
      const reduced=cache.get(source);
      if(!reduced)return;
      if(!source.boundingSphere)source.computeBoundingSphere();
      if(!source.boundingBox)source.computeBoundingBox();
      for(const level of reduced){
        level.geometry.boundingSphere=source.boundingSphere;
        level.geometry.boundingBox=source.boundingBox;
      }
      entries.push({mesh,source,reduced,centre:source.boundingBox!.getCenter(new Vector3()),
        half:source.boundingBox!.getSize(new Vector3()).multiplyScalar(.5)});
  });
  const changed:typeof entries=[];
  return {
    begin(camera:PerspectiveCamera,height:number){
      const pixels=.5*height*camera.projectionMatrix.elements[5];
      for(const entry of entries){
        const {mesh,source,reduced}=entry;
        // A private index may have a missing piece. Never repopulate it.
        if(mesh.geometry!==source||!mesh.visible||source.drawRange.count!==Infinity||
          source.index!.version||(source.attributes.position as BufferAttribute).version)continue;
        // The nearest oriented corner is a tighter conservative bound
        // than the tip of a sphere surrounding a flat shelf or gear.
        centre.copy(entry.centre).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const scale=mesh.matrixWorld.getMaxScaleOnAxis();
        const v=camera.matrixWorldInverse.elements,m=mesh.matrixWorld.elements,h=entry.half;
        const near=-centre.z-h.x*Math.abs(v[2]*m[0]+v[6]*m[1]+v[10]*m[2])
          -h.y*Math.abs(v[2]*m[4]+v[6]*m[5]+v[10]*m[6])
          -h.z*Math.abs(v[2]*m[8]+v[6]*m[9]+v[10]*m[10]);
        if(near<.86)continue;
        for(const level of reduced){
          if(near*.235<=level.error*scale*pixels)continue;
          mesh.geometry=level.geometry;
          changed.push(entry);break;
        }
      }
    },
    end(){
      for(const {mesh,source} of changed)mesh.geometry=source;
      changed.length=0;
    },
    dispose(){
      for(const reduced of cache.values())if(reduced)for(const level of reduced)level.geometry.dispose();
      entries.length=changed.length=0;
      cache.clear();
    },
  };
}
