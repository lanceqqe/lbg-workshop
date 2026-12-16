// Place the eye at a surveyed start only. All 24 forward steps then go
// through the normal key listener, steering, floor and pipe clearance.
import {output,launch,traceSession,dev,live,json,errorsOn} from './lab.mjs';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
try{
 const survey=JSON.parse(await readFile(out+'/centre/walk-clearance.json','utf8'));
 const paths=survey.pipes.flatMap(r=>r.over.map(s=>({station:r.name,height:s.top,start:s.cross[0],end:s.cross.at(-1)})));
 const page=await browser.newPage({viewport:{width:960,height:600}});
 const errors=errorsOn(page);await traceSession(page);
 await page.route('**/src/workshop/walk.ts*',async r=>{
   const response=await r.fetch(),source=await response.text();
   const key='function update(dt, atEnd) {';
   assert(source.includes(key));
   await r.fulfill({response,body:source.replace(key,`
     window.stepStart=(a,b)=>{
       reset();stepReset();
       position.set(a[0],a[1]+1.621,a[2]);eye=position.y;
       yaw=Math.atan2(a[0]-b[0],a[2]-b[2]);pitch=-1.29;
     };
     function stepReset(){stride=0;footfall=0}
     window.stepEye=()=>position.toArray();
   `+key)});
 });
 await live(page,dev,'ru','contact');await page.locator('.explore').click();await page.waitForTimeout(770);
 const result=await page.evaluate(async paths=>{
   const {scene,walk}=lab;
   const {walkingFloor,pipeClearance,pipeSpans}=await import('/tools/model-qa.ts');
   const clear=pipeClearance(scene);
   for(const station of scene.children){
     if(!station.name.startsWith('station-'))continue;
     const runs=pipeSpans(station);
     scan:for(const {a,b,r} of runs){
       if(r<.02)continue;
       const c=a.clone().lerp(b,.5),floor=walkingFloor(c.x,c.z+4);
       if(!Number.isFinite(floor)||Math.max(a.y,b.y)+r<floor+.219||clear(c.x,floor,c.z))continue;
       for(let j=0;j<16;j++){
         const x=c.x+.32*Math.cos(j*Math.PI/8),z=c.z+.32*Math.sin(j*Math.PI/8);
         if(Math.abs(floor-walkingFloor(x,z+4))>.01||!Number.isFinite(walkingFloor(x,z+4))||!clear(x,floor,z))continue;
         paths.push({station:station.name,raised:true,start:[x,floor,z],end:[c.x,floor,c.z]});break scan;
       }
     }
   }
   const key=type=>dispatchEvent(new KeyboardEvent(type,{key:'w',code:'KeyW',bubbles:true}));
   return paths.flatMap(path=>(path.raised?[false]:[false,true]).map(reverse=>{
     const {start,end}=path,a=reverse?end:start,b=reverse?start:end;
     stepStart(a,b);
     const dx=b[0]-a[0],dz=b[2]-a[2],dist=Math.hypot(dx,dz);
     key('keydown');
     const states=[];
     for(let i=0;i<24;i++){
       walk.update(1/60,true);
       const [x,eye,z]=stepEye(),f=walkingFloor(x,z+4);
       states.push({x,eye,z,valid:Number.isFinite(f)&&clear(x,f,z),along:((x-a[0])*dx+(z-a[2])*dz)/dist});
     }
     key('keyup');
     return {...path,reverse,dist,travel:states.at(-1).along,states};
   }));
 },paths);
 await json(out+'/steps.json',{result,errors});
 console.table(result.map(r=>[r.station,r.raised?'vertical':r.height,r.reverse,r.travel,r.states.every(s=>s.valid)]));
 assert(result.filter(r=>r.raised).length>0);
 for(const r of result){
   assert(r.states.every(s=>s.valid),r.station);
   if(r.raised)assert(r.travel<r.dist-.07,r.station+' crossed a high pipe');
   else assert(r.travel>r.dist*.78,r.station+' could not step over the pipe');
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
