import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome'});
const out=process.env.REVIEW_DIR??'art/review/shift';
await mkdir(out,{recursive:true});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const stats=await page.evaluate(async()=>{
    const {PerspectiveCamera,DirectionalLight,Vector3,Color,Box3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const camera=new PerspectiveCamera(34,.62,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,await loadWorkerAsset());
    scene.background=new Color(0x393c40);
    scene.getObjectByName('goggles').visible=false;
    const ids=[9,7,1,2,4,5];
    const workers=ids.map(i=>scene.getObjectByName('station-'+(i+1)).getObjectByName('rigged-mechanic'));
    for(const child of scene.children)child.visible=false;
    const key=new DirectionalLight(0xfff1dd,2.4),fill=new DirectionalLight(0xbcdcff,1.85);
    scene.add(key,key.target,fill,fill.target);
    const output=makeRenderer(false);
    output.resize(496,800);
    const contact=document.createElement('canvas');contact.width=496*6;contact.height=800;
    const ctx=contact.getContext('2d');
    const stats=[];
    window.take=(angle)=>{
      for(const [k,worker] of workers.entries()){
        const station=worker.parent;
        for(const child of station.children)child.visible=child===worker;
        station.visible=true;
        pose(ids[k],1,1.76);
        const target=worker.getWorldPosition(new Vector3());target.y+=1;
        const at=(x,y,z)=>worker.localToWorld(new Vector3(x/worker.scale.x,y/worker.scale.y,z/worker.scale.z));
        camera.position.copy(at(Math.sin(angle)*3.61,1.29,Math.cos(angle)*3.61));
        camera.lookAt(target);
        camera.userData.focusDistance=3.6;
        key.position.copy(at(-2,3.2,2.25));key.target.position.copy(target);
        fill.position.copy(at(1.8,2.55,-2.4));fill.target.position.copy(target);
        output.draw(scene,camera);
        ctx.drawImage(output.canvas,k*496,0,496,800);
        if(!angle){
          const row={id:ids[k],bones:0,triangles:0,skin:0,coat:0};
          worker.traverse(o=>{
            if(o.isBone)row.bones++;
            if(!o.isMesh)return;
            const faces=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
            row.triangles+=faces;
            if(o.material.name==='Skin')row.skin=faces;
            if(Array.isArray(o.material))row.coat=faces;
          });
          stats.push(row);
        }
        station.visible=false;
      }
      return contact.toDataURL('image/jpeg',.95).split(',')[1];
    };
    window.stats=stats;
  });
  for(const [i,a] of [0,1.25,2.84,-.68].entries()){
    const frame=await page.evaluate(a=>window.take(a),a);
    await writeFile(out+'/figure-'+i+'.jpg',Buffer.from(frame,'base64'));
  }
  console.table(await page.evaluate(()=>window.stats));
  if(errors.length)throw Error(errors[0]);
}finally{await browser.close()}
