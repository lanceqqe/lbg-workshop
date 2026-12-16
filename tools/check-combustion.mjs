// Node with TypeScript type stripping. Decode through the same routine as
// the browser worker, including sparse cells and the complete loop seam.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {grids,unpackGas} from '../src/render/combustion-data.ts';

for(const [kind,name] of [['oil','oil-flow'],['cloud','combustion']]){
  const asset=await readFile(new URL('../src/render/'+name+'.bin',import.meta.url));
  const bytes=Uint8Array.from(gunzipSync(asset));
  const {x,y,z,tilesX,tilesY,tilesZ,bits}=grids[kind];
  const w=x*tilesX,h=y*tilesY,channels=bits.length,frames=tilesX*tilesY*tilesZ;
  assert.ok(Math.max(w,h,z*tilesZ)<=256);
  assert.throws(()=>unpackGas(bytes.buffer.slice(0,-1),kind));
  assert.throws(()=>unpackGas(bytes.buffer,kind==='oil'?'cloud':'oil'));
  const data=unpackGas(bytes.buffer,kind);
  assert.equal(data.length,w*h*z*tilesZ*channels);
  const base=i=>i%tilesX*x+Math.floor(i/tilesX)%tilesY*y*w+Math.floor(i/(tilesX*tilesY))*z*w*h;
  const changes=[],values=Array(channels).fill(0);
  let used=0;
  for(let f=0;f<frames;f++){
    const curr=base(f),prev=base((f+frames-1)%frames);
    let change=0,mass=0;
    for(let k=0;k<z;k++)for(let j=0;j<y;j++)for(let i=0;i<x;i++){
      const cell=(k*h+j)*w+i;
      const offset=(curr+cell)*channels;
      const value=data[offset];
      if(value||kind==='oil'&&data[offset+1])used++;
      mass+=value;
      change+=Math.abs(value-data[(prev+cell)*channels]);
      for(let c=0;c<channels;c++)values[c]=Math.max(values[c],data[offset+c]);
    }
    assert.ok(mass>0&&change>0,'Empty or duplicated '+kind+' frame '+f);
    changes.push(change);
  }
  assert.ok(values.every(v=>v>0));
  assert.equal(used,new DataView(bytes.buffer).getUint32(4,true));
  if(kind==='oil')assert.ok(changes[0]<=1.2*Math.max(...changes.slice(1)),'Discontinuous oil loop');
  console.log(name,frames,'frames,',used,'active voxels,',asset.length,'bytes');
}
