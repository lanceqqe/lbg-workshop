import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const report=await page.evaluate(async()=>{
    const {serviceWalk}=await import('/src/workshop/service-walk.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const starts=[[1,8],[2,36.6],[4,19.2],[5,15],[7,22],[9,15.8]];
    const poses=(id,start)=>Array.from({length:22*30},(_,k)=>{
      const w=serviceWalk(id,start+k/30);
      return [w.motion.lean,...w.motion.arms,...w.motion.hands,...w.joints.map(j=>j.upper)];
    });
    const base=starts.map(([id,start])=>poses(id,start));
    await loadWorkerAsset();
    if(document.documentElement.dataset.joints!=='rapier')throw Error('Physics not active');
    return starts.map(([id,start],i)=>{
      const frames=poses(id,start);
      const delta=frames.map((v,k)=>v.map((x,j)=>Math.abs(x-base[i][k][j])));
      const peak=j=>Math.max(...delta.map(x=>x[j]));
      const replay=poses(id,start);
      return {id,lean:peak(0),left:peak(1),right:peak(2),forearm:peak(3),swing:peak(5),
        repeatable:replay.every((v,k)=>v.every((x,j)=>x===frames[k][j]))};
    });
  });
  console.table(report);
  for(const row of report)assert(row.repeatable&&row.lean>.003&&row.left>.01&&row.right>.01&&row.forearm>.001&&row.swing>.01);
}finally{await browser.close()}
