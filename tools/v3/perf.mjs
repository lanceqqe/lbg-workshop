import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {json} from './lab.mjs';
const path=process.argv[2];
const data=async p=>JSON.parse(await readFile(path+'/'+p+'.json','utf8'));
const median=arr=>arr.toSorted((a,b)=>a-b)[1];
const results=await Promise.all([1,2,3].map(i=>data('bench-'+i+'/summary')));
const {chrome,viewport,dpr,duration,power,start}=results[0];
for(const r of results){
 assert.deepEqual([r.chrome,r.viewport,r.dpr,r.duration,r.power,r.start.canvas,r.start.backend,r.start.hdr,r.start.lighting,r.errors],
   [chrome,{width:1920,height:1080},1,5500,power,[1920,1080],start.backend,true,'baked',[]]);
}
const report={chrome,viewport,dpr,duration,power,backend:start.backend,readyMs:median(results.map(r=>r.start.readyMs)),bytes:median(results.map(r=>r.start.uniqueBodyBytes)),cases:{}};
for(const key of ['about','scroll','team','work','security']){
 const rows=results.map(r=>r.samples[key]);
 const breakdown=await Promise.all([1,2,3].map(i=>data('bench-'+i+'/'+key+'-timing')));
 const intervals=breakdown.flatMap(r=>r.frames.map(f=>f[0]));
 const over25=intervals.filter(t=>t>25).length;
 const n=intervals.length;
 assert.equal(n,rows.reduce((s,v)=>s+v.frames,0));
 report.cases[key]={...Object.fromEntries(['fps','low1','p95Ms','calls','triangles','callbackMeanMs','rendererCpuMs','mainThreadTaskMs','heapMB','backingMB'].map(k=>[k,median(rows.map(r=>r[k]))])),
   maxMs:+Math.max(...intervals).toFixed(2),over25,n,longPercent:+(100*over25/n).toFixed(2),runs:rows.map(r=>r.fps)};
}
console.table(report.cases);console.log(report.readyMs,report.backend,power);
await json(path+'/perf.json',report);
