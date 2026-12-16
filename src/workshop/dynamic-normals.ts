import { BufferAttribute, BufferGeometry, type TypedArray } from 'three';

// Area-weighted normals for the workshop's changing indexed grids. Keep
// the same face order and weighting as BufferGeometry.computeVertexNormals,
// writing directly into the persistent position and normal buffers.
export function updateNormals(geometry:BufferGeometry) {
  const {position,normal}=geometry.attributes;
  const index=geometry.index;
  if(!index || !(position instanceof BufferAttribute) ||
      normal && !(normal instanceof BufferAttribute)){
    geometry.computeVertexNormals();
    return;
  }
  const p=position.array,faces=index.array;
  const target=normal??new BufferAttribute(new Float32Array(p.length),3);
  if(!normal)geometry.setAttribute('normal',target);
  const n=target.array;
  n.fill(0);
  sumFaces(p,n,faces,0,faces.length);
  normalizeRange(n,0,n.length);
  target.needsUpdate=true;
}

export function sumFaces(p:TypedArray,n:TypedArray,faces:TypedArray,start:number,end:number){
  for(let i=start;i<end;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
    const ux=p[c]-p[b],uy=p[c+1]-p[b+1],uz=p[c+2]-p[b+2];
    const vx=p[a]-p[b],vy=p[a+1]-p[b+1],vz=p[a+2]-p[b+2];
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    n[a]+=x;n[a+1]+=y;n[a+2]+=z;
    n[b]+=x;n[b+1]+=y;n[b+2]+=z;
    n[c]+=x;n[c+1]+=y;n[c+2]+=z;
  }
}

export function normalizeRange(n:TypedArray,start:number,end:number){
  for(let i=start;i<end;i+=3){
    const x=n[i],y=n[i+1],z=n[i+2];
    const lengthSq=x*x+y*y+z*z;
    if(lengthSq===0)continue;
    const inv=1/Math.sqrt(lengthSq);
    n[i]=x*inv;n[i+1]=y*inv;n[i+2]=z*inv;
  }
}

// The base and each absolute morph use exactly the same topology. Reuse
// the index buffer, but store the corresponding normals with each pose.
// Otherwise a blink keeps the highlight and trough of the open eye.
export function morphNormals(geometry:BufferGeometry){
  const base=geometry.attributes.normal;
  const shape=new BufferGeometry();
  shape.setIndex(geometry.index);
  geometry.morphAttributes.normal=geometry.morphAttributes.position!.map(position=>{
    shape.setAttribute('position',position);
    shape.deleteAttribute('normal');
    updateNormals(shape);
    const n=shape.attributes.normal;
    for(let i=0;i<n.count;i++){
      if(n.getX(i)===0&&n.getY(i)===0&&n.getZ(i)===0)
        n.setXYZ(i,base.getX(i),base.getY(i),base.getZ(i));
    }
    return n;
  });
}
