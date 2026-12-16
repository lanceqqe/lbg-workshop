// Compare the clearance at both ends of the dial bank. Changes stay on
// this isolated Vite page. The floor and station coordinates remain fixed.
import {output,launch,traceSession,dev,live,json,errorsOn} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch(),rows=[];
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 const errors=errorsOn(page);await traceSession(page,{fixed:true});
 await page.route('**/src/workshop/views.ts*',async r=>{
   const response=await r.fetch(),text=await response.text();
   assert(text.includes('const portraitTrim = '));
   await r.fulfill({response,body:text.replace('const portraitTrim = ','const portraitTrim = window.phoneFraming = ')});
 });
 await live(page,dev,'ru','security');await page.waitForTimeout(380);
 for(const [width,height] of [[390,844],[320,690],[320,568]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(200);
   for(const [name,aim,pull] of [['a',-.54,-.21],['b',-.368,-.21],['c',-.327,-.128],['d',-.358,-.05]]){
     const row=await page.evaluate(({aim,pull})=>{
       const {scene,camera,output,pose,placards,options}=lab;
       const trim=phoneFraming[6];trim[3]=aim;trim[2]=pull;
       placards.layout(camera,innerWidth,innerHeight);
       pose(6,1,2.92);scene.userData.shadowChange=true;
       for(let i=0;i<17;i++)output.draw(scene,camera,0);
       options.onPlacards(placards.project(camera,innerWidth,innerHeight));
       const landmarks={};
       scene.getObjectByName('station-7').traverse(n=>{
         if(/Instrument · |Test pump · flywheel/.test(n.name)){
           const p=n.getWorldPosition(camera.position.clone()).project(camera);
           landmarks[n.name]=[(1+p.x)*innerWidth/2,(1-p.y)*innerHeight/2];
         }
       });
       return {aim,pull,landmarks};
     },{aim,pull});
     rows.push({name,width,height,...row});
     await page.screenshot({path:out+'/'+width+'x'+height+'-'+name+'.jpg',quality:98});
     console.log(name,width,height,row.landmarks);
   }
   await json(out+'/compare.json',rows);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
