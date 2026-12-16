import { Box3, Mesh, Vector3, type Object3D, type Scene } from 'three';
import { pieces, type Mount, type Piece } from './parts-index';
import { liftPart, sourceShape, type PickedPart } from './picked-part';

type Site={root:Object3D;mesh:Mesh;piece:Piece;meshes:Set<Mesh>};
export type Shelf={link:Mount;position:Vector3;angle:number;half:Vector3};
const up=new Vector3(0,1,0);

// The cabinet may have been rotated, scaled and merged into a long wall
// batch. Recover just this board in its own frame, not the batch's AABB.
function board(link:Mount,site:Site):Shelf {
  const {mesh,piece}=site;
  const geometry=sourceShape(mesh),point=new Vector3(),bounds=new Box3();
  const z=piece.axis.clone().transformDirection(mesh.matrixWorld);
  const angle=Math.atan2(z.x,z.z);
  for(let i=piece.start;i<piece.start+piece.count;i++){
    point.fromBufferAttribute(geometry.attributes.position,geometry.index?.getX(i)??i);
    bounds.expandByPoint(point.applyMatrix4(mesh.matrixWorld).applyAxisAngle(up,-angle));
  }
  const position=bounds.getCenter(new Vector3()).applyAxisAngle(up,angle);
  return {link,position,angle,half:bounds.getSize(new Vector3()).multiplyScalar(.5)};
}

export function mountings(scene:Scene,roots:Object3D[]){
  const sites=new Map<Mount,Site>();
  let indexed=false;
  function index(){
    if(indexed)return;
    indexed=true;
    for(const root of roots)root.traverse(mesh=>{
      if(!(mesh instanceof Mesh)||!mesh.geometry.attributes.normal)return;
      for(const piece of pieces(mesh)){
        if(!piece.mount)continue;
        let site=sites.get(piece.mount);
        if(!site){
          site={root,mesh,piece,meshes:new Set()};
          sites.set(piece.mount,site);
        }
        site.meshes.add(mesh);
      }
    });
  }
  function shelves(){
    index();
    const list:Shelf[]=[];
    for(const [link,site] of sites)if(link.shelf)list.push(board(link,site));
    return list;
  }

  function detach(held:PickedPart){
    const dropped:PickedPart[]=[];
    if(!held.mounts.size)return dropped;
    index();
    for(const link of held.mounts)link.detached=true;
    // Each direct dependent falls independently. Its own still-bolted
    // parts travel as one rigid body. A shared second support can carry it.
    const pending=[...held.mounts].flatMap(support=>support.children);
    function gather(link:Mount,group:Set<Mount>,meshes:Set<Mesh>){
      const site=sites.get(link);
      if(!site||link.detached||!link.requiresAll&&link.parents.some(p=>!p.detached))return;
      // A loose tool lying on the next book has its own centre of mass.
      // Only fittings bolted to the falling support belong to its body.
      if(group.size&&site.piece.tool){pending.push(link);return;}
      link.detached=true;
      group.add(link);
      for(const mesh of site.meshes)meshes.add(mesh);
      for(const child of link.children)gather(child,group,meshes);
    }
    for(const link of pending){
      const site=sites.get(link);
      if(!site||link.detached)continue;
      const group=new Set<Mount>(),meshes=new Set<Mesh>();
      gather(link,group,meshes);
      if(!group.size)continue;
      const item=liftPart(scene,site.root,[...meshes],site.mesh,site.piece,undefined,group);
      if(item)dropped.push(item);
      for(const member of group)if(!item?.mounts.has(member))member.detached=false;
    }
    return dropped;
  }
  return {shelves,detach};
}
