// Test rendered triangles, including batched trim, not just bounding primitives.
// MeshBVH is a development dependency, never loaded by the scene.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const env=process.env, browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const results=await page.evaluate(async({start,length,fps,ids,seed})=>{
    const {Vector3,PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {surface,intersection}=await import('/tools/mesh-contact.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {startShift}=await import('/tools/pose-session.ts');
    startShift(seed);
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const rows=[],obstacles=[],collisions={};
    const station=i=>scene.getObjectByName('station-'+(i+1));
    const label=(o,root)=>{
      const names=[];
      for(let n=o;n&&n!==root;n=n.parent)if(n.name)names.unshift(n.name);
      return names.join('/')||o.geometry.type;
    };
    for(let i=0;i<10;i++){
      const bay=station(i),worker=bay.getObjectByName('rigged-mechanic');
      bay.traverse(mesh=>{
        if(!mesh.isMesh||mesh.material.transparent||mesh.name==='Steam plume')return;
        for(let o=mesh;o;o=o.parent)if(o===worker)return;
        obstacles.push({...surface(mesh,bay),bay,label:i+' '+label(mesh,bay)+' '+obstacles.length});
      });
      if(!ids.includes(i))continue;
      const parts=[];
      worker.traverse(mesh=>{
        if(!mesh.isMesh||mesh.isSkinnedMesh||mesh.name==='Wool nap')return;
        const path=label(mesh,worker);
        if(!/grip|glove|Tailored sleeve|Vamp|Outsole|Suspended apron|Belt pouch/.test(path))return;
        const name=path.split('/').filter(s=>/upper_arm|Tailored|grip|glove|Vamp|Outsole|apron|Belt pouch/.test(s)).join('/');
        parts.push({...surface(mesh,worker),name});
      });
      rows.push({id:i,worker,parts});
    }
    const p=new Vector3();
    const mm=v=>v.toArray().map(x=>Math.round(x*1000));
    let tests=0;
    for(let frame=0;frame<=length*fps;frame++){
      if(frame%30===0)await new Promise(resolve=>setTimeout(resolve,0));
      const time=start+frame/fps;
      pose(5,1,time);
      for(let i=0;i<10;i++)station(i).updateWorldMatrix(true,true);
      for(const obstacle of obstacles)obstacle.update();
      for(const {id,worker,parts} of rows){
        worker.getWorldPosition(p);p.y+=1.02;
        const near=obstacles.filter(x=>x.bounds.distanceToPoint(p)<1.07);
        for(const part of parts){
          part.update();
          for(const o of near){
            if(!part.bounds.intersectsBox(o.bounds))continue;
            tests++;
            const hit=intersection(o,part);
            if(hit){
              const key=id+' '+part.name+' ↔ '+o.label;
              const contact=collisions[key]??={first:+time.toFixed(3),last:0,count:0,
                atMM:mm(o.bay.worldToLocal(hit)),color:o.mesh.material.color?.getHexString()};
              contact.last=+time.toFixed(3);contact.count++;
            }
          }
        }
      }
    }
    return {fps,length,seed,tests,collisions};
  },{start:+(env.AT??0),length:+(env.LENGTH??58),fps:+(env.FPS??8),ids:(env.ROLES??'1,2,4,5,7,9').split(',').map(Number),seed:+(env.SHIFT??0)});
  console.log(JSON.stringify(results,null,2));
  if(!process.argv.includes('--report'))assert.deepEqual(results.collisions,{});
}finally{await browser.close()}
