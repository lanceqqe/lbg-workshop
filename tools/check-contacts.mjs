import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const report=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3,Matrix4}=await import('/node_modules/.vite/deps/three.js');
    const {towerCenter,terraces}=await import('/src/workshop/views.ts');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const matrix=new Matrix4(),p=new Vector3();
    const rows=[9,7,1,2,4,5].map(id=>{
      const station=scene.getObjectByName('station-'+(id+1));
      const soles=station.getObjectsByProperty('name','Outsole');
      const hands=station.getObjectsByProperty('name','Palm leather').map(mesh=>{
        const hand=mesh.parent.parent.parent.parent;
        const handle=station.getObjectByName(mesh.parent.parent.parent.name.split(' ')[0]+' handle');
        return {mesh,handle,hand,elbow:hand.parent,prev:[hand.quaternion.clone(),hand.parent.quaternion.clone()]};
      });
      return {id,station,soles,hands,wall:10,palm:0,penetration:0,floor:0,planted:0,lift:0,wrist:0,elbow:0};
    });
    for(let i=0;i<=1392;i++){
      pose(i<384?8:7,1,i/24);
      for(const row of rows){
        row.station.updateWorldMatrix(true,true);
        const free=row.station.getObjectByName('rigged-mechanic').userData.handRelease;
        let support=Infinity;
        const deck=terraces.find(t=>Math.abs(t.floor-row.station.position.y)<.001);
        for(const sole of row.soles){
          matrix.copy(row.station.matrixWorld).invert().multiply(sole.matrixWorld);
          let lowest=Infinity;
          for(let j=0;j<sole.geometry.attributes.position.count;j++){
            lowest=Math.min(lowest,sole.getVertexPosition(j,p).applyMatrix4(matrix).y*1000);
            row.station.localToWorld(p);
            const r=Math.hypot(p.x,p.z-towerCenter.z);
            row.wall=Math.min(row.wall,deck.outer-r,r-deck.inner);
          }
          row.floor=Math.max(row.floor,-lowest);
          row.lift=Math.max(row.lift,lowest);
          support=Math.min(support,Math.abs(lowest));
        }
        row.planted=Math.max(row.planted,support);
        for(const {mesh,handle,hand,elbow,prev} of row.hands){
          matrix.copy(handle.matrixWorld).invert().multiply(mesh.matrixWorld);
          let gap=Infinity;
          for(let k=0;k<mesh.geometry.attributes.position.count;k++){
            mesh.getVertexPosition(k,p).applyMatrix4(matrix);
            if(Math.abs(p.y)<handle.geometry.parameters.height/2)gap=Math.min(gap,Math.hypot(p.x,p.z)-handle.geometry.parameters.radiusTop);
          }
          if(!free){
            row.palm=Math.max(row.palm,Math.abs(gap)*1000);
            row.penetration=Math.max(row.penetration,-gap*1000);
          }
          if(i){
            row.wrist=Math.max(row.wrist,prev[0].angleTo(hand.quaternion)*180/Math.PI);
            row.elbow=Math.max(row.elbow,prev[1].angleTo(elbow.quaternion)*180/Math.PI);
          }
          prev[0].copy(hand.quaternion); prev[1].copy(elbow.quaternion);
        }
      }
    }
    return rows.map(({station,soles,hands,...metrics})=>({...metrics,feet:soles.length,holds:hands.length}));
  });
  console.table(report);
  for(const row of report)assert(row.wall>0&&row.feet===2&&row.holds===(row.id===5?0:2)&&row.palm<=3&&row.floor<1&&row.planted<1&&row.lift>7&&row.lift<51&&row.elbow<15&&row.wrist<15);
}finally{await browser.close()}
