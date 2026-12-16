// Screen-space checks, independent of the code constructing the lens.
// Use the live page, final DOM boxes, projected corners, and a physical shaft.
// Include both directions. Only the session observer is injected into Vite.
import {dev,launch,output,errorsOn,live,station,traceSession,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch(),rows=[],reverse=[],violations=[];
try{
 const page=await browser.newPage({viewport:{width:475,height:820},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 const errors=errorsOn(page);
 await traceSession(page,{fixed:true});
 await live(page,dev,'ru','work');
 const shot=file=>page.screenshot({path:out+'/'+file+'.jpg',quality:96});
 async function settle(width,height){
   await page.setViewportSize({width,height});
   await page.waitForFunction(([w,h])=>lab.canvas.width===w&&lab.canvas.height===h&&Math.abs(+document.querySelector('#screen').dataset.progress-5)<.0001,[width,height],{timeout:10000});
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1)))));
 }
 const read=()=>page.evaluate(()=>{
   const {scene,camera}=lab;
   function capture(el){
     if(!el)return null;
     const r=el.getBoundingClientRect();
     const tx=new DOMMatrix(getComputedStyle(el).transform);
     const corners=[[0,0],[el.offsetWidth,0],[el.offsetWidth,el.offsetHeight],[0,el.offsetHeight]].map(([x,y])=>{
       const p=tx.transformPoint({x,y});return [p.x/p.w,p.y/p.w];
     });
     const tilt=Math.atan2(corners[1][1]-corners[0][1],corners[1][0]-corners[0][0])*180/Math.PI;
     return {center:[r.x+r.width/2,r.y+r.height/2],size:[r.width,r.height],tilt,
       clip:Math.max(0,-r.left,-r.top,r.right-innerWidth,r.bottom-innerHeight),corners};
   }
   const machine=scene.getObjectByName('Prototype · sidereal movement');
   const p=machine.getObjectByName('Gear · 28').getWorldPosition(camera.position.clone()).project(camera);
   const point=[(1+p.x)*innerWidth/2,(1-p.y)*innerHeight/2];
   return {width:innerWidth,height:innerHeight,progress:+document.querySelector('#screen').dataset.progress,
     copy:capture(document.querySelector('#work .scene-copy[data-placard]')),
     sign:capture(document.querySelector('.work-sign[data-projected]')),point,fov:camera.fov};
 });
 const distance=([x,y],[a,b])=>Math.hypot(x-a,y-b);
 const peaks={machine:0,sign:0,copy:0,size:0,tilt:0,clip:0};
 async function sweep(open){
   for(const [boundary,h] of [[475,820],[650,820],[890,1100],[475,1100],[650,1100],[890,820],[650,390],[890,390]]){
     let last;
     const samples=new Map();
     for(const shift of [-2,-1,0,1,2,1,0,-1,-2]){
       const w=boundary+shift;
       await settle(w,h);
       const r=await read();
       if(!open&&(!r.copy||!r.sign))throw Error('Missing stop projection '+w+'×'+h);
       r.open=open;r.boundary=boundary;
       if(last){
         const delta={machine:distance(last.point,r.point)};
         for(const key of ['copy','sign'])if(last[key]&&r[key]){
           const a=last[key],b=r[key];
           delta[key]=distance(a.center,b.center);
           peaks.size=Math.max(peaks.size,distance(a.size,b.size));
           peaks.tilt=Math.max(peaks.tilt,Math.abs(a.tilt-b.tilt));
           peaks.clip=Math.max(peaks.clip,b.clip);
         }
         for(const [key,d] of Object.entries(delta)){
           peaks[key]=Math.max(peaks[key],d);
           if(d>3)violations.push({key,d,w,h,open});
         }
         r.delta=delta;
       }
       if(!samples.has(w)){
         if((shift===0||shift===1)&&[820,1100].includes(h))await shot((open?'detail-':'work-')+w+'x'+h);
         samples.set(w,r);
       }else if(distance(samples.get(w).point,r.point)>.02)violations.push({direction:w,h,open});
       last=r;rows.push(r);
     }
     console.log(boundary,h,open,peaks);
     await json(out+'/steps.json',{peaks,violations,rows,errors});
   }
 }
 await sweep(false);
 await page.locator('.inspect-bench').tap();await page.waitForTimeout(1660);
 await sweep(true);
 await page.locator('.return-bench').tap();await page.waitForTimeout(1640);
 for(const [w,h] of [[390,844],[1440,900]]){
   await settle(w,h);
   for(let i=0;i<2;i++){
     for(const pos of [6,5.55,5.16,5,4.84,4.45,4]){
       await page.evaluate(pos=>{
         const sections=document.querySelectorAll('section.scene'),a=Math.floor(pos),b=sections[a];
         scrollTo(0,b.offsetTop+(pos-a)*(sections[a+1].offsetTop-b.offsetTop-Math.min(192,innerHeight*.24)));
       },pos);
       await page.waitForFunction(n=>Math.abs(+document.querySelector('#screen').dataset.progress-n)<.001,pos,{timeout:10000});
       await page.waitForTimeout(225);
       const r=await read();
       reverse.push({...r,pass:i,pos});
       if(pos===5)assert(r.sign&&r.copy);
       await shot('reverse-'+w+'-'+(i+1)+'-'+pos);
     }
     await station(page,'work');
   }
 }
 await json(out+'/reverse.json',reverse);
 console.log('max',peaks,'violations',violations);
 assert.deepEqual(violations,[]);assert.equal(peaks.clip,0);assert.deepEqual(errors,[]);
}finally{await browser.close()}
