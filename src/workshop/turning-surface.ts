import { DynamicDrawUsage, type BufferAttribute, type LatheGeometry } from 'three';
import { normalizeRange, sumFaces } from './dynamic-normals';

// A hidden lathe may run for many frames between GPU uploads. Combine
// outstanding edits, including a reset when the next blank arrives.
function changed(attribute:BufferAttribute,start:number,end:number){
  const prior=attribute.updateRanges[0];
  if(prior){
    end=Math.max(end,prior.start+prior.count);
    start=Math.min(start,prior.start);
    attribute.clearUpdateRanges();
  }
  attribute.addUpdateRange(start,end-start);
  attribute.needsUpdate=true;
}

export function turningSurface(blank:LatheGeometry){
  const {segments,points}=blank.parameters;
  const rings=points.length,stride=segments+1,row=stride*3;
  // Store axial sections contiguously. Triangle order and the duplicated
  // UV seam are unchanged. A narrow cut now takes two short buffer writes.
  const transpose=(i:number)=>(i%rings)*stride+Math.floor(i/rings);
  const faces=blank.index!.array;
  for(let i=0;i<faces.length;i++)faces[i]=transpose(faces[i]);
  for(const attr of Object.values(blank.attributes)){
    const data=attr.array.slice(),size=attr.itemSize;
    for(let i=0;i<attr.count;i++){
      const j=transpose(i);
      for(let k=0;k<size;k++)attr.array[j*size+k]=data[i*size+k];
    }
  }
  const position=blank.getAttribute('position') as BufferAttribute;
  const normal=blank.getAttribute('normal') as BufferAttribute;
  position.setUsage(DynamicDrawUsage);
  normal.setUsage(DynamicDrawUsage);
  const sums=new Float32Array(row*rings);
  const angles=Array.from({length:stride},(_,i)=>Math.PI*2*i/segments);
  const sin=angles.map(Math.sin),cos=angles.map(Math.cos);

  return (radii:number[],first:number,last:number)=>{
    const p=position.array;
    // Rings zero and N-1 are cap centres.
    for(let j=first;j<=last;j++){
      const r=radii[j];
      for(let i=0,k=(j+1)*row;i<stride;i++,k+=3){
        p[k]=r*sin[i];p[k+2]=r*cos[i];
      }
    }
    changed(position,(first+1)*row,(last+2)*row);
    // An edited ring changes the normals one ring to either side.
    // Include all incident triangles in the original accumulation order.
    const from=first,to=last+3;
    const lo=Math.max(0,from-1),hi=Math.min(rings-1,to);
    sums.fill(0,lo*row,(hi+1)*row);
    for(let i=0;i<segments;i++){
      const base=i*(rings-1);
      sumFaces(p,sums,faces,6*(base+lo),6*(base+hi));
    }
    normalizeRange(sums,from*row,to*row);
    for(let j=Math.max(1,from);j<Math.min(rings-1,to);j++){
      const a=j*row,b=a+3*segments;
      const x=sums[a]+sums[b],y=sums[a+1]+sums[b+1],z=sums[a+2]+sums[b+2];
      const len=Math.hypot(x,y,z)||1;
      sums[a]=sums[b]=x/len;sums[a+1]=sums[b+1]=y/len;sums[a+2]=sums[b+2]=z/len;
    }
    normal.array.set(sums.subarray(from*row,to*row),from*row);
    changed(normal,from*row,to*row);
  };
}
