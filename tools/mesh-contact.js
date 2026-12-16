// Browser-side review geometry. Never infer the occupied volume from
// constructor parameters: even the rolling stock starts as a unit cube.
import { Box3, Line3, Matrix4, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const point=new Vector3(),line=new Line3(),relative=new Matrix4();

export function surface(mesh,root){
  const parents=[];
  for(let n=mesh;n&&n!==root;n=n.parent)parents.push(n);
  const deform=mesh.isSkinnedMesh||mesh.morphTargetInfluences!==undefined;
  const g=deform?mesh.geometry.clone():mesh.geometry;
  if(deform)g.morphAttributes={};
  const bounds=new Box3(),inverse=new Matrix4();
  let version=-1,dirty=true,tree;
  return {mesh,bounds,inverse,g,update(){
    if(!g.drawRange.count||parents.some(n=>!n.visible)){bounds.makeEmpty();return}
    const attr=g.attributes.position;
    if(deform){
      for(let k=0;k<attr.count;k++){
        mesh.getVertexPosition(k,point);
        attr.setXYZ(k,point.x,point.y,point.z);
      }
    }
    if(deform||attr.version!==version){
      g.computeBoundingBox();
      version=attr.version;dirty=true;
    }
    bounds.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
    inverse.copy(mesh.matrixWorld).invert();
  },tree(){
    if(!tree){
      // The visible part of a coil grows between ticks. Keep its full
      // topology and reject unrevealed triangles during the actual cast.
      const {start,count}=g.drawRange;
      g.setDrawRange(0,Infinity);
      try{tree=new MeshBVH(g,{indirect:true})}
      finally{g.setDrawRange(start,count)}
    }else if(dirty)tree.refit();
    dirty=false;
    return tree;
  }};
}

const drawn=({start,count},i)=>3*i>=start&&3*i<start+count;
// The returned point is in world space. Read it before the next cast.
export function intersection(a,b){
  if(!a.bounds.intersectsBox(b.bounds))return;
  relative.copy(a.inverse).multiply(b.mesh.matrixWorld);
  const hit=a.tree().bvhcast(b.tree(),relative,{intersectsTriangles:(x,y,i,j)=>
    drawn(a.g.drawRange,i)&&drawn(b.g.drawRange,j)&&x.intersectsTriangle(y,line,true)});
  if(hit)return line.getCenter(point).applyMatrix4(a.mesh.matrixWorld);
}
