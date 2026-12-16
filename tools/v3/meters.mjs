import {dev,launch,errorsOn,output,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
try{
 const page=await browser.newPage();
 await page.routeWebSocket('**/*',()=>{});
 const errors=errorsOn(page);
 await page.goto(dev+'?graphics=off');
 const report=await page.evaluate(async()=>{
   const {PerspectiveCamera,Group}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeStations,buildCastings,gripOf,driveLine}=await import('/tools/model-qa.ts');
   const rig=new Group();
   const {animateStations}=buildCastings(true,()=>makeStations(rig,false));
   const store=[],pressure=[],actual=[];
   const needle=(root,i)=>root.getObjectByName(root.name==='station-4'&&i===0?'Test reading 4':root.name==='station-7'&&i===2?'Test reading 5':'Line pressure '+i);
   const read=(pointer,max)=>(.5-pointer.rotation.z/(Math.PI*1.46))*max;
   function flow(root){
     const q=root.userData.litresPerMinute;
     return [.47,.32,.21].map((split,i)=>{
       const float=root.getObjectByName('Metering float '+i),dial=needle(root,i);
       const mark=float.position.y+.004;
       const meniscus=root.getObjectByName('Flowmeter · meniscus '+i).position.y;
       return {q,channel:i,expected:Math.min(q*split,10),mark,float:(mark-.172)*10/.308,dial:read(dial,10),
         clearance:meniscus-float.position.y-.027,glassX:float.position.x,dialX:dial.parent.position.x};
     });
   }
   const bank=rig.getObjectByName('station-4');
   for(const q of [...new Set([0,5,10,12,18,22,36,50,...[.47,.32,.21].flatMap(f=>[2.5/f,5/f,7.5/f,10/f])])]){
     bank.userData.litresPerMinute=q;
     animateStations(2.92,3,1,2.92);
     store.push(...flow(bank));
   }
   const {scene,pose}=makeWorkshop(new PerspectiveCamera(62,1.6,.035,45),false,{stills:true});
   const p=scene.getObjectByName('station-7'),f=scene.getObjectByName('station-4'),line=driveLine(scene);
   const valve=p.getObjectByName('Isolator · handwheel'),spindle=p.getObjectByName('Isolator · rising stem');
   const drive=gripOf(valve).hub;
   let time=0;
   for(let i=0;i<90;i++)pose(6,1,time+=1/60);
   drive.grab();
   for(const op of [1,.75,.5,.25,0,.5,1]){
     drive.turn(2.21*(1-op));pose(6,1,time+=1/60);
     const q=p.userData.litresPerMinute,head=p.userData.pumpHeadPa;
     const measured=[30,600,30].map((max,i)=>read(needle(p,i),max));
     pressure.push({op,q,head,angle:valve.rotation.z,stem:spindle.position.y,measured,expected:[q,head*(1-.91*op*op),q*op]});
   }
   drive.release();
   for(let i=0;i<260;i++){
     if(i===100)line.brake(scene.getObjectByName('station-8'));
     pose(3,1,time+=1/60);
     if(!(i%8))actual.push({time,line:line.state(),pump:p.userData.litresPerMinute,bank:flow(f)});
   }
   return {store,pressure,actual};
 });
 await json(out+'/meters.json',report);
 const samples=[...report.store,...report.actual.flatMap(r=>r.bank)];
 const peak=Math.max(...samples.map(s=>Math.max(Math.abs(s.float-s.expected),Math.abs(s.dial-s.expected))));
 const space=Math.min(...samples.map(s=>s.clearance));
 const diff=Math.max(...report.pressure.flatMap(p=>p.measured.map((v,i)=>Math.abs(v-p.expected[i]))));
 console.log({samples:samples.length,maxFlowError:peak,minClearance:space,maxPressureError:diff});
 console.table(report.pressure.map(p=>({opening:p.op,...p.measured})));
 assert.deepEqual(errors,[]);assert(peak<1e-6&&diff<1e-6&&space>0);
 for(let i=1;i<3;i++)assert(samples[i].glassX>samples[i-1].glassX&&samples[i].dialX>samples[i-1].dialX);
 assert(report.actual.some(r=>r.line==='stopped'&&r.bank[0].q>1&&r.pump>1));
 assert(report.pressure.every(p=>Math.abs(p.stem-(.581-.056*p.op))<1e-6));
}finally{await browser.close()}
