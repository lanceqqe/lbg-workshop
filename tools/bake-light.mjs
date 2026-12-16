// Run from the project root on macOS with the command line C++ tools.
// The Metal driver compiles the kernels in memory at bake time.
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {packLight} from './lighting/pack.mjs';
import {captureRoom} from './lighting/capture.mjs';
import {filterLight} from './lighting/filter.mjs';

const directory=await mkdtemp(join(tmpdir(),'workshop-light-'));
const file=name=>join(directory,name);
const run=(bin,...args)=>execFileSync(bin,args,{stdio:'inherit'});
const preview=process.argv.includes('--preview');
const out=resolve(process.env.LIGHT_OUTPUT??'src/render/workshop-rt.bin');
let server;
try {
  run('xcrun','clang++','-fobjc-arc','-framework','Foundation','-framework','Metal','-O3','-std=c++17',
    'tools/lighting/bake.mm','-o',file('bake'));
  if(!process.env.BASE_URL){
    const {createServer}=await import('vite');
    server=await createServer({server:{host:'127.0.0.1',port:5193,hmr:false},logLevel:'error'});
    await server.listen();
    process.env.BASE_URL=server.resolvedUrls.local[0];
  }
  await captureRoom(file('room.bin'));
  run(file('bake'),file('room.bin'),resolve('tools/lighting/transport.metal'),file('lighting.rt'),preview?'preview':'full');
  const clean=filterLight(await readFile(file('lighting.rt')));
  const packed=packLight(clean);
  await writeFile(out+'.tmp',packed);
  await rename(out+'.tmp',out);
  console.log('Saved',packed.byteLength,'bytes to',out);
} finally {
  await server?.close();
  await rm(directory,{force:true,recursive:true});
}
