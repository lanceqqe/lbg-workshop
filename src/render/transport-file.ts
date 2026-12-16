import volumeUrl from './workshop-rt.bin?url';

// All three formats restore the same RGBA buffer. Reuse one scratch
// allocation for delta blocks and individual indexed panoramas.
export function unpackTransport(data:ArrayBuffer):ArrayBuffer {
  if(data.byteLength<32)throw Error('Invalid lighting data');
  const header = new Uint32Array(data,0,8);
  const [format,x,y,z,views,width,floor] = header;
  const indexed=format===0x4c475433, size=width*width/2;
  if ((format !== 0x4c475431 && format !== 0x4c475432 && !indexed) ||
      !(x && y && z && views && floor && width) || width % 2 ||
      Math.max(x,6*y,z) > 256 || floor > 2048 || views > 128 || width > 2048 ||
      (indexed && size<=1024) ||
      data.byteLength !== 32 + 4*(6*x*y*z + floor*floor + views*size))
    throw Error('Invalid lighting data');
  if (format === 0x4c475431) return data;

  const block = 65536, planes = new Uint8Array(4*Math.max(block,indexed?size:0));
  const pixels = new Uint8Array(data,32,data.byteLength-32-(indexed?4*views*size:0));
  for (let start = 0; start < pixels.length; start += 4*block) {
    const count = Math.min(block,(pixels.length-start)/4);
    planes.set(pixels.subarray(start,start+4*count));
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0, i = start; j < count; j++, i += 4) {
      const green = planes[j+count];
      pixels[i] = r += planes[j]+green;
      pixels[i+1] = g += green;
      pixels[i+2] = b += planes[j+2*count]+green;
      pixels[i+3] = a += planes[j+3*count];
    }
  }
  if(indexed){
    const colors=new Uint32Array(planes.buffer,0,256);
    const panoramas=new Uint32Array(data,32+pixels.length);
    for(let start=0;start<panoramas.length;start+=size){
      planes.set(new Uint8Array(data,panoramas.byteOffset+start*4,4*size));
      const count=colors[255], first=1024+size;
      if(first+4*count>4*size)throw Error('Invalid lighting palette');
      let k=first;
      for(let j=0;j<size;j++){
        const tag=planes[1024+j];
        if(tag!==255){
          panoramas[start+j]=colors[tag];
          continue;
        }
        if(k>=first+count)throw Error('Invalid lighting literal');
        const g=planes[k+count];
        const r=(planes[k]+g)&255, b=(planes[k+2*count]+g)&255;
        panoramas[start+j]=r|(g<<8)|(b<<16)|(planes[k+3*count]<<24);
        k++;
      }
      if(k!==first+count)throw Error('Invalid lighting literal count');
    }
  }
  header[0] = 0x4c475431;
  return data;
}

// A slow download should never change the lighting. A transient error or
// corrupt cached response gets one fresh request. Navigation can cancel both.
export async function loadTransport(signal?:AbortSignal):Promise<ArrayBuffer|null> {
  for(const cache of ['default','reload'] as const){
    try {
      const response=await fetch(volumeUrl,{signal,cache});
      if(!response.ok||!response.body)throw Error('Missing lighting data');
      const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
      return unpackTransport(await new Response(stream).arrayBuffer());
    } catch (error) {
      if(signal?.aborted)return null;
      if(cache==='reload')console.warn('Запечённое освещение недоступно, включён обычный свет.',error);
    }
  }
  return null;
}
