// Review the solved Worker bones, including both directions of travel and arbitrary seeks.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const result=await page.evaluate(async()=>{
    const {Vector3,PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {serviceWalk}=await import('/src/workshop/service-walk.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const station=scene.getObjectByName('station-3');
    const worker=station.getObjectByName('rigged-mechanic');
    const sample=t=>{
      pose(2,1,t);
      station.updateWorldMatrix(true,true);
      const world=name=>worker.getObjectByName(name).getWorldPosition(new Vector3());
      return ['l','r'].map(s=>{
        const foot=world(s+'_foot');
        return {
          ankle:station.worldToLocal(foot.clone()),
          leg:worker.worldToLocal(foot),
          knee:worker.worldToLocal(world(s+'_shin')),
          hand:worker.worldToLocal(world(s+'_hand')),
          elbow:worker.worldToLocal(world(s+'_forearm')),
        };
      });
    };
    const plant=[null,null],stride=[],seeks=[];
    let slide=0,kneeChange=0,elbowChange=0,repeatError=0,prev;
    for(let i=0;i<=480;i++){
      const t=36+i/24,walk=serviceWalk(2,t);
      const limbs=sample(t);
      if(i%17===0)seeks.push({t,limbs});
      if(walk.walking>.8)stride.push(limbs);
      for(const [side,limb] of limbs.entries()){
        const foot=side===0?walk.left:walk.right;
        // Only flat contacts. At heel strike and toe off the ankle moves
        // around a stationary edge of the sole.
        if(walk.release===1 && foot.lift<1e-8 && Math.abs(foot.pitch)<1e-8){
          plant[side]??=limb.ankle;
          slide=Math.max(slide,plant[side].distanceTo(limb.ankle));
        }else plant[side]=null;
        if(prev){
          kneeChange=Math.max(kneeChange,limb.knee.distanceTo(prev[side].knee));
          elbowChange=Math.max(elbowChange,limb.elbow.distanceTo(prev[side].elbow));
        }
      }
      prev=limbs;
    }
    for(const {t,limbs} of seeks.reverse()){
      const replay=sample(t);
      for(const [side,limb] of limbs.entries())for(const key of Object.keys(limb)){
        repeatError=Math.max(repeatError,limb[key].distanceTo(replay[side][key]));
      }
    }
    function correlation(a,b){
      const centered=fn=>{
        const x=stride.map(fn),mean=x.reduce((s,v)=>s+v,0)/x.length;
        return x.map(v=>v-mean);
      };
      const x=centered(a),y=centered(b);
      return x.reduce((s,v,i)=>s+v*y[i],0)/(Math.hypot(...x)*Math.hypot(...y));
    }
    return {frames:481,strideFrames:stride.length,slideMM:slide*1000,seekMM:repeatError*1000,
      kneeMM:kneeChange*1000,elbowMM:elbowChange*1000,
      arms:correlation(pair=>pair[0].hand.z,pair=>pair[1].hand.z),
      sameSide:[0,1].map(i=>correlation(pair=>pair[i].hand.z,pair=>pair[i].leg.z))};
  });
  console.log(result);
  assert(result.strideFrames>100 && result.arms<-.7 && result.sameSide.every(v=>v<-.5));
  assert(result.slideMM<1 && result.seekMM<.1);
  assert(result.kneeMM<130 && result.elbowMM<65);
} finally { await browser.close() }
