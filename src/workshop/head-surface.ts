import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three';

// Two shared multires surfaces. The variable parts (marking, expression, bone
// weights and sculpt) belong to individual actors and never touch this cache.
// The quantisation step is 1/128 mm. See tools/sculpt-heads.py.
type Shape={xyz:Float32Array;skin:Float32Array;index:Uint16BufferAttribute};
let heads:Shape[];

export async function loadHeads(){
  if(heads)return;
  const response=await fetch(`${import.meta.env.BASE_URL}media/portraits.bin`);
  if(!response.ok||!response.body)throw Error('Missing portraits');
  const stream=response.body.pipeThrough(new DecompressionStream('deflate'));
  const blob=await new Response(stream).arrayBuffer(),view=new DataView(blob);
  if(view.getUint32(0)!==0x4c424731)throw Error('Unknown portrait format');
  let offset=4;
  function unpack(){
    const n=view.getUint32(offset,true),faces=view.getUint32(offset+4,true);
    offset+=8;
    if(!n||n>65535||!faces||faces>n*2)throw Error('Invalid portrait topology');
    const words=new Uint16Array(blob,offset,6*n+3*faces);
    const xyz=new Float32Array(n*3),skin=new Float32Array(n*3);
    const corners=new Uint16Array(faces*3);
    let at=0;
    for(let d=0;d<6;d++){
      let total=0;
      for(let i=0;i<n;i++){
        total=(total+words[at++])&65535;
        if(d<3)xyz[3*i+d]=((total<<16)>>16)/128;
        else skin[3*i+d-3]=total/(d===5?255:65535);
      }
    }
    for(let d=0;d<3;d++){
      let k=0;
      for(let i=0;i<faces;i++){
        k=(k+words[at++])&65535;
        if(k>=n)throw Error('Invalid portrait index');
        corners[3*i+d]=k;
      }
    }
    offset+=words.byteLength;
    return {xyz,skin,index:new Uint16BufferAttribute(corners,1)};
  }
  heads=[unpack(),unpack()];
}

export function headSurface(role:number){
  const {xyz,skin,index}=heads[role===2?1:0];
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geometry.setAttribute('skinCoords',new Float32BufferAttribute(skin,3));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(new Float32Array(xyz.length/3*4),4));
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(new Uint16Array(xyz.length/3*4),4));
  geometry.setIndex(index);
  return geometry;
}
