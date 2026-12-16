import { type Frustum, type Mesh, Vector3 } from 'three';

// A sector, a long pipe and a plank can have bounding spheres wider than a
// whole aisle. Test the oriented support point of their local box against
// each actual plane. A masked index is a subset of the same original box.
export function fitBounds(node:Mesh){
  const g=node.geometry;
  if(!node.frustumCulled||(g.attributes.position as {version?:number}).version||g.drawRange.count!==Infinity||
    'isInstancedMesh' in node||g.morphAttributes.position)return;
  if(!g.boundingBox)g.computeBoundingBox();
  const centre=g.boundingBox!.getCenter(new Vector3()),h=g.boundingBox!.getSize(new Vector3()).multiplyScalar(.5);
  if(!Number.isFinite(h.x+h.y+h.z))return;
  const original=node.intersectsFrustum;
  const test=function(this:Mesh,frustum:Frustum){
    if(!frustum.planes||(g.attributes.position as {version?:number}).version||this.geometry.attributes.position!==g.attributes.position)
      return original.call(this,frustum);
    const m=this.matrixWorld.elements;
    const cx=centre.x,cy=centre.y,cz=centre.z;
    const x=m[0]*cx+m[4]*cy+m[8]*cz+m[12],y=m[1]*cx+m[5]*cy+m[9]*cz+m[13],
      z=m[2]*cx+m[6]*cy+m[10]*cz+m[14];
    for(const plane of frustum.planes){
      const {x:a,y:b,z:c}=plane.normal;
      const d=a*x+b*y+c*z+plane.constant;
      if(d>=0)continue;
      const r=h.x*Math.abs(a*m[0]+b*m[1]+c*m[2])+h.y*Math.abs(a*m[4]+b*m[5]+c*m[6])+
        h.z*Math.abs(a*m[8]+b*m[9]+c*m[10]);
      if(d+r<-.00001)return false;
    }
    return true;
  };
  node.intersectsFrustum=test as typeof original;
  return ()=>{node.intersectsFrustum=original;};
}
