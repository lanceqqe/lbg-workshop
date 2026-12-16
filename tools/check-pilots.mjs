// Measure the actual fitted jewels after metal finishing and attachment
// of the transport volume. Sample displayed sRGB, not just the closure.
import {chromium} from 'playwright-core';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const folder=process.argv[2]??'/tmp/day-shift-indicators';
await mkdir(folder,{recursive:true});
const errors=[],records=[];
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try {
 const page=await browser.newPage({viewport:{width:1000,height:680}});
 await page.routeWebSocket('**/*',()=>{});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,320))});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 const names=await page.evaluate(async()=>{
   const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,driveLine,loadTransport}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   const camera=new PerspectiveCamera(37,innerWidth/innerHeight,.025,45);
   const {scene,pose,transport}=makeWorkshop(camera,false,{lighting:await loadTransport(),stills:true,clock:machineClock(0)});
   const line=driveLine(scene),renderer=makeRenderer(false);
   if(!transport||transport.weight.value!==1||!line||renderer.canvas.classList.contains('direct-light'))throw Error('No volume or HDR');
   renderer.resize(innerWidth,innerHeight);
   let t=2.92,mill,heat;
   const watch=new Map(),gl=renderer.canvas.getContext('webgl2');
   const advance=n=>{
     for(let j=0;j<n;j++){pose(7,1,t);t+=1/60;}
     scene.updateMatrixWorld(true);
   };
   advance(1);
   scene.traverse(node=>{
     if(node.userData.heat!==undefined)mill=node;
     if(node.name==='Mill · heated billet')heat=node.material;
     if(!node.isMesh||node.material.name!=='Line · pilot glasses')return;
     let a=node;
     while(a&&!/Line · (trip case|governor)/.test(a.name))a=a.parent;
     if(!a||!node.material.userData.liveFinish)throw Error('Detached glass');
     node.geometry.computeBoundingBox();
     const aim=node.localToWorld(node.geometry.boundingBox.getCenter(new Vector3()));
     const tower=a.name.includes('governor');
     const forward=new Vector3(0,0,1).transformDirection(a.matrixWorld);
     const lateral=new Vector3(1,0,0).transformDirection(a.matrixWorld);
     const eye=aim.clone().addScaledVector(forward,tower?.912:.47)
       .addScaledVector(lateral,tower?(a.name.endsWith('0')?1.039:.429):.066);
     eye.y+=tower?.144:.075;
     watch.set(a.name.replace('Line · ','').replaceAll(' ','-'),{node,aim,eye,material:node.material});
   });
   if(watch.size!==9)throw Error('Jewel count '+watch.size);
   renderer.prepare(scene,camera);
   window.statusOf=stage=>{
     if(stage==='stopped'){line.brake(scene.getObjectByName('station-8'));advance(229);}
     if(stage==='repaired'){line.start(0);advance(215);}
     return {stage,t:t-1/60,condition:line.state(),weight:transport.weight.value,heat:mill?.userData.heat,
       primary:line.primary()?.name,pressure:scene.userData.linePressure,
       flags:line.branches.map(({run,motor})=>[run.id,run.station.userData.damaged,run.station.userData.protected,motor.flag.rotation.z]),
       bulb:heat?.emissiveIntensity};
   };
   window.readPilot=key=>{
     const {node,aim,eye,material}=watch.get(key);
     if(material!==node.material)throw Error('Jewel replaced '+key);
     camera.fov=key.startsWith('governor')?48:49;camera.updateProjectionMatrix();
     camera.position.copy(eye);camera.lookAt(aim);camera.updateMatrixWorld(true);
     camera.userData.focusDistance=eye.distanceTo(aim);
     scene.userData.shadowChange=true;
     for(let j=0;j<11;j++)renderer.draw(scene,camera);
     const pixels=new Uint8Array(23*23*4),rgb=[0,0,0];
     gl.readPixels(Math.round(innerWidth/2)-11,Math.round(innerHeight/2)-11,23,23,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
     if(gl.getError())throw Error('Pilot GL failure');
     for(let i=0;i<pixels.length;i+=4)for(let j=0;j<3;j++)rgb[j]+=pixels[i+j]/529;
     return {key,material:material.id,colour:material.emissive.getHexString(),emission:material.emissiveIntensity,
       pixels:rgb.map(Math.round),pos:eye.toArray(),aim:aim.toArray(),image:renderer.canvas.toDataURL('image/jpeg',.975).split(',')[1]};
   };
   window.cleanup=()=>{transport.dispose();renderer.dispose(scene)};
   return [...watch.keys()];
 });
 for(const stage of ['running','stopped','repaired']){
   const sample=await page.evaluate(s=>window.statusOf(s),stage);
   sample.glasses={};
   for(const name of names){
     const {image,...data}=await page.evaluate(n=>window.readPilot(n),name);
     sample.glasses[name]=data;
     await writeFile(folder+'/'+name+'-'+stage+'.jpg',Buffer.from(image,'base64'));
   }
   records.push(sample);
   console.log(stage,sample.condition,'p',sample.pressure,'heat',sample.heat,'lamp',sample.bulb);
 }
 await page.evaluate(()=>window.cleanup());
 await writeFile(folder+'/signals.json',JSON.stringify({records,errors},null,2));
 const [before,stopped,repaired]=records;
 for(const name of names)console.log(name,records.map(r=>r.glasses[name].pixels.join('/')).join(' · '),
   records.map(r=>r.glasses[name].emission.toFixed(3)).join(' '));
 assert.deepEqual(errors,[]);
 assert.equal(stopped.primary,'station-8');
 assert(stopped.flags.every(([i,bad,guard,z])=>i===8?bad&&!guard&&Math.abs(z)<.001:!bad&&guard&&Math.abs(z)>1.4));
 assert(stopped.heat<.62&&repaired.heat>.72);
 assert(repaired.pressure>.96&&repaired.condition==='running');
 for(const name of names){
   const [a,b,c]=records.map(r=>r.glasses[name]),alert=name.startsWith('governor')||name==='trip-case-8';
   assert(a.material===b.material&&b.material===c.material&&c.colour===a.colour&&a.emission>.22&&c.emission>.22,name);
   if(alert){
     assert(b.colour==='ff0701'&&b.emission>1.36&&b.pixels[0]-b.pixels[1]>70,name);
     assert(a.pixels[1]-b.pixels[1]>32&&c.pixels[1]-b.pixels[1]>32,name);
   }else assert(b.emission<.035&&a.pixels[0]-b.pixels[0]>34&&c.pixels[0]-b.pixels[0]>34,name);
 }
}finally{await browser.close()}
