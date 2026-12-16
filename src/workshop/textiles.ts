import { RepeatWrapping, SRGBColorSpace, TextureLoader, type MeshStandardMaterial, type Texture } from 'three';

// Shared CC0 scans. Neutralise the dye, keep the measured fibre direction
// and use OpenGL normals in tangent space. See tools/tailor-maps.mjs.
type Cloth='worsted'|'linen'|'hide';
type SetOfMaps={map:Texture;normalMap:Texture;roughnessMap:Texture};
const swatches=new Map<string,SetOfMaps>();

export async function loadSwatches(){
  const loader=new TextureLoader();
  await Promise.all((['worsted','linen','hide'] as const).map(async name=>{
    if(swatches.has(name))return;
    try{
      const [map,normalMap,roughnessMap]=await Promise.all(['','-normal','-roughness'].map(async suffix=>{
        const src=`${import.meta.env.BASE_URL}media/cloth/${name}${suffix}.webp`;
        const texture=await loader.loadAsync(src);
        texture.name=name+(suffix||'-warp');
        texture.wrapS=texture.wrapT=RepeatWrapping;
        texture.anisotropy=8;
        if(!suffix)texture.colorSpace=SRGBColorSpace;
        return texture;
      }));
      swatches.set(name,{map,normalMap,roughnessMap});
    }catch{
      // The procedural undercloth is also used in offline inspection.
      console.warn('Using the plain pattern for '+name);
    }
  }));
}

// Reuse the same image and GPU source for every panel. Only the UV
// repeat changes between a cuff, a pair of breeches and a waistcoat.
export function fabric(m:MeshStandardMaterial,name:Cloth,x=1,y=1,depth=1){
  const source=swatches.get(name);
  if(!source)return m;
  const key=name+'/'+x+'/'+y;
  let set=swatches.get(key);
  if(!set){
    function tile(t:Texture){
      const texture=t.clone();
      texture.repeat.set(x,y);
      return texture;
    }
    set={map:tile(source.map),normalMap:tile(source.normalMap),roughnessMap:tile(source.roughnessMap)};
    swatches.set(key,set);
  }
  Object.assign(m,set);
  m.normalScale.setScalar(depth);
  m.roughness=name==='hide'?.97:1;
  m.metalness=0;
  return m;
}
