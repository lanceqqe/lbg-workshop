import volumeUrl from './workshop-rt.bin?url';

// Decode LGT2 in place with one 256 KiB scratch block. Each channel wraps
// modulo 256 as the bytes are written. Keep LGT1 support for older bakes.
export function unpackTransport(data:ArrayBuffer):ArrayBuffer {
  const header = new Uint32Array(data,0,8);
  const [format,x,y,z,views,width,floor] = header;
  if ((format !== 0x4c475431 && format !== 0x4c475432) ||
      !(x && y && z && views && floor && width) || width % 2 ||
      Math.max(x,6*y,z) > 256 || floor > 2048 || views > 128 || width > 2048 ||
      data.byteLength !== 32 + 4*(6*x*y*z + floor*floor + views*width*width/2))
    throw Error('Invalid lighting data');
  if (format === 0x4c475431) return data;

  const block = 65536, planes = new Uint8Array(4*block);
  const pixels = new Uint8Array(data,32);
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
