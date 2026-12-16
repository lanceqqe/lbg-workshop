// Each dimension of both atlases fits the WebGL 2 minimum of 256.
// The X tile changes fastest, followed by Y and finally Z.
export const grids={
  cloud:{magic:0x47415331,x:56,y:56,z:56,tilesX:4,tilesY:4,tilesZ:3,bits:[7,7,5,5]},
  oil:{magic:0x4f494c31,x:42,y:84,z:42,tilesX:6,tilesY:3,tilesZ:4,bits:[7,5]},
};
export type GasKind=keyof typeof grids;
export function unpackGas(buffer:ArrayBuffer,kind:GasKind){
  const {magic,x,y,z,tilesX,tilesY,tilesZ,bits}=grids[kind];
  const w=x*tilesX,h=y*tilesY,voxels=w*h*z*tilesZ,channels=bits.length;
  const header=new DataView(buffer),count=header.getUint32(4,true);
  const start=8+voxels/8;
  if(header.getUint32(0)!==magic||!count||count>voxels||buffer.byteLength!==start+channels*count)
    throw Error('Invalid combustion sequence');
  const data=new Uint8Array(buffer),output=new Uint8Array(channels*voxels);
  const last=new Uint8Array(channels);
  let voxel=0,k=start;
  for(let frame=0;frame<tilesX*tilesY*tilesZ;frame++){
    const offset=(frame%tilesX)*x+(Math.floor(frame/tilesX)%tilesY)*y*w+Math.floor(frame/(tilesX*tilesY))*z*w*h;
    for(let slice=0;slice<z;slice++)for(let row=0;row<y;row++){
      let i=channels*(offset+(slice*h+row)*w);
      for(let col=0;col<x;col++,voxel++,i+=channels){
        if(!(data[8+(voxel>>3)]&(1<<(voxel&7))))continue;
        for(let channel=0;channel<channels;channel++){
          last[channel]+=data[k+channel*count];
          const v=last[channel],b=bits[channel];
          if(v>=(1<<b))throw Error('Invalid gas sample');
          output[i+channel]=(v<<(8-b))|(v>>(2*b-8));
        }
        k++;
      }
    }
  }
  if(k!==start+count)throw Error('Incomplete gas sequence');
  return output;
}
