// Inspect actual eye displacement, including a press on the phone pad.
// Check the same standing position across a continuous range of lenses.
import {launch,output,traceSession,live,dev,json,errorsOn} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch(),rows=[];
try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const cdp=await page.context().newCDPSession(page);
 const errors=errorsOn(page);
 await traceSession(page);
 await live(page,dev,'ru','contact');
 const survey=await page.evaluate(async()=>{
   const {walkingFloor,pipeClearance}=await import('/tools/model-qa.ts');
   const views=await import('/src/workshop/views.ts');
   const clear=pipeClearance(lab.scene),result=[];
   const eye=lab.camera.position.clone(),aim=eye.clone();
   for(let u=0;u<=220;u++){
     const aspect=(36+u)/100;
     views.frameStation(eye,aim,aspect,9);
     const y=walkingFloor(eye.x,eye.z+4);
     const start=views.walkEntrance?.(eye.clone());
     const foot=start?walkingFloor(start.x,start.z+4):y,p=start??eye;
     result.push({aspect,eye:eye.toArray(),y,position:p.toArray(),floor:foot,valid:Number.isFinite(foot)&&
       Math.abs(p.y-1.621-foot)<.24&&clear(p.x,foot,p.z)});
   }
   window.walkProbe=()=>{
     const {camera}=lab,p=camera.position,y=walkingFloor(p.x,p.z+4);
     return {at:p.toArray(),floor:y,clear:!!clear(p.x,y,p.z),visit:lab.canvas.dataset.visit,
       hand:document.documentElement.dataset.stationHand,turn:lab.canvas.dataset.drag,active:lab.walk.active()};
   };
   return result;
 });
 const read=()=>page.evaluate(()=>walkProbe());
 const distance=(a,b)=>Math.hypot(a.at[0]-b.at[0],a.at[2]-b.at[2]);
 const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y,id:2}]});
 for(const [width,height] of [[390,844],[320,568],[475,820],[650,820],[890,1100],[844,390],[1440,900]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(300);
   const photo=await read();
   await page.locator('.explore').tap();await page.waitForTimeout(830);
   const start=await read(),b=await page.locator('.walk-pad button').first().boundingBox();
   await page.screenshot({path:out+'/'+width+'-start.jpg',quality:95});
   await send('touchStart',b.x+b.width/2,b.y+b.height/2);await page.waitForTimeout(490);await send('touchCancel');
   await page.waitForTimeout(520);
   const moved=await read();
   await page.screenshot({path:out+'/'+width+'-walk.jpg',quality:95});await page.waitForTimeout(300);
   const stop=await read();
   await page.locator('.leave-walk').tap();await page.waitForTimeout(830);
   const back=await read();
   rows.push({width,height,photo,start,moved,stop,back,travel:distance(start,moved),drift:distance(moved,stop)});
   console.log(width,'start',start.at,'floor',start.floor,'move',distance(start,moved),'drift',distance(moved,stop));
   await json(out+'/entry.json',{survey,rows,errors});
 }
 console.log('invalid samples',survey.filter(s=>!s.valid).length);
 assert(rows.every(r=>r.start.active&&r.start.floor!==null&&r.start.clear&&r.travel>.16&&r.drift<.012&&!r.back.active&&distance(r.back,r.photo)<.015));
 assert(survey.every(s=>s.valid));assert.deepEqual(errors,[]);
}finally{await browser.close()}
