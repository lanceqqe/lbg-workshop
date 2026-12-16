import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

export type IndexSource={
  index:ArrayLike<number>;
  positions:Float32Array;
  normals:Float32Array;
};

// Meshopt returns distance in local units. Preserving normal direction is
// important even on tiny faces because polished rims are often subpixel.
export function shorten(source:IndexSource){
  const {index,positions,normals}=source;
  const full=new Uint32Array(index);
  const target=3*Math.floor(index.length/24);
  const levels:{indices:Uint16Array|Uint32Array;error:number}[]=[];
  let last=index.length;
  // Weld nothing across a shoulder or UV seam. Each variant is derived
  // directly from the source, so reduction errors never accumulate.
  for(const limit of index.length>11500?[.00032,.00096,.00204]:[.00096]){
    const weight=limit<.0005?.7:limit<.001?.36:.21;
    const [indices,error]=MeshoptSimplifier.simplifyWithAttributes(
      full,positions,3,normals,3,[weight,weight,weight],null,target,limit,['ErrorAbsolute'],
    );
    if(!indices.length||indices.length>last*.84)continue;
    levels.push({indices:positions.length>3*65535?indices:new Uint16Array(indices),error:Math.max(limit*.62,error)});
    last=indices.length;
    if(last<=target*1.15)break;
  }
  return levels.length?levels.reverse():undefined;
}
export type ShortIndex=ReturnType<typeof shorten>;
