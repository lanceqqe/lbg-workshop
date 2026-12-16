import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const ids=(process.env.ROLES??'9,7,1,2,4,5').split(',').map(Number);
  const result=await page.evaluate(async({ids,seed})=>{
    const {PerspectiveCamera,Vector3,Quaternion}=await import('/node_modules/.vite/deps/three.js');
    const {surface,intersection}=await import('/tools/mesh-contact.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {serviceWalk,startShift}=await import('/tools/pose-session.ts');
    startShift(seed);
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const pos=node=>node.getWorldPosition(new Vector3());
    const sign=x=>Math.round(x*10)/10;
    const table=[];
    const areas=ids.map(id=>{
      const station=scene.getObjectByName('station-'+(id+1)),worker=station.getObjectByName('rigged-mechanic');
      const obstacles=[];
      station.traverse(mesh=>{
        if(!mesh.isMesh||mesh.material.transparent)return;
        for(let o=mesh;o;o=o.parent)if(o===worker)return;
        const label=mesh.name||[mesh.parent.name,mesh.geometry.type,obstacles.length].join('/');
        obstacles.push({...surface(mesh,station),label});
      });
      const limbs=['r','l'].map(side=>{
        const wrist=worker.getObjectByName(side+'_hand'), elbow=wrist.parent,upper=elbow.parent;
        const grip=wrist.children.find(o=>o.name.endsWith('grip')||o.name.endsWith('fitted glove'));
        const sleeve=upper.getObjectByName('Tailored sleeve');
        const surfaces=[];
        grip.traverse(o=>{if(o.isMesh)surfaces.push(surface(o,worker))});
        surfaces.push(surface(sleeve,worker),surface(sleeve.getObjectByName('Sleeve welts and reinforcement'),worker));
        const row={id,arm:grip.name,bend:0,minPitch:180,maxPitch:-180,yaw:0,elbowMin:180,elbowMax:0,carryMin:180,carryMax:0,head:0,contacts:{}};
        table.push(row);
        return {elbow,wrist,upper,grip,sleeve,surfaces,row};
      });
      return {station,worker,limbs,obstacles,head:worker.getObjectByName('head'),prev:new Quaternion()};
    });
    const q=new Quaternion();
    for(let i=0;i<=1392;i++){
      if(i%36===0)await new Promise(resolve=>setTimeout(resolve,0));
      pose(8,1,i/24);
      for(const {station,worker,limbs,obstacles,head,prev} of areas){
        station.updateWorldMatrix(true,true);
        const change=prev.angleTo(head.getWorldQuaternion(q).normalize())*180/Math.PI;
        prev.copy(q);
        // Short contacts with the handle rim can fall between coarse samples.
        const {hands,walking}=serviceWalk(limbs[0].row.id,i/24);
        const check=i%4===0||(Math.max(...hands)>0&&Math.min(...hands)<1);
        if(check)for(const obstacle of obstacles)obstacle.update();
        for(const {elbow,wrist,upper,grip,sleeve,surfaces,row} of limbs){
          const f=pos(wrist).sub(pos(elbow)),p=pos(grip).sub(pos(wrist));
          const bend=pos(upper).sub(pos(elbow)).angleTo(f)*180/Math.PI;
          // A loaded hand needs a reserve of elbow flexion. An unloaded
          // hand should extend past that angle and relax beside the thigh.
          if(grip.userData.held){
            row.bend=Math.max(row.bend,sign(f.angleTo(p)*180/Math.PI));
            row.elbowMax=Math.max(row.elbowMax,sign(bend));
          }
          if(walking>.81){
            row.carryMin=Math.min(row.carryMin,sign(180-bend));
            row.carryMax=Math.max(row.carryMax,sign(180-bend));
          }
          row.elbowMin=Math.min(row.elbowMin,sign(bend));
          const local=f.normalize().applyQuaternion(worker.getWorldQuaternion(q).invert());
          row.minPitch=Math.min(row.minPitch,sign(Math.atan2(local.y,local.z)*180/Math.PI));
          row.maxPitch=Math.max(row.maxPitch,sign(Math.atan2(local.y,local.z)*180/Math.PI));
          row.yaw=Math.max(row.yaw,sign(Math.abs(Math.asin(local.x))*180/Math.PI));
          if(i)row.head=Math.max(row.head,sign(change));
          if(!check)continue;
          for(const sample of surfaces){
            sample.update();
            for(const other of obstacles){
              const hit=intersection(other,sample);
              if(!hit)continue;
              const key=(sample.mesh===sleeve||sample.mesh.parent===sleeve?'sleeve':'hand')+' > '+other.label;
              row.contacts[key]??={time:+(i/24).toFixed(3),atMM:station.worldToLocal(hit).toArray().map(x=>Math.round(x*1000))};
            }
          }
        }
      }
    }
    return table;
  },{ids,seed:Number(process.env.SHIFT??0)});
  console.table(result.map(({contacts,...row})=>row));
  for(const row of result)console.log(row.id,row.arm,JSON.stringify(row.contacts));
  assert.equal(result.length,2*ids.length);
  for(const row of result){
    assert(row.bend<32 && row.head<5 && row.elbowMax>0 && row.elbowMax<144);
    assert(row.carryMin>7 && row.carryMin<36 && row.carryMax>row.carryMin+5 && row.carryMax<66);
    assert.deepEqual(row.contacts,{});
  }
}finally{await browser.close()}
