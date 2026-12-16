import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const all=[];
for(const profile of [true,false]){
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const results=await page.evaluate(async lite=>{
    const {PerspectiveCamera,MathUtils}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/src/workshop/workshop.ts');
    const {setWorkshopLens}=await import('/src/workshop/views.ts');
    const results=[];
    {
      const camera=new PerspectiveCamera(62,1,.035,45);
      const {scene,pose,placards}=makeWorkshop(camera,lite);
      const nodes=[camera,scene.getObjectByName('goggles'),...Array.from({length:10},(_,i)=>
        [scene.getObjectByName('lens-'+String(i+1).padStart(2,'0')),scene.getObjectByName('placard-'+(i+1))]).flat()];
      for(const [w,h] of (lite?[[320,680],[390,844]]:[[1024,768],[1440,900]])){
        setWorkshopLens(camera,w,h);
        placards.layout(camera,w,h);
        const sample=(n,time)=>{
          pose(n/20,1,time,false);
          scene.updateMatrixWorld(true);
          return JSON.stringify([nodes.map(node=>[node.visible,...node.matrixWorld.elements]),placards.project(camera,w,h)]);
        };
        const forward=Array.from({length:181},(_,n)=>sample(n,n/24));
        let mismatches=0;
        for(let n=180;n>=0;n--){
          if(n%20===10) sample(n,12);
          if(sample(n,23-n/24)!==forward[n]) mismatches++;
        }
        results.push({w,h,lite,mismatches});
      }
    }
    return results;
  },profile);
  all.push(...results);
  assert(results.every(r=>!r.mismatches));
}finally{await browser.close()}
}
console.table(all);
assert.equal(all.length,4);
