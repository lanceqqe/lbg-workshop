// The observer is injected into one isolated development tab. It reads
// the actual screen-space limit, geometry submitted to the main camera,
// and stamps of each exposed mirror after a cut, jam, lift and repair.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out=process.argv[2]??'/tmp/workshop-optical-motion';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
const errors=[],exposures=[],states=[];
let film;
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 await page.routeWebSocket('**/*',()=>{});
 for(const [file,src,replacement] of [
   ['raster-geometry','changed.push(entry);',
    'changed.push(entry);window.selected.set(mesh,{near,level:level.error,px:level.error*scale*pixels/near});'],
   ['water','const u = surfaces.get(room);',
    'const u = surfaces.get(room);window.waterState=()=>({tick,crops:crops.map(({i,hits,stamp})=>[i,hits,stamp]),weight:lastWeight});'],
 ]){
   await page.route('**/src/render/'+file+'.ts*',async route=>{
     const response=await route.fetch(),source=await response.text();
     if(!source.includes(src))errors.push('Unobserved '+file);
     await route.fulfill({response,body:source.replace(src,replacement)});
   });
 }
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 const setup=await page.evaluate(async()=>{
   const {PerspectiveCamera,Vector3,Object3D}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,driveLine,loadTransport,pieces,liftPart}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   await (await import('/src/render/auxiliary.ts')).auxiliaryReady;
   const camera=new PerspectiveCamera(43,16/9,.035,45),output=makeRenderer(false);
   const {scene,pose,transport}=makeWorkshop(camera,false,{stills:true,lighting:await loadTransport(),clock:machineClock(0)});
   const press=scene.getObjectByName('station-8'),line=driveLine(scene);
   const lathe=scene.getObjectByName('station-10'),wheel=lathe.getObjectByName('Flywheel');
   output.resize(1920,1080);
   const gl=output.canvas.getContext('webgl2');
   if(!transport||!line||!gl)throw Error('Missing light or WebGL');
   pose(7,1,2.92);scene.updateMatrixWorld(true);
   const all=[],rims=[],original=new Map();
   scene.traverse(o=>{
     if(!o.isMesh)return;
     original.set(o,o.geometry);all.push(o);
     if(o.parent?.name==='Flywheel'&&o.material.depthTest&&!o.material.transparent)rims.push(o);
   });
   window.selected=new Map();
   const obs=Object3D.prototype.onBeforeRender;
   const tiers=new Map();
   let row,now=new Map();
   let mirrorWheel=new Set();
   Object3D.prototype.onBeforeRender=function(r,room,view,g,...args){
     if(row&&view.layers.isEnabled(6)&&this.parent?.name==='Flywheel')mirrorWheel.add(this.id);
     if(row&&view===camera&&view.layers.isEnabled(0)&&original.has(this)){
       const e=window.selected.get(this);
       const level=g.userData.rasterError??0;
       if(e){
         if(e.level!==level)throw Error('Wrong stream on draw');
         row.maxPx=Math.max(row.maxPx,e.px);
         row.minimum=Math.min(row.minimum,e.near);
         row.simplified++;
       }
       if(this.parent&&this.parent!==scene&&this.parent.name==='Flywheel'&&this.parent.parent?.parent===press)row.fly.push(level);
       if(tiers.has(this)&&tiers.get(this)!==level){
         row.switches++;
         if(row.examples.length<3)row.examples.push([this.parent.name||this.name,this.id,tiers.get(this),level]);
       }
       tiers.set(this,level);now.set(this.id,level);
     }
     obs.call(this,r,room,view,g,...args);
   };
   function aim(a,b,fov=43){
     camera.clearViewOffset();camera.fov=fov;camera.updateProjectionMatrix();camera.position.copy(a);
     camera.lookAt(b);camera.userData.focusDistance=a.distanceTo(b);camera.updateMatrixWorld(true);
   }
   function draw(){
     window.selected.clear();output.draw(scene,camera);
     if(gl.getError())throw Error('WebGL error');
   }
   const local=(x,y,z)=>press.localToWorld(new Vector3(x,y,z));
   output.prepare(scene,camera);
   const image=()=>output.canvas.toDataURL('image/jpeg',.965).split(',')[1];
   const snapshots=new Map();
   window.take=f=>{
     // Freeze the motion of the press so that approaching and retreating
     // views can be compared at identical points on the same cam.
     pose(7,1,2.92);scene.updateMatrixWorld(true);
     const t=.5-.5*Math.cos(Math.PI*f/108);
     aim(local(-1.176+.512*t,2.418-.387*t,3.771-3.118*t),local(-.331-.109*t,1.642+.189*t,.018-.107*t));
     if(!f)for(let i=0;i<10;i++)draw();
     row={f,t,maxPx:0,minimum:1e6,simplified:0,switches:0,examples:[],fly:[]};
     now=new Map();draw();
     if(f<=108)snapshots.set(f,now);
     else {
       const other=snapshots.get(216-f);
       row.comparable=0;row.mismatch=0;
       for(const [id,x] of now)if(other.has(id)){row.comparable++;if(other.get(id)!==x)row.mismatch++;}
     }
     for(const m of window.selected.keys())if(m.geometry!==original.get(m))throw Error('Persistent substitute index');
     const result=row;row=null;
     return {row:result,image:image()};
   };
   let loose;
   const glass=wheel.children.find(o=>o.geometry?.attributes.normal&&pieces(o).length);
   window.inspect=({event,index})=>{
     if(event==='brake'&&!index)line.brake(press);
     if(event==='lift'&&!index){
       loose=liftPart(scene,lathe,all,glass,pieces(glass)[0],wheel);
       if(!loose)throw Error('Wheel was not lifted');
       loose.object.position.y+=.93;scene.userData.shadowChange=true;
     }
     if(event==='repair'&&!index){loose.restore();line.start(0);scene.userData.shadowChange=true;}
     if(event==='cascade'&&!index)line.brake(press);
     if(event==='burst'&&!index)line.burst();
     const dt=1/30;
     const t=(scene.userData.airTime??2.92)+dt;pose(9,1,t);
     if(event==='arrival')aim(new Vector3(3.39,1.14,-8.31),new Vector3(4.12,.74,-6.78),58);
     else if(event==='turn')aim(new Vector3(1.67,3.33,5.85),new Vector3(.11,.51,-4.93),64);
     else aim(new Vector3(2.177,.126,-3.924),new Vector3(2.244,0,-3.879),26);
     scene.updateMatrixWorld(true);
     row={maxPx:0,minimum:1e6,simplified:0,fly:[],switches:0,examples:[]};mirrorWheel.clear();draw();row=null;
     const status={event,index,t,depth:window.waterState(),state:line.state(),phase:wheel.rotation.z,
       casters:rims.length,inMirror:rims.filter(m=>m.layers.isEnabled(6)).length,submitted:mirrorWheel.size};
     if(index<3||[6,14,29,31].includes(index))return {status,image:image()};
     return {status};
   };
   window.finish=()=>{Object3D.prototype.onBeforeRender=obs;transport.dispose();output.dispose(scene);};
   return {size:[gl.drawingBufferWidth,gl.drawingBufferHeight],rims:rims.length};
 });
 film=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-','-an',
   '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
   '-c:v','libx264','-threads','4','-preset','fast','-crf','16','-colorspace','bt709','-color_primaries','bt709',
   '-color_trc','bt709','-movflags','+faststart',out+'/approach.mp4'],{stdio:['pipe','ignore','inherit']});
 for(let f=0;f<=216;f++){
   const {row,image}=await page.evaluate(f=>window.take(f),f);
   exposures.push(row);
   const bytes=Buffer.from(image,'base64');
   if(f%27===0)await writeFile(out+'/travel-'+f+'.jpg',bytes);
   if(!film.stdin.write(bytes))await once(film.stdin,'drain');
 }
 film.stdin.end();const [code]=await once(film,'exit');assert.equal(code,0);
 const totals={maxPx:Math.max(...exposures.map(x=>x.maxPx)),nearest:Math.min(...exposures.map(x=>x.minimum)),
   changes:exposures.reduce((s,x)=>s+x.switches,0),mismatch:exposures.reduce((s,x)=>s+(x.mismatch??0),0),
   compared:exposures.reduce((s,x)=>s+(x.comparable??0),0)};
 console.log(setup,totals);
 for(const [event,count] of [['arrival',7],['turn',7],['rim',7],['brake',32],['lift',7],['repair',40],['cascade',32],['burst',6]]){
   for(let index=0;index<count;index++){
     const {status,image}=await page.evaluate(a=>window.inspect(a),{event,index});
     states.push(status);
     if(image)await writeFile(out+'/'+event+'-'+String(index).padStart(2,'0')+'.jpg',Buffer.from(image,'base64'));
   }
   console.log(event,states.at(-1).depth.crops,states.at(-1).submitted);
 }
 await page.evaluate(()=>window.finish());
 await writeFile(out+'/motion.json',JSON.stringify({setup,totals,exposures,states,errors}));
 assert.deepEqual(errors,[]);
 assert.deepEqual(setup.size,[1920,1080]);
 assert(totals.maxPx>0&&totals.maxPx<=.235&&totals.nearest>=.86&&totals.changes>0&&totals.mismatch===0);
 assert(states.every(s=>s.casters===20&&s.inMirror===20));
 assert(states.some(s=>s.submitted>0));
 for(const s of states.filter(s=>s.index===0))
   assert(s.depth.crops.every(([,hits,stamp])=>hits<=2||stamp===s.depth.tick),'Stale '+s.event);
 assert.equal(states.at(-1).state,'ruptured');
}finally{
 if(film&&!film.stdin.writableEnded)film.stdin.end();
 await browser.close();
}
