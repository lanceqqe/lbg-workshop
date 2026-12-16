import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const shots=await page.evaluate(async()=>{
    const {PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/src/workshop/workshop.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const {radial}=await import('/src/workshop/views.ts');
    const camera=new PerspectiveCamera(48,1.6,.035,45);
    const {scene,pose}=makeWorkshop(camera,false);
    const renderer=makeRenderer(false);
    renderer.resize(1280,800);
    pose(5,1,1.45);
    scene.getObjectByName('goggles').visible=false;
    const photos={};
    for(const [name,degrees,distance,height,aim,bearing,y,fov] of [
      ['cabinet',117,5.59,2.84,8.05,120,2.28,49],
      ['crown',-33,3.75,7.14,0,0,6.65,45],
      ['engine',-16,8.02,4.56,0,0,4.17,59],
      ['regulator',116,5.85,2.8,7.87,112,2.44,54],
    ]){
      camera.position.copy(radial(degrees*Math.PI/180,distance,height));
      camera.lookAt(radial(bearing*Math.PI/180,aim,y));
      camera.fov=fov; camera.updateProjectionMatrix();
      renderer.draw(scene,camera);
      photos[name]=renderer.canvas.toDataURL('image/jpeg',.96).split(',')[1];
    }
    return photos;
  });
  for(const [name,data] of Object.entries(shots))
    await writeFile('art/review/orrery/'+name+'.jpg',Buffer.from(data,'base64'));
}finally{await browser.close()}
