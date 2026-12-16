import { highDetail } from './parts';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import type { MeshStandardMaterial } from 'three';

import { background } from '../render/preparation';
import { makeNormals, tileData, slateData, slateDepth, slateSize, type Surface } from './surface-fields';

function toTexture(data: Uint8Array, color = false, resolution=Math.sqrt(data.length/4)) {
  const texture = new DataTexture(data, resolution, resolution, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

type Layers={map:DataTexture;roughnessMap:DataTexture;heights:Uint8Array;normals:Map<number,DataTexture>};
let cache:Map<string,Layers>|undefined;
// Each recipe is deterministic. Share its source pixels across the bays
// but give every surface its own UV transform. Release the cache afterwards.
export function shareSurfaces<T>(build:()=>T,slate?:Layers){
  const before=cache;
  cache=new Map();
  if(slate)cache.set('stone/'+slateSize,slate);
  try{return build();}finally{cache=before;}
}

export function textureMaterial(material: MeshStandardMaterial, kind: Surface, repeatX: number, repeatY: number, relief: number) {
  const resolution=highDetail()?(kind==='stone'?slateSize:kind==='cast-iron'?512:384):kind==='stone'?512:256;
  const key=kind+'/'+resolution;
  let tile=cache?.get(key);
  if(!tile){
    const {colour,finish,heights}=tileData(kind,resolution);
    tile={map:toTexture(colour,true),roughnessMap:toTexture(finish),heights,normals:new Map()};
    cache?.set(key,tile);
  }
  let normals=tile.normals.get(relief);
  if(!normals){
    normals=toTexture(makeNormals(tile.heights,resolution,relief*resolution*(kind==='stone'?.119:.16)));
    tile.normals.set(relief,normals);
  }
  function repeat(texture:DataTexture){
    const copy=texture.clone();
    copy.repeat.set(repeatX,repeatY);
    copy.anisotropy=kind==='stone'?16:8;
    return copy;
  }
  material.map=repeat(tile.map);
  material.roughnessMap=repeat(tile.roughnessMap);
  if(kind!=='stone')material.roughnessMap.userData.packedAlbedo='mono';
  material.normalMap=repeat(normals);
  return material;
}


// During live construction the 4M-texel quarry pattern can be computed
// concurrently with the machinery. Texture clones share the image source.
// The session waits for all three images before its first render.
export function preparePaving(){
  const empty=new Uint8Array(0);
  const map=toTexture(empty,true,slateSize);
  const roughnessMap=toTexture(empty,false,slateSize);
  const normal=toTexture(empty,false,slateSize);
  const tile={map,roughnessMap,heights:empty,normals:new Map([[slateDepth,normal]])};
  const job=background(
    ()=>new Worker(new URL('./paving-worker.ts',import.meta.url),{type:'module'}),
    null,(data:ReturnType<typeof slateData>|null)=>{
      const result=data??slateData();
      map.image.data=result.colour;
      roughnessMap.image.data=result.finish;
      normal.image.data=result.normals;
    });
  return {tile,...job};
}
