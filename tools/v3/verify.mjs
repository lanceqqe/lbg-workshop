// Check paired camera matrices and the container metadata for the silent clips.
import {readFile,readdir} from 'node:fs/promises';
import {resolve,join,relative} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {json,route} from './lab.mjs';
const out=resolve(process.argv[2]??'art/review/workshop-v3');
const data=async path=>JSON.parse(await readFile(join(out,path+'.json'),'utf8'));
const summary={cameras:[],clips:[]};
for(const size of ['390x844','1440x900','1920x1080']){
 const dirs=['before/clean','after/fixed','after/clean','after/site','after/action'];
 const [v2,fixed,clean,site,action]=await Promise.all(dirs.map(d=>data(d+'-'+size+(d==='after/action'?'/action':'/capture'))));
 for(const m of [v2,fixed,clean,site,action]){
   assert.equal(m.time,2.92);assert.equal(m.exposures,17);assert.equal(m.seed??m.shift,0);
 }
 for(const key of [...route,'bench']){
   const a=v2.frames[key],b=fixed.frames[key];assert(a&&b);
   for(const field of ['cam','angle','projection'])assert.deepEqual(a[field],b[field],size+' '+key+' '+field);
   summary.cameras.push({size,key,identical:true,hashBefore:a.sha256,hashFixed:b.sha256});
   assert(clean.frames[key]&&site.frames[key]);if(key!=='bench')assert(action.frames[key]);
 }
}
async function media(folder){
 for(const f of await readdir(folder,{withFileTypes:true})){
   const full=join(folder,f.name);
   if(f.isDirectory()){await media(full);continue}
   if(!f.name.endsWith('.mp4')&&!f.name.endsWith('.webm'))continue;
   const {streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
       'stream=codec_type,codec_name,nb_frames,r_frame_rate,duration,width,height','-of','json',full]));
   assert.equal(streams.length,1,full);assert.equal(streams[0].codec_type,'video');
   if(full.includes('/episode/')){assert.equal(+streams[0].nb_frames,414);assert.equal(streams[0].r_frame_rate,'30/1')}
   if(full.includes('/intro-'))assert.equal(+streams[0].nb_frames,101);
   summary.clips.push({name:relative(out,full),...streams[0]});
 }
}
await media(join(out,'after'));
const trace=await data('after/episode/trace'),repeat=await data('after/episode-check/trace');
assert.deepEqual(trace,repeat);
summary.identicalPressStates=trace.length;
await json(join(out,'checks','proof.json'),summary);
console.log(summary.cameras.length,'pairs',summary.clips.length,'silent clips',trace.length,'synchronised frames');
