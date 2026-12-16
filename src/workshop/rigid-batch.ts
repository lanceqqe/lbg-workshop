import { BufferAttribute, BufferGeometry, Matrix3, type Mesh } from 'three';

// Extrusions repeat face corners, cylinders repeat cap centres. Keep
// hard edges, UV seams and even signed zeros. Only identical float tuples
// share an index, in first-use order, so face indices remain pickable.
export function indexBlank<T extends BufferGeometry>(shape:T):T{
  const attributes=Object.values(shape.attributes);
  const count=shape.attributes.position.count;
  const words=attributes.map(a=>new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length));
  const slots=new Uint32Array(2**Math.ceil(Math.log2(count*2)));
  const mask=slots.length-1;
  const indices=new Uint32Array(count);
  let next=0;
  for(let i=0;i<count;i++){
    let hash=0x811c9dc5;
    for(let j=0;j<words.length;j++){
      const size=attributes[j].itemSize,source=words[j];
      for(let k=i*size;k<(i+1)*size;k++)hash=Math.imul(hash^source[k],16777619);
    }
    let slot=(hash^(hash>>>16))&mask;
    probe: while(slots[slot]){
      const other=slots[slot]-1;
      for(let j=0;j<words.length;j++){
        const size=attributes[j].itemSize,data=words[j];
        for(let k=0;k<size;k++)if(data[i*size+k]!==data[other*size+k]){
          slot=(slot+1)&mask;
          continue probe;
        }
      }
      break;
    }
    if(!slots[slot]){
      slots[slot]=++next;
      for(let j=0;j<words.length;j++){
        const size=attributes[j].itemSize;
        words[j].copyWithin((next-1)*size,i*size,(i+1)*size);
      }
    }
    indices[i]=slots[slot]-1;
  }
  for(const [key,a] of Object.entries(shape.attributes))
    shape.setAttribute(key,new BufferAttribute(a.array.slice(0,next*a.itemSize),a.itemSize));
  if(shape.index){
    const elements=shape.index.array;
    for(let i=0;i<elements.length;i++)elements[i]=indices[elements[i]];
  }else{
    shape.setIndex(new BufferAttribute(next<65536?new Uint16Array(indices):indices,1));
  }
  return shape;
}

// Repeated drawers, trusses and engine banks often have identical UVs,
// normals or topology even when their positions differ. Reuse just those
// immutable streams. Each batch keeps its own picking and fitting spans.
export function stockStreams(){
  const cache=new Map<number,BufferAttribute[]>();
  return (data:Float32Array|Uint32Array|Uint16Array,size:number)=>{
    const words=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
    let hash=words.length;
    for(let i=0;i<16;i++)hash=Math.imul(hash^words[Math.floor(i*words.length/16)],16777619);
    const candidates=cache.get(hash)??[];
    next:for(const attr of candidates){
      if(attr.itemSize!==size||attr.array.constructor!==data.constructor||attr.array.length!==data.length)continue;
      const other=new Uint8Array(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength);
      for(let i=0;i<words.length;i++)if(words[i]!==other[i])continue next;
      return attr;
    }
    const attribute=new BufferAttribute(data,size);
    candidates.push(attribute);
    cache.set(hash,candidates);
    return attribute;
  };
}

// Allocate the final batch once. Transform directly into slices of its
// vertex streams instead of cloning, transforming and merging each screw.
// More unusual layouts (colours, tangents, etc.) take the generic path.
export function combineCastings(meshes:Mesh[],stream:ReturnType<typeof stockStreams>){
  let vertices=0,elements=0,indexed=false;
  for(const mesh of meshes){
    const g=mesh.geometry,{position,normal,uv}=g.attributes;
    if(Object.keys(g.attributes).length!==3||Object.keys(g.morphAttributes).length||
      ![position,normal,uv].every(a=>a instanceof BufferAttribute&&a.array instanceof Float32Array&&!a.normalized)||
      position.itemSize!==3||normal.itemSize!==3||uv.itemSize!==2)return;
    vertices+=position.count;
    elements+=g.index?.count??position.count;
    indexed||=!!g.index;
  }
  const geometry=new BufferGeometry();
  const positions=new Float32Array(3*vertices),normals=new Float32Array(3*vertices),uvs=new Float32Array(2*vertices);
  const indices=indexed?(vertices<65536?new Uint16Array(elements):new Uint32Array(elements)):null;
  const transform=new Matrix3();
  let vertex=0,element=0;
  for(const mesh of meshes){
    mesh.updateMatrix();
    const {attributes:{position,normal,uv},index}=mesh.geometry;
    const end=vertex+position.count;
    positions.set(position.array,vertex*3);
    normals.set(normal.array,vertex*3);
    uvs.set(uv.array,vertex*2);
    new BufferAttribute(positions.subarray(vertex*3,end*3),3).applyMatrix4(mesh.matrix);
    new BufferAttribute(normals.subarray(vertex*3,end*3),3).applyNormalMatrix(transform.getNormalMatrix(mesh.matrix));
    if(indices){
      if(index){
        for(let i=0;i<index.count;i++)indices[element++]=vertex+index.array[i];
      }else{
        for(let i=vertex;i<end;i++)indices[element++]=i;
      }
    }
    vertex=end;
  }
  geometry.setAttribute('position',stream(positions,3));
  geometry.setAttribute('normal',stream(normals,3));
  geometry.setAttribute('uv',stream(uvs,2));
  if(indices)geometry.setIndex(stream(indices,1));
  return geometry;
}
