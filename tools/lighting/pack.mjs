import {compressVolume} from '../compress-volume.mjs';

// Each view has 255 exact RGBA colours, a literal count and one tag per
// pixel. Tag 255 sends an uncommon colour to four lossless side planes.
function packPanoramas(raw,packed,offset,size) {
  if(size<=1024)return false;
  for(let start=offset;start<raw.length;start+=4*size){
    const counts=new Map();
    for(let i=start;i<start+size*4;i+=4){
      const color=raw.readUInt32LE(i);
      counts.set(color,(counts.get(color)??0)+1);
    }
    const common=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,255);
    const literals=size-common.reduce((n,[,count])=>n+count,0);
    if(1024+size+4*literals>4*size)return false;
    const palette=new Map();
    common.forEach(([color],index)=>{
      packed.writeUInt32LE(color,start+4*index);
      palette.set(color,index);
    });
    packed.writeUInt32LE(literals,start+1020);
    let k=start+1024+size;
    for(let j=0,i=start;j<size;j++,i+=4){
      const tag=palette.get(raw.readUInt32LE(i));
      packed[start+1024+j]=tag??255;
      if(tag!==undefined)continue;
      packed[k]=raw[i]-raw[i+1];
      packed[k+literals]=raw[i+1];
      packed[k+2*literals]=raw[i+2]-raw[i+1];
      packed[k+3*literals]=raw[i+3];
      k++;
    }
  }
  return true;
}

export function packLight(raw) {
  if (raw.length < 32 || raw.readUInt32LE(0) !== 0x4c475431 || raw.length % 4)
    throw Error('Expected an unpacked LGT1 lighting volume');
  const x=raw.readUInt32LE(4),y=raw.readUInt32LE(8),z=raw.readUInt32LE(12);
  const views=raw.readUInt32LE(16),width=raw.readUInt32LE(20);
  const floor=raw.readUInt32LE(24),size=width*width/2;
  const offset=32+4*(6*x*y*z+floor*floor);
  if(!width||!views||width%2||raw.length!==offset+4*views*size)
    throw Error('Invalid lighting dimensions');
  const packed = Buffer.alloc(raw.length);
  raw.copy(packed,0,0,32);
  const indexed=packPanoramas(raw,packed,offset,size);
  const end=indexed?offset:raw.length;
  packed.writeUInt32LE(indexed?0x4c475433:0x4c475432, 0);
  // LGT2 delta blocks still cover the room and floor. Use them for the
  // whole file if a panorama has too few repeats to fit its own buffer.
  const block = 65536;
  for (let start = 32; start < end; start += 4 * block) {
    const count = Math.min(block, (end - start) / 4);
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0, i = start; j < count; j++, i += 4) {
      const green = raw[i+1] - g;
      packed[start+j] = raw[i] - r - green;
      packed[start+j+count] = green;
      packed[start+j+2*count] = raw[i+2] - b - green;
      packed[start+j+3*count] = raw[i+3] - a;
      r = raw[i]; g = raw[i+1]; b = raw[i+2]; a = raw[i+3];
    }
  }
  return compressVolume(packed);
}
