// Rebuild the two 3D flows on macOS. Only the compressed results ship.
// Use --oil or --cloud to iterate on a single volume.
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compressVolume} from '../compress-volume.mjs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const folder=await mkdtemp(join(tmpdir(),'workshop-flow-'));
const file=name=>fileURLToPath(new URL(name,import.meta.url));

// One occupancy bit per voxel, then independent delta streams. Preserve
// thin wisps without spending colour values on empty space.
async function pack(name,magic,data,channels){
  const voxels=data.length/channels;
  const mask=Buffer.alloc(voxels/8),header=Buffer.alloc(8);
  const planes=Array.from({length:channels},()=>Buffer.alloc(voxels));
  const last=Array(channels).fill(0);
  let used=0;
  for(let i=0;i<voxels;i++){
    if(!data[i*channels]&&(channels===4||!data[i*channels+1]))continue;
    mask[i>>3]|=1<<(i&7);
    for(let j=0;j<channels;j++){
      const value=data[i*channels+j];
      planes[j][used]=value-last[j];
      last[j]=value;
    }
    used++;
  }
  header.write(magic);
  header.writeUInt32LE(used,4);
  const packed=compressVolume(Buffer.concat([header,mask,...planes.map(p=>p.subarray(0,used))]));
  await writeFile(file('../../src/render/'+name+'.bin'),packed);
  console.log(name,used,'nonempty voxels,',packed.length,'bytes');
}

try{
  const bake=join(folder,'compute'),raw=join(folder,'volume');
  execFileSync('clang++',['-fobjc-arc','-O3','-std=c++17','-framework','Foundation','-framework','Metal',file('bake.mm'),'-o',bake],{stdio:'inherit'});
  if(!process.argv.includes('--oil')){
    execFileSync(bake,[file('flow.metal'),raw,'168'],{stdio:'inherit'});
    const data=await readFile(raw);
    assert.equal(data.length,56**3*48*4);
    await pack('combustion','GAS1',data,4);
  }
  if(!process.argv.includes('--cloud')){
    execFileSync(bake,[file('flow.metal'),raw,'126',file('oil.metal')],{stdio:'inherit'});
    const data=await readFile(raw),frame=42*84*42*2;
    assert.equal(data.length,frame*84);
    // Overlap the last third of a second with the start. Crossfade
    // tracer energy, never the already-shaded colour of the fire.
    for(let i=0;i<12;i++){
      const t=i/12,w=t*t*(3-2*t);
      for(let k=i*frame;k<(i+1)*frame;k++)
        data[k]=Math.round(Math.sqrt(w*data[k]**2+(1-w)*data[72*frame+k]**2));
    }
    await pack('oil-flow','OIL1',data.subarray(0,72*frame),2);
  }
}finally{await rm(folder,{recursive:true,force:true})}
