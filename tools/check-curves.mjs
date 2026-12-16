// Look for impulses between rendered frames, with contacts and free motion
// counted separately. Positions come from the evaluated WebGL skeleton.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const env=process.env;
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const results=await page.evaluate(async({fps,roles,seed})=>{
    const {Group,MeshStandardMaterial,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {loadWorkerAsset,makeRiggedWorkerFactory}=await import('/src/workshop/worker-rig.ts');
    const {makeBenchMechanism}=await import('/tools/character-study.ts');
    const {makeWorkSignBench}=await import('/src/workshop/work-sign.ts');
    const {serviceWalk}=await import('/src/workshop/service-walk.ts');
    const {startShift}=await import('/tools/pose-session.ts');
    startShift(seed);
    const factory=makeRiggedWorkerFactory(await loadWorkerAsset());
    const results={};
    const round=n=>+n.toFixed(3);
    const track=(name,speed,acc,jerk,tag)=>{
      const r=results[name]??={speed:0,acc:0,jerk:0,values:[],changes:[]};
      if(speed>r.speed){r.speed=round(speed);r.peakSpeed=tag}
      if(acc>r.acc){r.acc=round(acc);r.peakAcc=tag}
      if(jerk>r.jerk){r.jerk=round(jerk);r.peakJerk=tag}
      r.values.push(acc);r.changes.push(jerk);
    };
    for(const id of roles){
      const o=new Group();
      const machine=id===5?undefined:makeBenchMechanism(o,id,false);
      if(!machine)makeWorkSignBench(o,new MeshStandardMaterial());
      const {start,end,route}=serviceWalk(id,0).task.visit;
      const run=factory(o,...route.job.home,route.heading,id===5?3:id%3,machine);
      const worker=o.getObjectByName('rigged-mechanic');
      const nodes=['head','pelvis','chest',...['l','r'].flatMap(s=>['hand','forearm','shin','foot'].map(j=>s+'_'+j))].map(name=>{
        const bone=worker.getObjectByName(name);
        return {bone,name,prev:new Vector3(),velocity:new Vector3(),accel:new Vector3()};
      });
      const p=new Vector3(),d=new Vector3(),a=new Vector3();
      const first=Math.floor((start-.55)*fps);
      for(let f=first;f<=(end+.55)*fps;f++){
        if(f%420===0)await new Promise(r=>setTimeout(r,0));
        const t=f/fps;
        machine?.animate(t);run(t);worker.updateWorldMatrix(true,true);
        const w=serviceWalk(id,t);
        const kind=w.walking>.8?'step':w.swingWeight>.06?'turn':'work';
        for(const row of nodes){
          const {bone,name,prev,velocity,accel}=row;
          // A marker above the eyes includes the head turn in the measurement.
          p.setFromMatrixPosition(bone.matrixWorld);
          if(name==='head')p.set(0,.1,.124).applyMatrix4(bone.matrixWorld);
          d.subVectors(p,prev).multiplyScalar(fps);
          a.subVectors(d,velocity).multiplyScalar(fps);
          if(f>first+2)track(kind+' '+name.split('_').at(-1),d.length(),a.length(),a.distanceTo(accel)*fps,
            id+' '+round(t)+' '+name);
          prev.copy(p);velocity.copy(d);accel.copy(a);
        }
      }
    }
    const p95=values=>round(values.sort((a,b)=>a-b)[Math.floor(.95*values.length)]);
    return Object.entries(results).map(([name,{values,changes,...r}])=>({name,...r,p95:p95(values),jerk95:p95(changes)}));
  },{fps:+(env.FPS??120),roles:(env.ROLES??'1,2,4,5,7,9').split(',').map(Number),seed:+(env.SHIFT??0)});
  if(process.argv.includes('--json'))console.log(JSON.stringify(results));
  else console.table(results);
  for(const row of results)assert(Number.isFinite(row.jerk95));
}finally{await browser.close()}
