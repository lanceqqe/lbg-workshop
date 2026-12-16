// CPU sample weights are relative and are taken outside the release runs.
import {live,launch,dev,errorsOn,output,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 const errors=errorsOn(page);
 const cdp=await page.context().newCDPSession(page);
 await live(page,dev);
 await page.waitForTimeout(1500);
 await cdp.send('Profiler.enable');
 await cdp.send('Profiler.setSamplingInterval',{interval:250});
 await cdp.send('Profiler.start');
 await page.evaluate(()=>new Promise(done=>{
   let start;const h=document.querySelector('#manifesto').offsetTop-document.querySelector('#about').offsetTop;
   function step(t){
     start??=t;
     const k=Math.min(1,(t-start)/5600);
     scrollTo(0,h*(.5-.5*Math.cos(k*Math.PI*2)));
     if(k<1)requestAnimationFrame(step);else done();
   }
   requestAnimationFrame(step);
 }));
 const {profile}=await cdp.send('Profiler.stop');
 const all=new Map(),methods=new Map();
 for(const {callFrame:f,hitCount} of profile.nodes){
   if(!hitCount)continue;
   const module=f.url.split('?')[0].split('/').pop();
   all.set(module,(all.get(module)||0)+hitCount);
   const key=module+' '+f.functionName+' @'+(f.lineNumber+1);
   methods.set(key,(methods.get(key)||0)+hitCount);
 }
 const rank=m=>[...m].sort((a,b)=>b[1]-a[1]).map(([label,n])=>[label,Math.round(10000*n/profile.samples.length)/100]);
 await json(out+'/cpu.json',{modules:rank(all),methods:rank(methods)});
 await json(out+'/scroll.cpuprofile',profile);
 console.log(rank(methods).slice(0,24));assert.deepEqual(errors,[]);
}finally{await browser.close()}
