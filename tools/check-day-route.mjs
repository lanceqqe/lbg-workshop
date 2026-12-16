// Browser-only acceptance probes for both local builds. Exercise the
// visible navigation and the wall interlock, never call a scene controller.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const app=process.env.BASE_URL??'http://127.0.0.1:4173/';
const guest=process.env.VISITOR_URL??'http://127.0.0.1:4185/';
const out=process.argv[2]??'/tmp/workshop-day-route';
const keys=['about','manifesto','capabilities','stack','process','work','security','team','metrics','contact'];
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
const report={chrome:browser.version(),errors:[],walk:{},static:{},unavailable:[]};
async function tab(options={}){
 const p=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,...options});
 p.on('pageerror',e=>report.errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_FAILED'))report.errors.push(m.text().slice(0,174))});
 return p;
}
const snap=(p,name)=>p.screenshot({path:out+'/'+name+'.jpg',quality:97});
async function staticSections(name,options,url){
 const p=await tab(options);
 // Static fallback is for missing WebGL or JS. Reduced motion retains 3D.
 if(options.javaScriptEnabled!==false)await p.addInitScript(()=>{
   const get=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(kind,...args){
     return kind==='webgl2'?null:get.call(this,kind,...args);
   };
 });
 await p.goto(url+'?intro=0&shift=0#about');
 await p.waitForLoadState('domcontentloaded');
 await p.waitForSelector('html[data-profile=static] main');
 if(options.javaScriptEnabled!==false)await p.locator('.language button[lang=ru]').waitFor();
 await p.evaluate(()=>document.fonts.ready);
 for(const lang of options.javaScriptEnabled===false?['ru']:['ru','en']){
   if(options.javaScriptEnabled!==false)await p.locator('.language button[lang='+lang+']').click();
   const rows=[];
   for(const id of keys){
     const row=await p.evaluate(async id=>{
       const el=document.getElementById(id),img=el.querySelector('picture img');
       const heading=document.getElementById(id+'-title');
       el.scrollIntoView({block:'start',behavior:'instant'});await img.decode();
       const r=heading.getBoundingClientRect();
       return {id,lang:document.documentElement.lang,width:img.naturalWidth,height:img.naturalHeight,
         title:heading.innerText,overflow:Math.max(0,-r.left,r.right-innerWidth,document.documentElement.scrollWidth-innerWidth),
         selectable:getComputedStyle(heading).userSelect!=='none',profile:document.documentElement.dataset.profile,
         canvas:document.querySelectorAll('#screen canvas').length};
     },id);
     rows.push(row);
     if(id==='about'||id==='work'||id==='team'||id==='contact')await snap(p,name+'-'+lang+'-'+id);
   }
   report.static[name+'-'+lang]=rows;
   console.log(name,lang,rows.length,rows.find(r=>r.overflow>1)??'fits');
   assert(rows.every(r=>r.profile==='static'&&!r.canvas&&r.lang===lang&&r.title.length&&r.width>900&&r.overflow<1&&r.selectable));
 }
 await p.close();
}
async function interlock(name,url){
 const p=await tab();
 try{
   const trace=[];
   report.walk[name]=trace;
   const mark=async tag=>{
     const row=await p.evaluate(()=>({walk:document.documentElement.dataset.walk,stage:document.documentElement.dataset.profile,
       ...document.querySelector('#screen canvas')?.dataset}));
     trace.push({tag,...row});await snap(p,name+'-'+tag);
     console.log(name,tag,row.line,row.shield,row.walk,row.cascade);
     return row;
   };
   await p.goto(url+'?intro=0&lang=ru&shift=0#contact');
   await p.waitForSelector('html[data-profile=full][data-lighting=baked] .explore:not([hidden])',{timeout:60000});
   assert.equal(await p.locator('.audio-switch').getAttribute('aria-pressed'),'false');
   if(name==='guest')assert.equal(await p.locator('.test-explosion').isVisible(),false);
   await mark('contact');await p.locator('.explore').click();await p.waitForTimeout(623);
   await p.keyboard.down('KeyA');await p.waitForTimeout(209);await p.keyboard.up('KeyA');
   assert.equal((await mark('entered')).walk,'true');
   await p.locator('.visit-panel').click();await p.waitForTimeout(926);
   const shield=s=>p.waitForSelector('#screen canvas[data-shield='+s+']',{timeout:3500});
   await shield('closed');await mark('closed');
   await p.mouse.click(720,450);await p.waitForTimeout(160);
   let sample=await mark('guarded');
   assert.equal(sample.shield,'closed');assert.equal(sample.line,'running');
   await p.mouse.move(720,450);await p.mouse.down();
   await p.mouse.move(720,86,{steps:14});await shield('sliding');await p.mouse.up();
   await shield('open');await mark('open');
   await p.mouse.click(720,450);
   await p.waitForSelector('html[data-cascade=true]',{timeout:5000});
   sample=await mark('pressed');
   assert.equal(sample.shield,'pressed');
   await p.keyboard.press('Escape');await p.waitForSelector('#screen canvas[data-line=running]',{timeout:6000});
   await shield('closed');sample=await mark('cancelled');
   assert(!sample.cascade&&sample.walk==='true'&&sample.jams==='0');
   await p.locator('.leave-walk').click();await p.waitForTimeout(810);
   assert(!(await mark('exited')).walk);
   if(name==='guest'){
     await p.locator('.language [lang=en]').click();
     assert.equal((await p.locator('#about .eyebrow').textContent()).trim(),'Day shift');
   }
 }catch(e){await snap(p,name+'-failed');throw e}finally{await p.close()}
}
async function unavailable(){
 const p=await tab({viewport:{width:1920,height:1080}});
 await p.route('**/*workshop-rt*.bin*',route=>{report.unavailable.push(route.request().url());return route.abort('failed')});
 await p.goto(app+'?intro=0&lang=en&shift=0#about');
 await p.waitForSelector('html[data-profile=full][data-lighting=direct] #about [data-placard=active]',{timeout:60000});
 assert(report.unavailable.length>=2);
 for(const name of ['about','team','work','security','contact']){
   await p.evaluate(name=>{location.hash=name},name);
   await p.waitForFunction(i=>+document.querySelector('#screen').dataset.progress===i,keys.indexOf(name));
   await p.waitForTimeout(340);await snap(p,'unavailable-'+name);
   assert.equal(await p.locator('html').getAttribute('data-lighting'),'direct');
 }
 console.log('Blocked binary, fallbacks',report.unavailable.length);
 await p.close();
}
try{
 const tests=process.env.ROUTE_CASES?.split(',')??['main','guest','without','static','mobile','nojs'];
 for(const step of tests){
   if(step==='main')await interlock('main',app);
   if(step==='guest')await interlock('guest',guest);
   if(step==='without')await unavailable();
   if(step==='static')await staticSections('static',{reducedMotion:'reduce'},app);
   if(step==='mobile')await staticSections('mobile',{reducedMotion:'reduce',viewport:{width:390,height:844},hasTouch:true},app);
   if(step==='nojs')await staticSections('nojs',{javaScriptEnabled:false},app);
 }
 assert.deepEqual(report.errors,[]);
}finally{
 await writeFile(out+'/route.json',JSON.stringify(report,null,2));
 await browser.close();
}
