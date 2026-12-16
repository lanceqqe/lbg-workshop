import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { once } from 'node:events';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1458, height: 820 } });
  page.on('pageerror', err => console.error(err));
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off',{waitUntil:'networkidle'});
  await page.evaluate(async dual => {
    const { PerspectiveCamera, Vector3 } = await import('/node_modules/.vite/deps/three.js');
    const { makeWorkshop } = await import('/tools/character-study.ts');
    const { loadWorkerAsset } = await import('/src/workshop/worker-rig.ts');
    const { makeRenderer } = await import('/src/render/three.ts');
    const camera = new PerspectiveCamera(62, 1458/820, .035, 45);
    camera.setViewOffset(1458,820,-.2*1458,0,1458,820);
    const workshop = makeWorkshop(camera, false, await loadWorkerAsset());
    workshop.placards.layout(camera,1458,820);
    const renderer = makeRenderer(false);
    renderer.resize(dual?800:1152,dual?500:720);
    const pair=document.createElement('canvas'); pair.width=1600; pair.height=500;
    const ctx=pair.getContext('2d');
    const {scene}=workshop;
    scene.getObjectByName('goggles').visible=false;
    window.capture = ([index,time]) => {
      if(dual){
        camera.fov=62;
        camera.setViewOffset(800,500,-160,0,800,500);
        scene.getObjectByName('goggles').visible=true;
        workshop.pose(index===9?8:index,1,time);
        renderer.draw(scene,camera);
        ctx.drawImage(renderer.canvas,0,0,800,500);
        scene.getObjectByName('goggles').visible=false;
      }else workshop.pose(index,1,time);
      camera.clearViewOffset();
      camera.aspect=1.6;
      camera.fov=39;
      camera.updateProjectionMatrix();
      const station=scene.getObjectByName('station-'+(index+1));
      const local=(x,y,z)=>station.localToWorld(new Vector3(x,y,z));
      const side=index%2?1:-1;
      camera.position.copy(local(index===7?-.94:side*.48,2.28,2.2));
      camera.lookAt(local(-side*.09,1.48,0));
      if(dual){
        camera.position.copy(local(index===7?-.07:side*.34,1.91,index===7?-1.11:2.05));
        camera.lookAt(local(index===7?-.61:-side*.34,1.44,index===7?-.37:0));
        renderer.draw(scene,camera);
        ctx.drawImage(renderer.canvas,800,0,800,500);
        return pair.toDataURL('image/jpeg',.93);
      }
      renderer.draw(scene,camera);
      return renderer.canvas.toDataURL('image/jpeg',.95);
    };
  },process.argv.includes('--pair'));
  const video=process.argv.includes('--video');
  for(const [index,period] of [[9,5.6],[7,4.1],[1,3.45],[2,7.8],[4,2.8]]) {
    if(process.env.TRADE && Number(process.env.TRADE)!==index)continue;
    const frames=Math.round(period*24);
    for(let frame=0;frame<(video?frames*Number(process.env.CYCLES??2):1);frame++){
      const t=(2+Number(process.env.START_CYCLE??0)-index*.173+(video?frame/frames:.56))*period;
      const data=await page.evaluate(args=>window.capture(args),[index,t]);
      const buffer=Buffer.from(data.split(',')[1],'base64');
      if(!video)await writeFile((process.env.REVIEW_DIR??'/tmp')+'/production-'+index+'.jpg',buffer);
      else if(!process.stdout.write(buffer))await once(process.stdout,'drain');
    }
  }
} finally {
  await browser.close();
}
