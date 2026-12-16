// Neighbouring tables live under different transforms. Measure the actual
// clearance against their rendered fixtures and contact during the test stroke.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const results=await page.evaluate(async seed=>{
    const {Matrix4,Vector3,PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {surface,intersection}=await import('/tools/mesh-contact.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {assignment,startShift}=await import('/tools/pose-session.ts');
    startShift(seed);
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const station=i=>scene.getObjectByName('station-'+(i+1));
    const v=new Vector3(),m=new Matrix4();
    const mm=v=>v.toArray().map(x=>Math.round(x*1000));
    const label=o=>{
      const names=[o.material.color.getHexString()];
      for(let n=o;n;n=n.parent)if(n.name)names.unshift(n.name);
      return names.join('/');
    };
    const fixtures=group=>{
      const list=[];
      group.traverse(mesh=>{
        if(!mesh.isMesh||mesh.material.transparent)return;
        for(let n=mesh;n;n=n.parent)if(n.name==='rigged-mechanic')return;
        list.push({...surface(mesh,group),label:label(mesh)});
      });
      return list;
    };
    const rows=[];
    for(const id of [1,2,4,5,7,9]){
      const {visit}=assignment(id,0);
      const bay=station(id),desk=station(visit.route.job.desk);
      const handle=bay.getObjectByName('Inspection grip '+id),test=handle.parent.parent;
      const worker=bay.getObjectByName('rigged-mechanic');
      const pad=id===5?worker.getObjectByName('r fitted glove').getObjectByName('Fitted leather')
        :worker.getObjectByName('Feed grip').getObjectByName('Palm leather');
      const pointer=desk.getObjectByName('Test reading '+id);
      const parts=fixtures(test),obstacles=fixtures(desk),contacts={};
      const {duration,dwell,departure,route,start}=visit;
      let stroke=0,light=0,held=0,palm=0,penetration=0;
      for(let frame=0;frame<=Math.ceil(24*dwell);frame++){
        pose(id,1,start+duration*(departure+route.out.length+frame/24));
        bay.updateWorldMatrix(true,true);
        desk.updateWorldMatrix(true,true);
        const travel=Math.max(Math.abs(handle.rotation.y),handle.parent.position.length());
        stroke=Math.max(stroke,travel);
        if(pointer)light=Math.max(light,Math.abs(1.38-pointer.rotation.z));
        if(travel>.00001){
          m.copy(handle.matrixWorld).invert().multiply(pad.matrixWorld);
          let gap=Infinity;
          for(let k=0;k<pad.geometry.attributes.position.count;k++){
            if(id===5&&pad.geometry.attributes.digit.getX(k)!==2)continue;
            pad.getVertexPosition(k,v).applyMatrix4(m);
            if(id===5?Math.abs(v.y)<.05:Math.abs(v.x)<.074)
              gap=Math.min(gap,id===5?Math.hypot(v.x,v.z)-.026:Math.hypot(v.y,v.z)-.021);
          }
          held++;
          palm=Math.max(palm,1000*gap);
          penetration=Math.max(penetration,-1000*gap);
        }
        for(const o of obstacles)o.update();
        for(const part of parts){
          part.update();
          for(const o of obstacles){
            if(!part.bounds.intersectsBox(o.bounds))continue;
            const key=part.label+' / '+o.label;
            if(contacts[key])continue;
            const hit=intersection(o,part);
            if(hit)contacts[key]=mm(desk.worldToLocal(hit));
          }
        }
      }
      rows.push({id,stroke,light,held,palm,penetration,contacts});
    }
    return rows;
  },+(process.env.SHIFT??0));
  console.log(JSON.stringify(results,null,2));
  if(!process.argv.includes('--report'))for(const row of results){
    assert(row.held>=9&&row.stroke>.04&&row.palm<1&&row.penetration<.02,'Grip '+row.id);
    if([4,5].includes(row.id))assert(row.light>1,'Inactive pointer '+row.id);
    assert.deepEqual(row.contacts,{});
  }
}finally{await browser.close()}
