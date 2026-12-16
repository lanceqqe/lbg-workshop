// Inspect the rendered heel and toe, including the roll between flat contacts.
// The ankle itself travels several centimetres around a planted toe.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const {PORT='5173',SHIFTS='0',FPS='60',PHYSICS='on'}=process.env;
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:'+PORT+'/?graphics=off&physics='+PHYSICS);
  const rows=await page.evaluate(async({fps,seeds})=>{
    const {Group,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeBenchMechanism}=await import('/tools/character-study.ts');
    const {makeRiggedWorkerFactory,loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {assignment,startShift,serviceWalk}=await import('/tools/pose-session.ts');
    const make=makeRiggedWorkerFactory(await loadWorkerAsset());
    const results=[];
    for(const id of [1,2,4,5,7,9]){
      const bay=new Group(),machine=id===5?undefined:makeBenchMechanism(bay,id,false);
      const {job,heading}=assignment(id,0).visit.route;
      const pose=make(bay,...job.home,heading,id===5?3:id%3,machine);
      const worker=bay.getObjectByName('rigged-mechanic');
      const legs=['l','r'].map(prefix=>{
        const sole=worker.getObjectByName(prefix+'_foot').getObjectByName('Outsole');
        const positions=sole.geometry.attributes.position;
        const base=Array.from({length:positions.count},(_,i)=>new Vector3().fromBufferAttribute(positions,i))
          .filter(p=>Math.abs(p.y)<1e-6).sort((a,b)=>a.z-b.z);
        const edges=[base[0],base.at(-1)].map(p=>({p,lock:null}));
        return {sole,edges,wrist:worker.getObjectByName(prefix+'_hand')};
      });
      for(const seed of seeds){
        startShift(seed);
        const {visit}=assignment(id,0);
        const point=new Vector3(),arms=[[],[]],steps=new Map();
        let slide=0,floor=0,air=0,contacts=0,frames=0;
        for(let i=0;i<=(visit.end-visit.start+.4)*fps;i++){
          const time=visit.start-.2+i/fps;
          const w=serviceWalk(id,time);
          machine?.animate(time);
          pose(time);
          const straight=w.walking>.8;
          const key=(w.returning?'back':'out')+Math.floor(w.steps.beat);
          let support=Infinity;
          for(const [j,{sole,edges,wrist}] of legs.entries()){
            sole.updateWorldMatrix(true,false);
            let low=Infinity;
            for(const edge of edges){
              point.copy(edge.p).applyMatrix4(sole.matrixWorld);
              low=Math.min(low,point.y);
              if(Math.abs(point.y)<1e-6){
                if(!edge.lock){edge.lock=point.clone();contacts++;}
                slide=Math.max(slide,edge.lock.distanceTo(point));
              }else edge.lock=null;
            }
            floor=Math.min(floor,low);
            support=Math.min(support,low);
            if(straight){
              arms[j].push(worker.worldToLocal(wrist.getWorldPosition(point)).z*worker.scale.z);
              steps.set(key,Math.max(steps.get(key)??0,low));
            }
          }
          air=Math.max(air,support);
          frames++;
        }
        const mm=x=>+(x*1000).toFixed(4);
        const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
        const range=a=>mm(Math.max(...a)-Math.min(...a));
        results.push({id,seed,frames,contacts,slideMM:mm(slide),floorMM:mm(floor),airMM:mm(air),
          liftMM:mm(mean([...steps.values()])),leftMM:range(arms[0]),rightMM:range(arms[1])});
      }
    }
    return results;
  },{fps:+FPS,seeds:SHIFTS.split(',').map(Number)});
  if(process.argv.includes('--json'))console.log(JSON.stringify(rows));
  else console.table(rows);
  for(const row of rows){
    assert(row.contacts>12&&row.liftMM>18,'Incomplete walk '+row.id);
    assert(row.slideMM<1&&row.floorMM>-.1&&row.airMM<.1,'Foot contact '+row.id);
  }
} finally { await browser.close(); }
