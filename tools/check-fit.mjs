import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const result=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3,Quaternion}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const station=scene.getObjectByName('station-6');
    const v=o=>o.getWorldPosition(new Vector3());
    const stats={};
    function measure(name,value){
      const r=stats[name]??=[Infinity,-Infinity];
      r[0]=Math.min(value,r[0]);r[1]=Math.max(value,r[1]);
    }
    let previous;
    for(let n=0;n<=350;n++){
      pose(5,1,n/24);
      station.updateWorldMatrix(true,true);
      const head=station.getObjectByName('head').getWorldQuaternion(new Quaternion());
      if(previous)measure('head degrees/frame',head.angleTo(previous)*180/Math.PI);
      previous=head;
      for(const side of ['r','l']){
        const joint=name=>station.getObjectByName(side+'_'+name);
        const tool=station.getObjectByName(side==='r'?'Ratchet screwdriver':'Governor · clamp');
        const palm=v(tool).sub(v(joint('hand')));
        const forearm=v(joint('hand')).sub(v(joint('forearm')));
        const local=forearm.clone().applyQuaternion(tool.getWorldQuaternion(new Quaternion()).invert());
        measure(side+' bend',palm.angleTo(forearm)*180/Math.PI);
        measure(side+' yaw',Math.atan2(-local.z,local.x)*180/Math.PI);
        measure(side+' pitch',Math.asin(local.y/local.length())*180/Math.PI);
        measure(side+' miss mm',v(joint('hand')).distanceTo(v(station.getObjectByName(side+' wrist target')))*1000);
      }
    }
    scene.updateMatrixWorld(true);
    const seen=new Set();
    scene.traverse(o=>{
      if(!o.isSkinnedMesh||!Array.isArray(o.material))return;
      for(const side of ['r','l']){
        const foot=o.skeleton.bones.find(b=>b.name===side+'_foot');
        const last=foot.getObjectByName('Welted boot');
        const p=new Vector3(),bind=o.geometry.attributes.position;
        // During a crossover the opposite shin can be less than 10 cm
        // away. Assign each cut by its bind side, then measure the whole
        // posed hem, even if a vertex is far outside its own boot.
        const sign=side==='r'?-1:1;
        let underCollar=0;
        for(const i of new Set(o.geometry.index.array)){
          if(sign*bind.getX(i)<=0)continue;
          o.getVertexPosition(i,p);last.worldToLocal(o.localToWorld(p));
          if(p.y>.23)continue;
          const key=Math.floor(p.y*100)*10;
          measure(key+'mm hem x',p.x*1000);measure(key+'mm hem z',p.z*1000);
          if(p.y<=.158){
            underCollar++;
            measure(side+' hem ratio',Math.hypot(p.x/.056,(p.z-.009)/.07));
          }
        }
        if(!underCollar)throw Error('Missing tucked hem for '+side);
      }
      seen.add(o.id);
    });
    return {count:seen.size,stats:Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,v.map(f=>+f.toFixed(3))]))};
  });
  console.table(result.stats);
  assert.equal(result.count,6);
  assert(result.stats['head degrees/frame'][1]<4);
  for(const s of ['r','l'])assert(result.stats[s+' hem ratio'][1]<.95 && result.stats[s+' bend'][1]<32 && result.stats[s+' miss mm'][1]<1);
}finally{await browser.close()}
