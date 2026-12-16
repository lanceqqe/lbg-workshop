// Compute contact points on the 3D controls, then repeat with unmodified
// release bundles. No direct calls to the job or input controllers.
import {launch,traceSession,output,live,dev,preview,guest,json,errorsOn} from './lab.mjs';
import assert from 'node:assert/strict';
const browser=await launch(),out=await output(),anchors={},runs=[];
const touch={hasTouch:true,isMobile:true,deviceScaleFactor:1};
const save=()=>json(out+'/craft.json',{browser:browser.version(),anchors,runs});
try{
 const page=await browser.newPage({...touch,viewport:{width:390,height:844}});
 await traceSession(page);
 await live(page,dev,'ru','contact');
 await page.locator('.make-part').tap();await page.waitForTimeout(1250);
 for(const [width,height] of [[390,844],[844,390],[320,568],[568,320]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(430);
   anchors[width]=await page.evaluate(async()=>{
     const {scene,camera}=lab;
     const {latheControls}=await import('/src/workshop/lathe-controls.ts');
     const rig=scene.getObjectByName('Finial lathe');
     const {pick}=latheControls(rig);
     const points={};
     for(const [step,targets] of Object.entries(pick)){
       const p=targets[0].getWorldPosition(camera.position.clone());
       if(step==='fit')rig.localToWorld(p.set(0,.456,0));
       p.project(camera);
       points[step]=[Math.round((1+p.x)*innerWidth/2),Math.round((1-p.y)*innerHeight/2)];
     }
     return points;
   });
 }
 await page.close();await save();
 for(const [id,base,width,height] of [['main',preview,390,844],['guest',guest,320,568]]){
   let size=width;
   const page=await browser.newPage({...touch,viewport:{width,height}});
   const cdp=await page.context().newCDPSession(page),errors=errorsOn(page);
   const run={id,states:[],errors};runs.push(run);
   const wait=ms=>page.waitForTimeout(ms);
   const until=s=>page.waitForFunction(step=>document.querySelector('.craft-controls').dataset.step===step,s,{timeout:14000});
   const send=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p[0],y:p[1],id:2}]:[]});
   const state=label=>page.evaluate(label=>{
     const c=document.querySelector('#screen canvas'),m=document.querySelector('.craft-controls');
     const b=m.getBoundingClientRect(),exit=document.querySelector('.leave-craft').getBoundingClientRect();
     return {label,step:m.dataset.step,description:m.innerText,width:innerWidth,height:innerHeight,
       value:m.querySelector('progress').value,active:document.documentElement.dataset.craft,
       gripping:document.documentElement.dataset.grip,damaged:c.dataset.jams,line:c.dataset.line,
       clipped:b.left<0||b.right>innerWidth+.1||b.top<0||b.bottom>innerHeight+.1||m.scrollHeight>m.clientHeight+1,
       exit:[exit.width,exit.height]};
   },label);
   const snap=async label=>{
     const r=await state(label);
     console.log(id,label,r.step,r.value,r.clipped);
     run.states.push(r);await save();
     await page.screenshot({path:out+'/'+id+'-'+label+'.jpg',quality:95});
     assert.equal(r.damaged,'0');assert.equal(r.line,'running');
     assert(!r.clipped,'Clipped job prompt '+JSON.stringify(r));
   };
   const point=step=>anchors[size][step];
   const tap=async step=>{await until(step);await wait(260);await snap(step);await page.touchscreen.tap(...point(step))};
   await live(page,base,id==='main'?'ru':'en','contact');await wait(470);
   await page.locator('.make-part').tap();await wait(1040);
   await tap('blank');await tap('clamp');await until('cut');await wait(220);await snap('cut');
   await send('touchStart',point('cut'));await wait(610);
   await page.setViewportSize({width:height,height:width});size=height;
   await wait(260);await send('touchEnd');await wait(370);await snap('rotation');
   const first=await state('first');await wait(360);const last=await state('last');
   assert(last.value>.215&&last.value===first.value&&!last.gripping,'Stuck after rotation');
   await send('touchStart',point('cut'));await until('fit');await send('touchEnd');
   await wait(720);await tap('fit');
   await until('ready');await page.setViewportSize({width,height});size=width;await wait(500);
   await tap('ready');await until('send');await wait(2700);await snap('travel');
   await until('done');await snap('done');
   await page.locator('.leave-craft').tap();await wait(1050);
   assert(await page.locator('.explore').isVisible());
   assert(await page.locator('.make-part').isVisible());
   assert.equal(await page.locator('html').getAttribute('data-craft'),null);
   assert.deepEqual(errors,[]);run.complete=true;await save();await page.close();
 }
}finally{await save();await browser.close()}
