// A guided camera in the live workshop. Only Chromium's real input events
// operate the machine. Simulate at 60 Hz and retain every sample for the
// short coast. All simultaneous views use a single scene and shaft state.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {frames,frameCamera,keys,monitors,cutSheet} from './day-shift-camera.mjs';
const out=process.argv[2]??'/tmp/day-shift-recording';
await mkdir(out,{recursive:true});
const width=Number(process.env.WIDTH??1920),height=Math.round(width*9/16);
const skim=process.argv.includes('--proof');
const pins=new Set([14,59,69,87,102,114,129,152,164,186,216,242,267,290,300,304,311,319,329,347,365,
  382,418,449,478,495,509,527,549,586,622,638,651,668,694,727,758,804,842,875,912,944,969,998,1039,1086,1112]);
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
let video;
const errors=[],samples=[];
try{
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 await page.routeWebSocket('**/*',()=>{});
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,440))});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 const intro=await page.evaluate(async({pressView,monitors,keys})=>{
   const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,driveLine,makeDrag,loadTransport}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   const {auxiliaryReady}=await import('/src/render/auxiliary.ts');
   await auxiliaryReady;
   const camera=new PerspectiveCamera(43,innerWidth/innerHeight,.035,45);
   const {scene,pose,transport}=makeWorkshop(camera,false,{stills:true,lighting:await loadTransport(),clock:machineClock(0)});
   const output=makeRenderer(false),canvas=output.canvas;
   output.resize(innerWidth,innerHeight);
   document.body.replaceChildren(canvas);
   canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:10';
   const drag=makeDrag(scene,camera,canvas);
   const hide=document.createElement('style');hide.textContent='body>*:not(canvas){display:none!important}';document.head.append(hide);
   const station=scene.getObjectByName('station-8'),press=station.getObjectByName('Drawing press');
   const paper=press.getObjectByName('Printer · web out'),roll=press.getObjectByName('Printer · engraved roller');
   const pump=scene.getObjectByName('station-7'),local=pump.getObjectByName('Test pump · flywheel');
   const line=driveLine(scene),dial=scene.getObjectByName('Line · pressure needle 1');
   const latch=station.getObjectByName('Line · trip flag 8');
   const w=innerWidth,h=innerHeight,ratio=w/1920;
   const final=document.createElement('canvas');final.width=w;final.height=h;
   const ctx=final.getContext('2d',{alpha:false});
   const gl=canvas.getContext('webgl2');
   if(!transport||!line||!local||!gl||canvas.classList.contains('direct-light'))throw Error('Recording needs live HDR');
   function aim(view){
     const from=new Vector3().fromArray(view),to=new Vector3().fromArray(view,3);
     if(view[7]!=null){
       const root=scene.getObjectByName('station-'+(1+view[7]));
       root.localToWorld(from);root.localToWorld(to);
     }
     camera.clearViewOffset();camera.fov=view[6];camera.updateProjectionMatrix();
     camera.position.copy(from);camera.lookAt(to);camera.userData.focusDistance=from.distanceTo(to);camera.updateMatrixWorld(true);
   }
   function project(x,y,z){
     const p=press.localToWorld(new Vector3(x,y,z)).project(camera);
     return [(1+p.x)*w/2,(1-p.y)*h/2];
   }
   let t=0,framesDrawn=0,lastTravel=0,anchor;
   // Pointer coordinates are quantised differently by desktop and touch.
   // Record the last intentional motion, using the real grip deadband.
   window.addEventListener('pointerdown',e=>{anchor=[e.clientX,e.clientY];lastTravel=t;},true);
   window.addEventListener('pointermove',e=>{
     if(!anchor||!e.buttons||Math.hypot(e.clientX-anchor[0],e.clientY-anchor[1])<=1.6)return;
     lastTravel=t;anchor=[e.clientX,e.clientY];
   },true);
   pose(7,1,0);scene.updateMatrixWorld(true);aim(pressView);
   const origin=project(-.075,.342,.135),front=project(-.075,.291,.366);
   output.prepare(scene,camera);
   const smooth=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v)};
   function draw(view,n){
     aim(view);
     for(let j=0;j<n;j++){output.draw(scene,camera);framesDrawn++;}
     if(gl.getError())throw Error('Invalid frame '+framesDrawn);
   }
   window.captureShift=({f,spec,render,mouse,skim})=>{
     const sub=f>=keys.slow&&f<keys.normal?1:2;
     for(let j=0;j<sub;j++){
       t+=1/60;
       pose(spec.focus,1,t);aim(spec.view);scene.updateMatrixWorld(true);
       drag.tick(1/60,true);
     }
     const state={f,t,lastTravel,cut:spec.name,pressure:scene.userData.linePressure,primary:scene.userData.primaryFault,line:line.state(),
       phase:station.getObjectByName('Flywheel').rotation.z,paper:paper.material.map.offset.y,roller:roll.rotation.x,
       strain:station.userData.lineStrain,drag:canvas.dataset.drag,latch:latch.rotation.z,
       gauge:dial.rotation.z,pump:local.rotation.z,litres:pump.userData.litresPerMinute,
       wheels:line.branches.map(b=>b.run.axle.rotation.z),speed:line.branches.map(b=>b.speed),
       camera:camera.position.toArray(),ray:camera.getWorldDirection(new Vector3()).toArray()};
     if(!render)return {state};
     const split=smooth((f-228)/18)*smooth((373-f)/18);
     const offset=Math.round(w*split/6);
     if(spec.cut||skim)scene.userData.shadowChange=true;
     draw(spec.view,spec.cut||skim?9:split?2:1);
     ctx.fillStyle='#101412';ctx.fillRect(0,0,w,h);ctx.drawImage(canvas,-offset,0);
     if(split){
       // The pointer, pressure gauge and adjacent lathe belong to this
       // exact simulated instant. No recorded or independently timed insert.
       const x=w-2*offset;
       for(let i=0;i<monitors.length;i++){
         draw(monitors[i],skim?6:2);
         ctx.drawImage(canvas,0,0,w,h,x,h*i/3,w/3,h/3);
       }
       ctx.fillStyle='#161510';ctx.fillRect(x-2*ratio,0,4*ratio,h);
       for(let row=1;row<=2;row++)ctx.fillRect(x,h*row/3-2*ratio,w/3,4*ratio);
       aim(spec.view);
     }
     if(mouse&&f>=159&&f<333){
       ctx.save();ctx.translate(mouse[0]-offset,mouse[1]);ctx.scale(ratio,ratio);
       ctx.globalAlpha=smooth((f-159)/9)*smooth((332-f)/19);
       const pressed=f>=keys.grab&&f<keys.release;
       ctx.shadowColor='#17120a';ctx.shadowBlur=3;
       ctx.beginPath();ctx.arc(0,0,pressed?14:10,0,Math.PI*2);
       ctx.strokeStyle='#fff6da';ctx.lineWidth=2.1;ctx.stroke();
       ctx.fillStyle=pressed?'#fff5cd':'#292219';ctx.beginPath();ctx.arc(0,0,4.7,0,Math.PI*2);ctx.fill();
       ctx.restore();
     }
     if(f>=keys.reset&&f<keys.reset+35){
       ctx.save();ctx.scale(ratio,ratio);ctx.globalAlpha=smooth((keys.reset+35-f)/13);
       ctx.beginPath();ctx.roundRect(86,923,70,66,11);ctx.fillStyle='#201e1bd9';ctx.fill();
       ctx.strokeStyle='#dcc9a4';ctx.lineWidth=2;ctx.stroke();ctx.font='500 38px Helvetica';
       ctx.fillStyle='#f7ebd3';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('R',121,957);ctx.restore();
     }
     return {state,image:final.toDataURL('image/jpeg',.961).split(',')[1]};
   };
   window.finishShift=()=>{drag.dispose();transport.dispose();output.dispose(scene);return framesDrawn;};
   return {origin,front,active:!!transport,hdr:true,muted:!document.querySelector('audio,video')};
 },{pressView:frameCamera(keys.grab).view,monitors,keys});
 console.log(intro);
 if(!skim){
   video=spawn('ffmpeg',['-y','-hide_banner','-loglevel','error','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-',
    '-an','-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    '-c:v','libx264','-preset','fast','-threads','5','-crf','16','-colorspace','bt709','-color_trc','bt709',
    '-color_primaries','bt709','-movflags','+faststart',out+'/day-shift.mp4'],{stdio:['pipe','ignore','inherit']});
 }
 const smooth=x=>x*x*(3-2*x);
 let mouse=null,previous='';
 for(let f=0;f<frames;f++){
   const spec=frameCamera(f),render=!skim||pins.has(f);
   if(f>=159&&f<=keys.advance){
     const u=smooth(Math.min(1,(f-159)/(keys.grab-159))),v=Math.max(0,(f-keys.grab)/(keys.advance-keys.grab));
     mouse=intro.origin.map((p,i)=>p+(1-u)*[.097,-.104][i]*width+.585*v*(intro.front[i]-p));
     await page.mouse.move(...mouse);
   }
   if(f===keys.grab)await page.mouse.down();
   if(f===keys.release)await page.mouse.up();
   if(f===keys.reset)await page.keyboard.press('r');
   const {state,image}=await page.evaluate(p=>window.captureShift(p),{f,spec,render,mouse,skim});
   samples.push(state);
   if(spec.cut||state.line!==previous){console.log(f,spec.name,state.line,state.primary??'',state.paper.toFixed(3));previous=state.line;}
   if(f===keys.grab)assert.equal(state.drag,'drive');
   if(f===keys.advance)assert(state.paper>samples[keys.grab].paper+.082,'Sheet failed to feed');
   if(f===keys.release)assert.equal(state.primary,'station-8');
   if(Math.abs(state.roller+Math.PI*state.paper)>1e-5)throw Error('Nip mismatch '+f);
   if(render){
     const raw=Buffer.from(image,'base64');
     if(pins.has(f))await writeFile(out+'/'+String(f).padStart(4,'0')+'.jpg',raw);
     if(video&&!video.stdin.write(raw))await once(video.stdin,'drain');
   }
 }
 const draws=await page.evaluate(()=>window.finishShift());
 if(video){video.stdin.end();const [code]=await once(video,'exit');assert.equal(code,0);}
 const tripped=samples.find(r=>r.line==='braking');
 const still=samples.find(r=>r.line==='stopped');
 const pumped=samples[610],fixed=samples.at(-1),held=samples[keys.advance];
 const hold=tripped.t-tripped.lastTravel;
 const report={width,height,frames,draws,chrome:browser.version(),intro,keys,cutSheet,hold,tripped,still,pumped,fixed,errors};
 await writeFile(out+'/trajectory.json',JSON.stringify(samples));
 await writeFile(out+'/control.json',JSON.stringify(report,null,2));
 console.log('hold',hold,'pump delta',pumped.pump-still.pump,'cycles',draws,'errors',errors.length);
 assert(hold>=2.6-1e-6&&hold<=2.6+1/60+1e-6,'Grip not held for 2.6 s');
 assert.equal(still.primary,'station-8');assert.equal(held.paper,still.paper);
 assert(still.wheels.every((w,i)=>Math.abs(pumped.wheels[i]-w)<.0001));
 assert(pumped.litres>.1&&pumped.pump-still.pump>5&&pumped.pressure<.01);
 assert(fixed.pressure>.97&&fixed.line==='running'&&!fixed.primary);
 assert.deepEqual(errors,[]);
}finally{
 if(video&&!video.stdin.writableEnded)video.stdin.end();
 await browser.close();
}
