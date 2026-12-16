import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createServer} from 'vite';
import {packLight} from './lighting/pack.mjs';

const vite=await createServer({
  configFile:false, server:{middlewareMode:true,hmr:false,watch:null},
  optimizeDeps:{noDiscovery:true}, logLevel:'error',
});
try {
  const {unpackTransport}=await vite.ssrLoadModule('/src/render/transport-file.ts');
  const decode=bytes=>Buffer.from(unpackTransport(Uint8Array.from(gunzipSync(bytes)).buffer));

  // Cross several plane boundaries and end on a partial block. Include
  // overflow in both directions, unrelated alpha values and strong edges.
  const raw=Buffer.alloc(32+4*(6*23*8*23+353*353+2*128*128/2));
  new Uint32Array(raw.buffer,raw.byteOffset,8).set([0x4c475431,23,8,23,2,128,353,4]);
  for(let i=32;i<raw.length;i++)raw[i]=(i*71)^(i>>>5)^(i>>>12);
  const original=Buffer.from(raw);
  assert.equal(Buffer.compare(decode(packLight(raw)),original),0);
  assert.equal(Buffer.compare(raw,original),0);
  assert.equal(unpackTransport(raw.buffer),raw.buffer);
  assert.throws(()=>unpackTransport(raw.buffer.slice(0,-4)),/Invalid lighting/);
  assert.throws(()=>unpackTransport(new ArrayBuffer(15)),/Invalid lighting/);
  assert.throws(()=>unpackTransport(new ArrayBuffer(32)),/Invalid lighting/);

  // Two palettes, with a fully uniform view and one that needs literal
  // pixels in every channel. Corrupt both the tag stream and its bound.
  const size=128*64,offset=raw.length-2*size*4;
  raw.fill(0,offset);
  for(let i=0;i<500;i++)raw.writeUInt32LE((~Math.imul(i+1,0x9e3779b1))>>>0,offset+size*4+i*4);
  const indexed=packLight(raw);
  const wire=Uint8Array.from(gunzipSync(indexed));
  const view=new DataView(wire.buffer);
  assert.equal(view.getUint32(0,true),0x4c475433);
  assert.deepEqual(decode(indexed),raw);
  assert.equal(view.getUint32(offset+1020,true),0);
  assert(view.getUint32(offset+size*4+1020,true)>0);
  wire[offset+1024]=255;
  assert.throws(()=>unpackTransport(wire.buffer.slice(0)),/Invalid lighting literal/);
  wire[offset+1024]=0;
  view.setUint32(offset+1020,1,true);
  assert.throws(()=>unpackTransport(wire.buffer.slice(0)),/Invalid lighting literal count/);
  view.setUint32(offset+1020,0xffffffff,true);
  assert.throws(()=>unpackTransport(wire.buffer.slice(0)),/Invalid lighting palette/);

  for(let i=0;i<size;i++)raw.writeUInt32LE(i,offset+size*4+i*4);
  const dense=packLight(raw);
  assert.equal(gunzipSync(dense).readUInt32LE(0),0x4c475432);
  assert.deepEqual(decode(dense),raw);

  const packed=await readFile('src/render/workshop-rt.bin');
  const restored=decode(packed);
  // An optional earlier bake verifies a lossless repack of the real room.
  if(process.argv[2]){
    const before=decode(await readFile(process.argv[2]));
    assert.equal(Buffer.compare(restored,before),0,'Lighting differs from reference');
  }
  console.log('Lighting OK', {packed:packed.length,restored:restored.length,compared:!!process.argv[2]});
} finally {
  await vite.close();
}
