import {
  Box3, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Quaternion, Vector3,
  type Object3D, type Scene,
} from 'three';
import { indexMaskedShape, pieces, type Mount, type Piece } from './parts-index';

// A casting can contain hundreds of parts. Blank just the vacated index
// ranges on this particular instance, keeping the shared source intact.
type Mask = {source:BufferGeometry; privateShape:BufferGeometry; holes:Set<number>};
const masks=new WeakMap<Mesh,Mask>();
export function sourceShape(mesh:Mesh){return masks.get(mesh)?.source??mesh.geometry;}
export function fittedSpan(mesh:Mesh,span:Piece){
  return !masks.get(mesh)?.holes.has(span.start);
}
export function hasFittedPiece(mesh:Mesh){
  const mask=masks.get(mesh);
  return !mask||pieces(mesh).some(p=>!mask.holes.has(p.start));
}
function removeRange(mesh:Mesh,start:number,count:number){
  let mask=masks.get(mesh);
  if(!mask){
    const source=mesh.geometry;
    const privateShape=new BufferGeometry().copy(source);
    if(!privateShape.index)privateShape.setIndex(Array.from({length:source.attributes.position.count},(_,i)=>i));
    indexMaskedShape(privateShape,mesh);
    mask={source,privateShape,holes:new Set()};
    masks.set(mesh,mask);
    mesh.geometry=privateShape;
  }
  const {source,privateShape,holes}=mask;
  holes.add(start);
  const index=privateShape.index!;
  index.array.fill(0,start,start+count);
  index.needsUpdate=true;
  return ()=>{
    holes.delete(start);
    if(!holes.size){
      mesh.geometry=source;
      masks.delete(mesh);
      privateShape.dispose();
    }else{
      for(let i=start;i<start+count;i++)index.setX(i,source.index?.getX(i)??i);
      index.needsUpdate=true;
    }
  };
}

export function pieceAt(mesh:Mesh,face:number){
  return pieces(mesh).find(p=>face*3>=p.start&&face*3<p.start+p.count);
}
function cut(mesh:Mesh,span:Piece,frame:Matrix4){
  const source=sourceShape(mesh);
  const shape=new BufferGeometry();
  for(const [name,attribute] of Object.entries(source.attributes)){
    const size=attribute.itemSize, result=new Float32Array(span.count*size);
    for(let i=0;i<span.count;i++){
      const index=source.index?.getX(span.start+i)??(span.start+i);
      for(let j=0;j<size;j++)result[i*size+j]=attribute.getComponent(index,j);
    }
    shape.setAttribute(name,new Float32BufferAttribute(result,size));
  }
  shape.applyMatrix4(frame.clone().multiply(mesh.matrixWorld));
  const result=new Mesh(shape,mesh.material);
  result.castShadow=mesh.castShadow;
  result.receiveShadow=mesh.receiveShadow;
  result.layers.mask=mesh.layers.mask;
  result.renderOrder=mesh.renderOrder;
  result.name=mesh.name;
  return result;
}

export type PickedPart=NonNullable<ReturnType<typeof liftPart>>;
export function liftPart(scene:Scene,root:Object3D,objects:Mesh[],mesh:Mesh,part:Piece,assembly?:Object3D,
  attached?:Set<Mount>){
  const fragments:Array<{source:Mesh;span:Piece}>=[];
  function take(source:Mesh,span:Piece){
    if(!fittedSpan(source,span))return;
    const draw=sourceShape(source).drawRange;
    const start=Math.max(span.start,draw.start),end=Math.min(span.start+span.count,draw.start+draw.count);
    if(end>start)fragments.push({source,span:{...span,start,count:end-start}});
  }
  if(assembly){
    assembly.traverseVisible(n=>{
      if(n instanceof Mesh&&n.geometry.attributes.normal)for(const p of pieces(n))take(n,p);
    });
  }else if(attached){
    for(const n of objects)for(const p of pieces(n))if(p.mount&&attached.has(p.mount))take(n,p);
  }else if(part.unit){
    for(const n of objects)for(const p of pieces(n))if(p.unit===part.unit)take(n,p);
  }else take(mesh,part);
  if(!fragments.length)return;
  // Work in the bench's rigid frame so an elongated tool keeps its real
  // dimensions and a drawer travels along its original rails.
  const object=new Group();
  const orientation=root.getWorldQuaternion(new Quaternion());
  const frame=new Matrix4().makeRotationFromQuaternion(orientation.clone().invert());
  const axis=part.axis.clone().transformDirection(mesh.matrixWorld);
  const parts=fragments.map(({source,span})=>cut(source,span,frame));
  const bounds=new Box3();
  for(const p of parts){
    p.geometry.computeBoundingBox();
    bounds.union(p.geometry.boundingBox!);
  }
  const centre=bounds.getCenter(new Vector3());
  const half=bounds.getSize(new Vector3()).multiplyScalar(.5);
  if(!Number.isFinite(half.length())||half.lengthSq()<1e-10){
    for(const p of parts)p.geometry.dispose();
    return;
  }
  for(const p of parts){
    p.geometry.translate(-centre.x,-centre.y,-centre.z);
    object.add(p);
  }
  const rest=centre.applyQuaternion(orientation);
  object.position.copy(rest);
  object.quaternion.copy(orientation);
  const mounts=new Set<Mount>();
  for(const {span} of fragments)if(span.mount)mounts.add(span.mount);
  object.name='Loose · '+(assembly?.name||part.mount?.name||part.tool||mesh.name||part.kind);
  for(const p of parts)p.layers.enable(6);
  scene.add(object);
  const restore=fragments.map(({source,span})=>removeRange(source,span.start,span.count));
  // Decorative receiver planes are excluded from picking. Mask only the
  // matching span, even if other objects share this contact material.
  const units=new Set(fragments.map(({span})=>span.unit).filter(Boolean));
  if(units.size)root.traverse(node=>{
    if(!(node instanceof Mesh)||!node.material.isMeshBasicMaterial||
      !node.material.transparent||node.material.depthWrite)return;
    for(const span of pieces(node))if(span.contactFor&&units.has(span.contactFor))
      restore.push(removeRange(node,span.start,span.count));
  });
  if(part.kind==='drawer')axis.set(0,0,1).applyQuaternion(orientation);
  let live=true;
  // On support loss the primary mounting owns the whole falling assembly.
  // Subsequent picks reuse this object even though its new meshes are cut.
  const acoustic=part.acoustic??part.mount?.acoustic;
  return {object,axis,rest,half,orientation,root,mounts,kind:part.kind,tool:part.tool,acoustic,restore(){
    if(!live)return;
    live=false;
    for(const link of mounts)link.detached=false;
    object.removeFromParent();
    for(const p of parts)p.geometry.dispose();
    for(const putBack of restore)putBack();
  }};
}
