// Run a production preview with no extra tabs or profilers.
// CASES=work,bench GPU_QUERY=1 node tools/measure-rendering.mjs /tmp/workshop-work
// CASES=about,scroll,security GPU_QUERY=1 node tools/measure-rendering.mjs /tmp/workshop-tour
// Frame tuple: rAF interval, callback wall ms, API submissions, submitted triangles,
// cumulative program links, multi-draw API calls, individual draws within them.
import { chromium } from 'playwright-core';
import { observeRendering } from './observe-rendering.mjs';
import { writeFile,mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const folder=process.argv[2]??'/tmp/lbg-benchmark';
const base=process.env.BASE_URL??'http://127.0.0.1:4173/';
const viewport={width:1920,height:1080};
const duration=Number(process.env.SAMPLE_MS??6500);
await mkdir(folder,{recursive:true});
const median=arr=>arr.slice().sort((a,b)=>a-b)[Math.floor(arr.length/2)];
const mean=arr=>arr.reduce((s,v)=>s+v,0)/arr.length;
const to2=x=>Math.round(x*100)/100;
const browsers=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
const result={chrome:browsers.version(),viewport,dpr:1,duration,
 power:process.platform==='darwin'?execFileSync('pmset',['-g','batt'],{encoding:'utf-8'}).split('\n')[0].trim():null,
 samples:{},errors:[]};
try {
 const page=await browsers.newPage({viewport,deviceScaleFactor:1});
 const cdp=await page.context().newCDPSession(page);
 const system=await browsers.newBrowserCDPSession();
 await cdp.send('Performance.enable');
 page.on('pageerror',e=>{result.errors.push(e.message); console.error(e)});
 page.on('console',m=>{if(['error','warning'].includes(m.type())) console.error(m.text().slice(0,600));if(m.type()==='error') result.errors.push(m.text())});
 await page.addInitScript(observeRendering,{allowQueries:process.env.GPU_QUERY==='1'});
 await page.goto(base+'?intro=0&shift=0#work');
 await page.waitForFunction(()=>window.record.ready&&document.querySelector('.work-sign[data-projected]'),null,{timeout:60000});
 await page.waitForTimeout(1900);
 result.start=await page.evaluate(()=>{
   const canvas=document.querySelector('#screen canvas'),g=canvas.getContext('webgl2');
   const names=g.getExtension('WEBGL_debug_renderer_info');
   const entries=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].map(e=>({name:new URL(e.name).pathname,transfer:e.transferSize,body:e.encodedBodySize,decoded:e.decodedBodySize,at:Math.round(e.startTime)}));
   return {readyMs:Math.round(record.ready),linked:record.linked,gpu:!!g.getExtension('EXT_disjoint_timer_query_webgl2'),backend:names&&g.getParameter(names.UNMASKED_RENDERER_WEBGL),canvas:[canvas.width,canvas.height],hdr:!canvas.classList.contains('direct-light'),lighting:document.documentElement.dataset.lighting,samplers:g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS),entries,bodyBytes:entries.reduce((s,x)=>s+x.body,0),
     uniqueBodyBytes:[...new Map(entries.map(e=>[e.name,e.body])).values()].reduce((s,n)=>s+n,0)};
 });
 console.log(result.start);
 assert.deepEqual(result.start.canvas,[1920,1080]);
 // Process CPU time is summed over renderer threads. It is independent of
 // rAF wall time and may be larger on machines with multiple active threads.
 const cpu=async()=>{
   const {processInfo}=await system.send('SystemInfo.getProcessInfo');
   const processes=new Map(processInfo.filter(p=>p.type==='renderer').map(p=>[p.id,p.cpuTime]));
   const metrics=await cdp.send('Performance.getMetrics');
   return {processes,...Object.fromEntries(metrics.metrics.map(({name,value})=>[name,value]))};
 };
 const shots=process.env.CASES?.split(',')??['work','bench','about','scroll','security'];
 for(const shot of shots){
   if(shot==='bench')await page.evaluate(()=>document.querySelector('.inspect-bench').click());
   if(shot!=='bench'&&shot!=='scroll')await page.evaluate(id=>{dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})); location.hash=id},shot);
   await page.waitForTimeout(shot==='work'?350:2000);
   const start=await cpu();
   const {frames,gpu}=await page.evaluate(([shot,duration])=>new Promise(resolve=>{
     record.frames=[];record.gpu=[];
     let first;
     const height=document.querySelector('#manifesto').offsetTop-document.querySelector('#about').offsetTop;
     function tick(t){
       if(!first){first=t;record.sampling=true}
       const k=Math.min(1,(t-first)/duration);
       if(shot==='scroll')scrollTo(0,height*(.5-.5*Math.cos(2*Math.PI*k)));
       if(k<1)requestAnimationFrame(tick);
       else{record.sampling=false;resolve({frames:record.frames,gpu:record.gpu})}
     }
     requestAnimationFrame(tick)
   }),[shot,duration]);
   const end=await cpu();
   const heap=await cdp.send('Runtime.getHeapUsage');
   const dt=frames.map(r=>r[0]).sort((a,b)=>b-a);
   assert(dt.length>0);
   const rendererSeconds=[...end.processes].reduce((sum,[id,value])=>
     sum+Math.max(0,value-(start.processes.get(id)??value)),0);
   const summary={
     frames:frames.length,fps:to2(1000/mean(dt)),
     low1:to2(1000/mean(dt.slice(0,Math.ceil(dt.length/100)))),
     meanMs:to2(mean(dt)),p95Ms:to2(dt[Math.floor(dt.length*.05)]),worstMs:to2(dt[0]),
     callbackMeanMs:to2(mean(frames.map(r=>r[1]))),
     rendererCpuMs:rendererSeconds?to2(1000*rendererSeconds/frames.length):null,
     mainThreadTaskMs:to2(1000*(end.TaskDuration-start.TaskDuration)/frames.length),
     gpuMedianMs:gpu.length?to2(median(gpu)):null,gpuQueries:gpu.length,
     calls:median(frames.map(r=>r[2])),triangles:median(frames.map(r=>r[3])),
     batches:median(frames.map(r=>r[5])),batchedMembers:median(frames.map(r=>r[6])),
     newLinks:frames.at(-1)[4]-result.start.linked,
     heapMB:to2(heap.usedSize/1e6),backingMB:to2(heap.backingStorageSize/1e6),
   };
   console.log(shot,summary);
   result.samples[shot]=summary;
   await writeFile(folder+'/'+shot+'-timing.json',JSON.stringify({frames,gpu}));
   await writeFile(folder+'/summary.json',JSON.stringify(result,null,2));
 }
 assert.deepEqual(result.errors,[]);
}finally{await browsers.close()}
