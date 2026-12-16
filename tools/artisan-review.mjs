import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const frames=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const camera=new PerspectiveCamera(42,.8,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,await loadWorkerAsset());
    scene.getObjectByName('goggles').visible=false;
    const output=makeRenderer(false);
    output.resize(640,800);
    // Isolate the station so railings cannot obscure the back of the coat.
    const frames=[];
    for(const id of [1,2]){
      pose(id,1,1.45);
      const station=scene.getObjectByName('station-'+(id+1));
      const worker=station.getObjectByName('rigged-mechanic');
      const machine=station.children.find(o=>o.userData.production);
      // Hide the machine for the costume turntable only.
      machine.visible=false;
      const occluders=scene.children.filter(node=>node!==station && node.isGroup && node.visible);
      occluders.forEach(node=>node.visible=false);
      const target=worker.localToWorld(new Vector3(0,1.37,0));
      for(const a of [0,Math.PI/2,Math.PI]){
        camera.position.copy(worker.localToWorld(new Vector3(1.24*Math.sin(a),1.6,1.24*Math.cos(a))));
        camera.lookAt(target);
        output.draw(scene,camera);
        frames.push(output.canvas.toDataURL('image/jpeg',.94).split(',')[1]);
      }
      machine.visible=true;
      occluders.forEach(node=>node.visible=true);
    }
    return frames;
  });
  for(const [i,data] of frames.entries())await writeFile('/tmp/lbg-artisan-'+i+'.jpg',Buffer.from(data,'base64'));
}finally{await browser.close()}
