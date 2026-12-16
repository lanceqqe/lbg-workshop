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
  assert.throws(()=>unpackTransport(new ArrayBuffer(32)),/Invalid lighting/);

  const packed=await readFile('src/render/workshop-rt.bin');
  const restored=decode(packed);
  // An optional earlier LGT1 bake verifies a lossless repack of the real room.
  if(process.argv[2]){
    const before=gunzipSync(await readFile(process.argv[2]));
    assert.equal(Buffer.compare(restored,before),0,'Lighting differs from reference');
  }
  console.log('Lighting OK', {packed:packed.length,restored:restored.length,compared:!!process.argv[2]});
} finally {
  await vite.close();
}
