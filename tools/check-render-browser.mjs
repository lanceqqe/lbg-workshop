import {chromium,firefox,webkit} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browserName=process.env.BROWSER??'firefox';const out=process.argv[2]??'/tmp/workshop-compat';
await mkdir(out,{recursive:true});
const settings={headless:!process.env.HEADED};
if(browserName==='chromium')settings.channel='chromium';
const b=await ({chromium,firefox,webkit})[browserName].launch(settings);
const result={name:browserName,version:b.version(),headless:settings.headless,errors:[],logs:[]};
console.log(browserName,b.version());
const path=out+'/'+browserName;
try{
 const page=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
 page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text().slice(0,830));if(m.type()==='warning')result.logs.push(m.text().slice(0,840));if(result.logs.length+result.errors.length<15&&['warning','error'].includes(m.type()))console.log(m.text().slice(0,320))});
 page.on('pageerror',e=>{console.log('error:',e.message);result.errors.push(e.message)});
 page.on('crash',()=>console.log('CRASH'));
 await page.goto((process.env.BASE_URL??'http://127.0.0.1:4173/')+'?intro=0&shift=0#work');
 await page.waitForFunction(()=>document.documentElement.dataset.profile==='full'&&!!document.querySelector('.work-sign[data-projected]'),null,{timeout:60000});
 await page.waitForTimeout(750);
 const info=()=>page.evaluate(()=>{
   const c=document.querySelector('#screen canvas'),g=c?.getContext('webgl2');

   return {canvas:c&&[c.width,c.height],hdr:c&&!c.classList.contains('direct-light'),profile:document.documentElement.dataset.profile,light:document.documentElement.dataset.lighting,nav:document.querySelector('#screen').dataset.progress,renderer:g?.getParameter(g.RENDERER),multi:!!g?.getExtension('WEBGL_multi_draw'),glError:g?.getError(),lost:g?.isContextLost(),sign:!!document.querySelector('.work-sign[data-projected]')};
 });
 result.initial=await info();console.log('initial',result.initial);
 await page.screenshot({path:path+'-work.jpg',quality:94});
 if(result.initial.profile!=='full')throw Error('No live scene');
 await page.locator('.inspect-bench').click();await page.waitForTimeout(2100);
 result.inspect=await page.locator('.return-bench').isVisible();
 await page.screenshot({path:path+'-bench.jpg',quality:94});
 await page.keyboard.press('Escape');await page.evaluate(()=>{location.hash='security'});
 await page.waitForSelector('#security [data-placard=active]');
 await page.setViewportSize({width:1120,height:780});
 await page.waitForTimeout(1450);
 result.resize=await info();console.log('resized',result.resize);
 await page.screenshot({path:path+'-security.jpg',quality:94});
 result.cadence=await page.evaluate(()=>new Promise(resolve=>{
  let t0,last;const dt=[];function next(t){t0??=t;if(last)dt.push(t-last);last=t;if(t-t0<4100)requestAnimationFrame(next);else resolve(dt)}requestAnimationFrame(next);
 }));
 console.log('fps',result.cadence.length*1000/result.cadence.reduce((a,b)=>a+b));
 const before=await page.locator('#screen canvas').elementHandle();
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 result.reduced=await info();
 assert(await before.evaluate(el=>el===document.querySelector('#screen canvas')));
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.waitForSelector('html[data-profile=full] #screen canvas',{timeout:55000});
 result.restored=await info();console.log('restored',result.restored);
}finally{
 await writeFile(path+'.json',JSON.stringify(result,null,2));
 await b.close();
}

assert.deepEqual(result.errors,[]);
for(const view of [result.initial,result.resize,result.reduced,result.restored]){
  assert.equal(view.profile,'full');
  assert.equal(view.light,'baked');
  assert.equal(view.glError,0);
  assert(!view.lost);
}
assert.deepEqual(result.initial.canvas,[1440,900]);
assert.deepEqual(result.resize.canvas,[1120,780]);
assert(result.inspect);
assert.deepEqual(result.reduced.canvas,result.resize.canvas);
