// Fixed live-page exposures. The comparison uses the standard camera, instruments,
// actual neon, scroll and DOM. No screenshot is used to time the renderer.
import {route,dev,launch,output,errorsOn,live,station,traceSession,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output();
const width=+process.env.WIDTH||390,height=+process.env.HEIGHT||844;
const browser=await launch();
try{
 const page=await browser.newPage({viewport:{width,height},hasTouch:width<=900,isMobile:width<=900,deviceScaleFactor:1});
 const errors=errorsOn(page);
 await traceSession(page,{fixed:true});
 await live(page,dev,process.env.LANGUAGE??'ru');
 const results={width,height,seed:0,chrome:browser.version(),time:2.92,exposures:17,frames:{},errors};
 for(const shot of process.env.SHOTS?.split(',')??route){
   const name=shot==='bench'?'work':shot;
   await station(page,name);
   if(shot==='bench'){
     await page.locator('.inspect-bench').click();
     await page.waitForFunction(()=>lab.detail===1);
   }
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(1)))));
   const record=await page.evaluate(({name,exposures})=>{
     const {scene,camera,output,canvas,time,detail}=lab;
     lab.locked=true;
     scene.userData.shadowChange=true;
     for(let frame=0;frame<exposures;frame++)output.draw(scene,camera,detail);
     const rect=el=>{const {x,y,width,height}=el.getBoundingClientRect();return [x,y,width,height]};
     const screen=el=>{const v=el.getWorldPosition(camera.position.clone()).project(camera);return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2,v.z]};
     const idx=Number(document.getElementById('screen').dataset.progress);
     const landmarks={};
     scene.getObjectByName('station-'+(idx+1)).traverse(n=>{
       if(n.name&&/sliding jaw|rotating weights|web out|lever|pilot|Gear · 28|paper|flywheel|Metering float|mandrel|Flywheel|ram|cutting edge|heated billet|nib|trip|flag|slider|crank|sidereal/.test(n.name)){
         (landmarks[n.name]??=[]).push(screen(n));
       }
     });
     return {time,detail,canvas:[canvas.width,canvas.height],cam:camera.position.toArray(),angle:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray(),
       plate:rect(document.querySelector('#'+name+' .scene-copy')),sign:name==='work'?rect(document.querySelector('.work-sign')):undefined,landmarks};
   },{name,exposures:17});
   assert.equal(record.time,2.92);
   results.frames[shot]=record;
   await page.screenshot({path:out+'/'+shot+'.jpg',quality:98});
   await json(out+'/capture.json',results);
   await page.evaluate(()=>{lab.locked=false});
   if(shot==='bench'){
     await page.locator('.return-bench').click();
     await page.waitForFunction(()=>lab.detail===0);
   }
   console.log(shot,record.plate.map(Math.round),record.sign?.map(Math.round)??'');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
