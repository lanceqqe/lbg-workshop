// One scene, one time base, one pointer. Each raw camera goes directly
// to its own silent file. No captions, crops, time warps or composite.
import {dev,launch,output,json,errorsOn} from './lab.mjs';
import {movie} from './movie.mjs';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const out=await output(),browser=await launch(),proof=process.argv.includes('--proof');
const width=+(process.env.WIDTH??1920),height=width*9/16;
const cameras={
 press:[-.647,2.139,1.55,.099,1.439,.064,40,7],
 front:[.403,1.342,.964,.806,1.224,.459,36,7],
 rear:[1.324,1.391,.096,.804,1.228,.446,34,7],
 pressure:[-.784,2.766,-.237,-.071,2.461,-1.065,37,7],
 coast:[.327,1.628,-1.334,.68,1.439,-.43,42,9],
 pump:[-1.077,1.555,.708,-.674,1.447,.087,47,6],
};
const keys={grab:37,first:60,resume:110,last:131,release:249,reset:298};
const frames=414,pins=new Set([0,37,60,108,132,187,202,207,210,215,221,231,243,282,299,309,337,369,409]);
const shots=process.env.SHOTS?.split(',')??Object.keys(cameras);
const encoders=Object.fromEntries(shots.map(key=>[key,proof?null:movie(out+'/'+key+'.mp4',30,15,2)]));
const trace=[],exposures=+(process.env.EXPOSURES??17);
try{
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 const errors=errorsOn(page);
 await page.routeWebSocket('**/*',()=>{});
 await page.goto(dev+'?graphics=off');
 const source=await page.evaluate(async({cameras,shots})=>{
   const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,driveLine,makeDrag,loadTransport}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   await (await import('/src/render/auxiliary.ts')).auxiliaryReady;
   const camera=new PerspectiveCamera(40,innerWidth/innerHeight,.035,45);
   const {scene,pose,transport}=makeWorkshop(camera,false,{stills:true,lighting:await loadTransport(),clock:machineClock(0)});
   const output=makeRenderer(false),canvas=output.canvas;
   output.resize(innerWidth,innerHeight);
   document.body.replaceChildren(canvas);
   canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:10';
   const drag=makeDrag(scene,camera,canvas);
   const hide=document.createElement('style');
   hide.textContent='body>*:not(canvas){display:none!important}';document.head.append(hide);
   const station=scene.getObjectByName('station-8'),press=station.getObjectByName('Drawing press');
   const paper=press.getObjectByName('Printer · web out'),roll=press.getObjectByName('Printer · engraved roller');
   const pump=scene.getObjectByName('station-7'),local=pump.getObjectByName('Test pump · flywheel');
   const line=driveLine(scene),dial=scene.getObjectByName('Line · pressure needle 1');
   const branch=line.branches.find(b=>b.run.station===station);
   const gl=canvas.getContext('webgl2');
   if(!transport||!line||!local||!gl||canvas.classList.contains('direct-light'))throw Error('Recording needs live HDR');
   const aim=key=>{
     const view=cameras[key],root=scene.getObjectByName('station-'+(1+view[7]));
     const from=root.localToWorld(new Vector3().fromArray(view)),to=root.localToWorld(new Vector3().fromArray(view,3));
     camera.fov=view[6];camera.updateProjectionMatrix();
     camera.position.copy(from);camera.lookAt(to);camera.userData.focusDistance=from.distanceTo(to);camera.updateMatrixWorld(true);
   };
   const project=(x,y,z)=>{
     const p=press.localToWorld(new Vector3(x,y,z)).project(camera);
     return [(1+p.x)*innerWidth/2,(1-p.y)*innerHeight/2];
   };
   let tick=0,draws=0,contact,travel=0,started=false;
   window.addEventListener('pointerdown',e=>{contact=[e.clientX,e.clientY];travel=tick;started=e.isTrusted},true);
   window.addEventListener('pointermove',e=>{
     if(!contact||!e.buttons||Math.hypot(e.clientX-contact[0],e.clientY-contact[1])<=1.6)return;
     contact=[e.clientX,e.clientY];travel=tick;
   },true);
   pose(7,1,0);scene.updateMatrixWorld(true);aim('press');
   const origin=project(-.075,.342,.135),front=project(-.075,.291,.366);
   output.prepare(scene,camera);
   window.step=({f,render,exposures})=>{
     for(let i=0;i<2;i++){
       pose(7,1,++tick/60);aim('press');scene.updateMatrixWorld(true);drag.tick(1/60,true);
     }
     const state={f,tick,time:tick/60,held:(tick-travel)/60,trusted:started,pressure:scene.userData.linePressure,
       primary:scene.userData.primaryFault,line:line.state(),paper:paper.material.map.offset.y,roller:roll.rotation.x,
       load:station.userData.lineStrain,stress:branch.stress,trip:branch.trip,
       drag:canvas.dataset.drag,latch:branch.motor.flag.rotation.z,needle:dial.rotation.z,pump:local.rotation.z,
       litres:pump.userData.litresPerMinute,main:scene.userData.lineSpeed,
       wheels:line.branches.map(b=>b.run.axle.rotation.z),speeds:line.branches.map(b=>b.speed),
       damaged:line.branches.filter(b=>b.run.station.userData.damaged).map(b=>b.run.id)};
     const images={};
     if(render)for(const key of shots){
       aim(key);
       scene.userData.shadowChange=true;
       for(let i=0;i<exposures;i++){output.draw(scene,camera);draws++}
       if(gl.getError())throw Error('WebGL error '+key+' '+f);
       images[key]=canvas.toDataURL('image/jpeg',.973).split(',')[1];
     }
     aim('press');
     return {state,images};
   };
   window.finish=()=>{drag.dispose();transport.dispose();output.dispose(scene);return draws};
   return {origin,front,banks:line.branches.map(b=>b.run.id),hdr:true,shift:0,lighting:transport.weight.value};
 },{cameras,shots});
 console.log(source);
 let last;
 for(let f=0;f<frames;f++){
   if(f>=keys.grab&&f<=keys.first||f>=keys.resume&&f<=keys.last){
     const k=f<=keys.first?.51*(f-keys.grab)/(keys.first-keys.grab):.51+.46*(f-keys.resume)/(keys.last-keys.resume);
     await page.mouse.move(...source.origin.map((p,i)=>p+k*(source.front[i]-p)));
   }
   if(f===keys.grab)await page.mouse.down();
   if(f===keys.release)await page.mouse.up();
   if(f===keys.reset)await page.keyboard.press('r');
   const {state,images}=await page.evaluate(p=>step(p),{f,render:!proof||pins.has(f),exposures});
   trace.push(state);
   if(state.line!==last||!(f%30))console.log(f,state.line,state.primary,state.held,state.stress,state.latch);
   last=state.line;
   if(f===keys.grab)assert(state.trusted&&state.drag==='drive');
   if(f===keys.release)assert.equal(state.primary,'station-8');
   assert(Math.abs(state.roller+Math.PI*state.paper)<1e-5);
   for(const [key,data] of Object.entries(images)){
     const raw=Buffer.from(data,'base64');
     if(pins.has(f))await writeFile(out+'/'+key+'-'+f+'.jpg',raw);
     await encoders[key]?.frame(raw);
   }
   if(!(f%30))await json(out+'/trace.json',trace);
 }
 const media={};
 for(const [key,encode] of Object.entries(encoders))if(encode)media[key]=await encode.finish();
 const draws=await page.evaluate(()=>finish());
 const cut=trace.find(s=>s.line==='braking'),still=trace.find(s=>s.line==='stopped');
 const running=trace.at(-1),held=trace[keys.last],parked=trace[keys.reset-1];
 const stopFrames=source.banks.map((id,i)=>[id,trace.find(s=>s.f>=cut.f&&s.speeds[i]<1e-6)?.f]);
 const report={width,height,frames,fps:30,stepsPerFrame:2,draws,exposures,chrome:browser.version(),source,cameras,
   keys,cut,still,stopFrames,parked,running,media,errors};
 await json(out+'/trace.json',trace);await json(out+'/control.json',report);
 console.log('cut',cut.held,'bays',stopFrames,'pump',parked.pump-still.pump,'draws',draws);
 assert(cut.held>=2.6-1e-8&&cut.held<=2.6+1/60+1e-6,'Check final travel and hold duration');
 assert(trace[keys.first].paper>trace[keys.grab].paper+.065&&held.paper>trace[keys.first].paper+.05);
 assert(trace[keys.resume-1].stress>.2&&trace[keys.last].stress<.08,'Advancing must unload the press');
 assert.equal(held.paper,still.paper);assert.equal(still.primary,'station-8');
 assert(trace.every(s=>!s.primary||s.primary==='station-8'));
 assert(trace.every(s=>s.damaged.every(id=>id===8)));
 assert(new Set(stopFrames.map(s=>s[1])).size>=4);
 assert(still.wheels.every((w,i)=>Math.abs(parked.wheels[i]-w)<.0001));
 assert(parked.litres>.1&&parked.pump-still.pump>5&&parked.pressure<.01);
 assert(running.pressure>.97&&running.line==='running'&&!running.primary&&running.latch< -1.49);
 assert.deepEqual(errors,[]);
}finally{
 for(const e of Object.values(encoders))e?.cancel();
 await browser.close();
}
