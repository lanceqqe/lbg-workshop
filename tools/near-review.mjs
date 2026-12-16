import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
const browser=await chromium.launch({channel:'chrome'});
const out=process.env.REVIEW_DIR??'art/review/shift';
await mkdir(out,{recursive:true});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.evaluate(async name=>{
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const camera=new PerspectiveCamera(46,1,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,await loadWorkerAsset());
    const render=makeRenderer(false);
    render.resize(960,960);
    const id=name==='flow'||name==='lathe'?8:5;
    const station=scene.getObjectByName('station-'+(id+1));
    const worker=station.getObjectByName('rigged-mechanic');
    const target=new Vector3();
    window.take=(t)=>{
      pose(id,1,t,false,0,0,1);
      scene.getObjectByName('goggles').visible=false;
      if(name!=='work'){
        if(name==='flow'){
          const pipe=scene.getObjectByName('Amber feed');
          target.set(1.41,1.84,1.02);
          camera.position.copy(pipe.localToWorld(new Vector3(1.52,1.87,1.77)));
          pipe.localToWorld(target);
        }else{
          const [x,y,z,dx,dy,dz]=name==='boot'?[0,.20,.04,-.45,.24,.88]:
            name==='lathe'?[0,1.42,0,.78,1.83,1.27]:[-.105,1.438,.226,-.89,1.73,.68];
          const item=name==='lathe'?station:worker;
          camera.position.copy(item.localToWorld(new Vector3(dx,dy,dz)));
          item.localToWorld(target.set(x,y,z));
        }
        camera.lookAt(target);
        camera.userData.focusDistance=target.distanceTo(camera.position);
      }
      render.draw(scene,camera,1);
      return render.canvas.toDataURL('image/jpeg',.96).split(',')[1];
    };
  },process.argv[2]);
  const video=process.argv.includes('--video');
  for(const [i,t] of (video?Array.from({length:180},(_,i)=>i/24):[.35,1.45,2.75,3.2]).entries()){
    const frame=Buffer.from(await page.evaluate(t=>window.take(t),t),'base64');
    if(errors.length)throw Error(errors[0]);
    if(video){if(!process.stdout.write(frame))await once(process.stdout,'drain')}
    else await writeFile(out+'/'+process.argv[2]+'-'+i+'.jpg',frame);
  }
}finally{await browser.close()}
