// Detail studies use the same renderer, poses, paper and mechanical grips as
// the workshop. No screen-space replacement for a tool or a trace is used.
import {dev,output,launch,route,json,errorsOn} from './lab.mjs';
import {movie} from './movie.mjs';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const out=await output(),browser=await launch();
const width=+(process.env.WIDTH??1920),height=+(process.env.HEIGHT??1080);
const exposures=+(process.env.EXPOSURES??17),time=2.92;
const shots=process.env.SHOTS?.split(',')??route;
const mode=process.argv[3]??'action';
// The twin runs differ by precisely one contact with each landing at 2.60s.
// The first two aims sit beside the low gallery and the pump return.
const pools=process.env.POOLS?JSON.parse(process.env.POOLS):[
 [2.29,0,-3.95,1],[-1.776,.61,.395,-1],[.237,1.24,2.776,1],[4.344,1.92,-11.837,1],
];
const views={
 about:[1.25,3.12,.34,.43,2.763,-2.36,44,null,0],
 manifesto:[.28,1.685,.928,.042,1.300,.048,34,1],
 capabilities:[.121,2.213,-1.109,.041,1.805,-.133,43,2],
 stack:[-.438,1.56,1.265,-.397,1.325,-.01,39,3],
 process:[-.596,1.603,.846,-.152,1.441,.034,32,4],
 work:5,
 security:[-1.083,1.655,.859,-.696,1.421,.059,47,6],
 team:[-.647,2.139,1.55,.099,1.439,.064,40,7],
 metrics:[-.544,1.668,1.27,-.43,1.42,.096,39,8],
 contact:[-.045,1.708,.884,-.154,1.449,.033,39,9],
 mint:[.286,1.555,.742,.03,1.282,.055,31,1],
 mintRear:[.37,1.757,-1.537,.26,1.58,-.32,51,1],
 wire:[.08,2.121,-.934,0,1.788,-.19,47,2],
 inlet:[-.709,1.575,.772,-.356,1.43,.03,34,4],
 pinch:[-.395,1.486,.887,-.084,1.474,.008,26,4],
 outlet:[.64,1.568,.761,.343,1.421,.044,34,4],
 valve:[.348,1.698,1.709,.12,1.353,-.064,40,6],
 drum:[-.555,1.421,.497,-.774,1.291,.103,37,8],
 tip:[-.017,1.837,.565,-.154,1.45,.049,35,9],
 store:[.825,1.597,1.265,.174,1.338,-.086,41,3],
 ...JSON.parse(process.env.VIEWS??'{}'),
};
const report={width,height,shift:0,time,exposures,mode,browser:browser.version(),frames:{}};
let encoder;
try{
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 const errors=errorsOn(page);
 await page.routeWebSocket('**/*',()=>{});
 await page.goto(dev+'?graphics=off');
 report.setup=await page.evaluate(async({views,mode,width,height,time,exposures,pools})=>{
   const {PerspectiveCamera,Vector3,MathUtils,MeshBasicMaterial}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,loadTransport,lineInput,gripOf,governorMotion,driveLine}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   const {setWorkshopLens}=await import('/src/workshop/views.ts');
   await (await import('/src/render/auxiliary.ts')).auxiliaryReady;
   const camera=new PerspectiveCamera(49,width/height,.035,45);
   setWorkshopLens(camera,width,height);
   const {scene,pose,transport,placards}=makeWorkshop(camera,false,{stills:true,clock:machineClock(0),lighting:await loadTransport()});
   const render=makeRenderer(false),canvas=render.canvas;
   if(!transport||!canvas||canvas.classList.contains('direct-light'))throw Error('Full HDR and light volume required');
   render.resize(width,height);
   placards.layout(camera,width,height);
   const gl=canvas.getContext('webgl2');
   const station=i=>scene.getObjectByName('station-'+(i+1)),find=(i,name)=>station(i).getObjectByName(name);
   const governor=governorMotion(station(8)),line=driveLine(scene);
   const axes=new Map();
   const tau=2*Math.PI;
   const grip=(key,hub)=>{
     if(!hub)throw Error('Missing linkage '+key);
     hub.grab();axes.set(key,{hub,start:hub.at(0),advance:0});
   };
   const angle=(key,change)=>{
     const g=axes.get(key);g.advance=change;
     if(g.hub.turn(change)==='blocked')throw Error('Back drive '+key);
   };
   const phase=(id,desired)=>{
     const g=axes.get(id);
     const current=(g.start+g.advance)/tau;
     const extra=MathUtils.euclideanModulo(desired-current,1);
     angle(id,g.advance+extra*tau);
   };
   const axis=i=>lineInput(station(i));
   const wheel=id=>gripOf(find(id,'Test pump · flywheel')).hub;
   const rate=gripOf(find(8,'Governor · rotating weights')).hub;
   const valve=gripOf(find(6,'Isolator · handwheel')).hub;

   function sample(t){
     return {t,angle:governor.angle,speed:governor.speed,radius:governor.radius,nib:governor.nib,
       paper:find(8,'Recorder · paper').rotation.y,load:station(7).userData.lineStrain??0,
       phase:station(1).userData.machinePhase,wire:find(2,'Winder · traverse').position.x,
       flow:station(3).userData.litresPerMinute,valve:station(6).userData.isolator,
       pressure:station(6).userData.pumpHeadPa,sheet:find(7,'Printer · web out').material.map.offset.y};
   }
   pose(0,1,0);render.prepare(scene,camera);
   const initial=sample(0);
   const history=mode==='historyA'||mode==='historyB';
   if(history||mode==='regulator')grip(8,rate);
   if(!['regulator','wind'].includes(mode)){
     // One integration from rest. Different speed histories reach the
     // same paper angle. The pose is held across all 17 lens exposures.
     for(let j=1;j<=176;j++){
       const now=Math.min(time,j/60);
       if(history){
         const k=mode==='historyA',half=time*.5;
         const slow=.95,fast=6.42;
         angle(8,Math.min(now,half)*(k?slow:fast)+Math.max(0,now-half)*(k?fast:slow));
       }
       if(mode==='action'&&j===70){
         for(const i of [1,2,4,7,9])grip(i,axis(i));
         grip(0,lineInput(scene.getObjectByName('central-engine')));grip(3,wheel(3));grip(6,wheel(6));
         grip('isolator',valve);grip(8,rate);
       }
       if(mode==='action'&&j>=70){
         const k=(now-70/60)/(time-70/60),s=MathUtils.smoothstep(k,0,1);
         for(const [i,target] of [[1,.50],[2,.775],[4,.42],[7,.64],[9,.368]]){
           const {start}=axes.get(i);
           angle(i,s*tau*MathUtils.euclideanModulo(target-start/tau,1));
         }
         angle(0,s*.71);angle(3,s*4.88);angle(6,s*5.33);angle('isolator',s*1.23);
         angle(8,Math.max(0,now-70/60)*(k<.44?.94: .94+(6.93-.94)*(k-.44)/k));
       }
       pose(0,1,now);
       if(mode==='ripple'&&j===156)for(const p of pools)scene.userData.splash(new Vector3(...p));
     }
   }
   if(mode==='detail'){
     for(const i of [1,2,4,9])grip(i,axis(i));
     grip('isolator',valve);
   }
   const blank=new MeshBasicMaterial({color:0xd6bf93});
   let gray;
   function lens(key,focus,t,look){
     const v=look??views[key];
     if(typeof v==='number'){
       setWorkshopLens(camera,width,height);
       pose(v,1,t,false,0,0,key==='work'?1:0);
     }else{
       pose(focus??v[7]??v[8]??4.5,1,t);
       const a=new Vector3().fromArray(v),b=new Vector3().fromArray(v,3);
       if(v[7]!=null){station(v[7]).localToWorld(a);station(v[7]).localToWorld(b)}
       const aspect=width/height,portrait=1-MathUtils.smoothstep(aspect,.51,1.14);
       camera.clearViewOffset();camera.aspect=aspect;
       camera.fov=MathUtils.lerp(v[6],Math.min(67,v[6]+23),portrait);
       if(portrait){
         if(key==='stack')b.x-=.239*portrait;
         if(key==='team')b.x+=.066*portrait;
         if(key==='manifesto')b.x+=.066*portrait;
         const pull={metrics:.65,stack:.73,team:.72,manifesto:.55,contact:.43}[key]??.30;
         a.sub(b).multiplyScalar(1+portrait*pull).add(b);
       }
       camera.updateProjectionMatrix();camera.position.copy(a);
       camera.lookAt(b);camera.userData.focusDistance=a.distanceTo(b);
     }
     camera.updateMatrixWorld(true);
   }
   const mask=()=>{
     if(gray)return;
     gray=new OffscreenCanvas(width,height).getContext('2d');
     gray.filter='grayscale(1)';
     for(const i of [3,6])station(i).traverse(n=>{
       if(n.isMesh&&n.parent.name.startsWith('Instrument · ')&&n.geometry.type==='CylinderGeometry')n.material=blank;
     });
   };
   const snapshot=async({key,id,target,opening,grayFrame=false,t=time,look,still=true,focus})=>{
     if(grayFrame)mask();
     if(id!=null)phase(id,target);
     if(opening!=null)angle('isolator',(1-opening)*2.21);
     if(mode==='regulator'&&axes.has(8)){
       const ramp=(a,b)=>Math.max(0,Math.min(t,b)-a);
       angle(8,.85*ramp(0,1.5)+2.2*ramp(1.5,3.5)+7.9*ramp(3.5,9.5)+2.2*ramp(11,14));
       if(t>=11){axes.get(8).hub.release();axes.delete(8)}
     }
     lens(key,focus,t,look);
     if(still)scene.userData.shadowChange=true;
     for(let j=0;j<(still?exposures:1);j++)render.draw(scene,camera,key==='work'?1:0);
     if(gl.getError())throw Error('WebGL error '+key);
     const state={...sample(t),blankX:station(1).getObjectByName('Medallion press').children.filter(n=>n.name==='Mint · travelling blank')[2].position.x,view:look??views[key],eye:camera.position.toArray(),projection:camera.projectionMatrix.toArray()};
     let image;
     if(grayFrame){
       gray.drawImage(canvas,0,0);const blob=await gray.canvas.convertToBlob({type:'image/jpeg',quality:.977});
       image=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)});
     }else image=canvas.toDataURL('image/jpeg',.977).split(',')[1];
     return {state,image};
   };
   window.snap=snapshot;
   window.done=()=>{for(const {hub} of axes.values())hub.release();transport.dispose();render.dispose(scene);blank.dispose()};
   return {initial,held:[...axes].map(([id,{start,advance}])=>({id,start,advance})),line:line.state(),hdr:true};
 },{views,mode,width,height,time,exposures,pools});
 async function save(name,s){
   const {state,image}=await page.evaluate(s=>snap(s),s);
   const raw=Buffer.from(image,'base64');
   if(name){await writeFile(out+'/'+name+'.jpg',raw);report.frames[name]=state;console.log(name,state.t)}
   if(encoder)await encoder.frame(raw);
   return state;
 }
 if(mode==='floor'||mode==='ripple'||mode==='scout'){
   for(const [k,[x,y,z,direction]] of pools.entries()){
     const r=Math.hypot(x,z+4),s=x/r,c=(z+4)/r;
     for(const [key,lift,side,push,lens] of [['standing',1.62,1.18,.21,59],['grazing',.137,1.32,.026,48],
         ['return',.137,1.16,.008,48],['back',.137,1.32,.026,48]]){
       if(mode==='scout'&&(key==='return'||key==='back'))continue;
       const dir=direction??(k===1?-1:1);
       const look=[x+c*side*dir+s*push,y+lift,z-s*side*dir+c*push,x,y+.034,z,lens];
       await save(key+'-'+k,{key:'slate',look});
     }
   }
 }else if(mode==='detail'){
   for(const [key,id,target] of [['blank',1,.144],['contact',1,.50],['release',1,.655],['stamped',1,.842]])
     await save(key,{key:'mint',id,target});
   await save('mintRear',{key:'mintRear'});
   for(const [key,target] of [['left',.064],['right',.797],['return',1.339]]){
     if(key==='return')await save('wire-index',{key:'wire',id:2,target:.9999});
     await save('wire-'+key,{key:'wire',id:2,target});
   }
   for(const [key,target] of [['inlet',.078],['pinch',.278],['outlet',.607]])
     await save(key,{key,id:4,target});
   await save('edge',{key:'tip',id:9,target:.38});
   for(const [key,opening] of [['open',1],['partial',.5],['shut',0],['reopen',1]])
     await save('valve-'+key,{key:'valve',opening});
   await save('scale',{key:'stack'});
   for(const [key,focus] of [['flow',3],['pump',6]])await save('silhouette-'+key,
     {key,focus,grayFrame:true,look:[-.226,1.53,1.895,-.063,1.36,.005,40,focus]});
 }else if(mode==='wind'||mode==='regulator'){
   const winding=mode==='wind',fps=30,count=winding?426:390,track=[];
   if(!process.argv.includes('--proof'))encoder=movie(out+'/'+mode+'.mp4',fps,15,4);
   for(let f=0;f<count;f++){
     const t=f/fps;
     const key=winding?'wire':'metrics';
     const pin=f%30===0||(winding&&f>=115&&f<=190&&f%5===0);
     const state=await save(pin?mode+'-'+f:null,{key,t,still:f===0||pin});
     track.push(state);
   }
   if(encoder)report.video=await encoder.finish();
   if(winding){
     assert(Math.min(...track.map(s=>s.wire))<-.289&&Math.max(...track.map(s=>s.wire))>.289);
     assert(track[4].wire<track[48].wire&&track[236].wire>track[306].wire);
   }
   await json(out+'/'+mode+'-trajectory.json',track);
 }else if(mode==='historyA'||mode==='historyB')await save(mode,{key:'drum'});
 else for(const key of shots)await save(key,{key});
 await json(out+'/'+mode+'.json',report);
 await page.evaluate(()=>done());
 assert.deepEqual(errors,[]);
}finally{encoder?.cancel();await browser.close()}
