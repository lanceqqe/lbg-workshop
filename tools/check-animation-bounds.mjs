// A garment may leave its original bind-pose bound when the worker bends.
// Check skinned vertices and simulated cloth in their own culling space.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const result=await page.evaluate(async({seed,steps})=>{
    const {Vector3,PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {assignment,startShift}=await import('/tools/pose-session.ts');
    startShift(seed);
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const v=new Vector3(),worst={};
    let frames=0,vertices=0;
    for(const id of [1,2,4,5,7,9]){
      const rig=scene.getObjectByName('station-'+(id+1)).getObjectByName('rigged-mechanic');
      const meshes=[];
      rig.traverse(o=>{
        if(o.isSkinnedMesh||o.parent?.name==='Suspended apron panel'||
          ['Tailored sleeve','Sleeve welts and reinforcement','Wool nap','Suspended apron panel'].includes(o.name))meshes.push(o);
      });
      if(!meshes.some(m=>m.isSkinnedMesh))throw Error('Missing rig '+id);
      const {visit}=assignment(id,0);
      for(let j=0;j<=steps;j++){
        const t=j<steps*.2?j*visit.start/(steps*.2):
          visit.start+(visit.end-visit.start)*(j/steps-.2)/.8;
        pose(id,1,t);
        // SkinnedMesh updates the inverse bind transform on updateMatrixWorld,
        // the method called by the renderer when it draws the scene.
        scene.updateMatrixWorld(true);
        frames++;
        for(const m of meshes){
          const sphere=m.isSkinnedMesh?m.boundingSphere:m.geometry.boundingSphere;
          if(!m.frustumCulled||!sphere)throw Error('Missing bound '+m.name);
          const count=m.geometry.attributes.position.count;
          let d=0;
          for(let k=0;k<count;k++){
            m.getVertexPosition(k,v);
            d=Math.max(d,v.distanceToSquared(sphere.center));
          }
          const margin=sphere.radius-Math.sqrt(d);
          if(!Number.isFinite(margin))throw Error('Invalid pose '+m.name+' at '+t);
          vertices+=count;
          if(!worst[m.name]||margin<worst[m.name].margin)worst[m.name]={id,t,margin};
        }
      }
    }
    return {frames,vertices,worst};
  },{seed:Number(process.env.SHIFT??0),steps:Number(process.env.STEPS??80)});
  console.log(result);
  for(const [name,row] of Object.entries(result.worst))assert(row.margin>=0,name+' outside animation bound');
}finally{await browser.close()}
