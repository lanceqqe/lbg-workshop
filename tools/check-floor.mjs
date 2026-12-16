import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const chrome=await chromium.launch({channel:'chrome'});
try{
  const page=await chrome.newPage({viewport:{width:1440,height:900}});
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const result=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3,Matrix4}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {towerCenter,terraces}=await import('/src/workshop/views.ts');
    const {stairBearings}=await import('/src/workshop/tower.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const point=new Vector3(), local=new Matrix4(), problems=new Set();
    const benches=Array.from({length:10},(_,id)=>{
      const station=scene.getObjectByName('station-'+(id+1));
      const slab=station.getObjectByName('Worktop '+id);
      slab.geometry.computeBoundingBox();
      const bounds=slab.geometry.boundingBox;
      const worker=station.getObjectByName('rigged-mechanic');
      const parts=[];
      worker?.traverse(o=>{
        if(o.isSkinnedMesh||['Outsole','Suspended apron panel','Tailored sleeve'].includes(o.name)){
          if(o.material.name==='Skin')return;
          const vertices=o.geometry.index?Array.from(new Set(o.geometry.index.array)):Array.from({length:o.geometry.attributes.position.count},(_,i)=>i);
          parts.push([o,vertices]);
        }
      });
      return {station,id,slab,bounds,parts,worker,minimum:1};
    });
    pose(8,1,0);
    scene.updateMatrixWorld(true);
    // Sample the entire perimeter, including corners of adjacent benches.
    for(const {id,station,slab,bounds:b} of benches){
      for(let n=0;n<=128;n++)for(const s of [0,1])for(const flip of [0,1]){
        point.set(b.min.x+(b.max.x-b.min.x)*(flip?s:n/128),0,b.min.z+(b.max.z-b.min.z)*(flip?n/128:s));
        point.applyMatrix4(slab.matrixWorld);
        const r=Math.hypot(point.x,point.z-towerCenter.z);
        const a=Math.atan2(point.x,point.z-towerCenter.z);
        const tier=terraces.findIndex(t=>Math.abs(t.floor-station.position.y)<.001);
        const outer=terraces[tier].outer;
        if(r>outer||r<Math.max(2.2,terraces[tier].inner))problems.add('bench '+id+' outside floor');
        if(r>outer-1.13&&stairBearings[tier+1].some(axis=>Math.cos(a-axis)>Math.cos(.79/(outer-.54))))problems.add('bench '+id+' on steps');
        for(const other of benches)if(other.id!==id&&other.station.position.y===station.position.y){
          const p=other.slab.worldToLocal(point.clone());
          if(other.bounds.containsPoint(p))problems.add('overlapping desks '+id+' and '+other.id);
        }
      }
    }
    for(let i=0;i<=348;i++){
      // Keep cloth and hair integrated between geometric samples.
      // A single step of 1/6 s would reset the cloth on every sample.
      for(let f=Math.max(0,4*i-3);f<=4*i;f++)pose(8,1,f/24);
      for(const row of benches){
        if(!row.parts.length)continue;
        // Refresh the inverse bind matrices exactly as the renderer does.
        // The old world transform is invalid after a trip to another bay.
        row.station.updateMatrixWorld(true);
        for(const bench of benches){
          if(bench.station.position.y!==row.station.position.y)continue;
          const centre=bench.slab.worldToLocal(row.worker.getWorldPosition(point));
          if(bench.bounds.distanceToPoint(centre)>1.45)continue;
          for(const [mesh,vertices] of row.parts){
            local.copy(bench.slab.matrixWorld).invert().multiply(mesh.matrixWorld);
            const b=bench.bounds;
            for(const j of vertices){
              mesh.getVertexPosition(j,point).applyMatrix4(local);
              const gap=Math.max(b.min.x-point.x,point.x-b.max.x,b.min.y-point.y,point.y-b.max.y,b.min.z-point.z,point.z-b.max.z);
              row.minimum=Math.min(row.minimum,gap);
              if(gap<-.001)problems.add(row.id+' '+mesh.name+' through worktop '+bench.id);
            }
          }
        }
      }
    }
    return {gapsMM:benches.filter(b=>b.parts.length).map(b=>[b.id,Math.round(b.minimum*1000)]),problems:[...problems]};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.problems,[]);
}finally{await chrome.close()}
