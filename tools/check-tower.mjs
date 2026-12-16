import { activatePanel } from './panel-actions.mjs';
// Removing a driven wheel brakes the line without arming an explosion.
// A separate trip at the wall panel exercises the full cascade.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const base=process.env.BASE_URL??'http://127.0.0.1:4173/';
const out=process.env.REVIEW_DIR;
const launch=()=>chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
let browser=await launch();
const errors=[],timeline=[];
try{
  if(out)await mkdir(out,{recursive:true});
  if(process.argv.includes('--parts')){await checkParts();await browser.close();browser=await launch();}
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400));});
  await page.goto(base+'?intro=0&shift=0#about');
  await page.waitForSelector('html[data-profile=full][data-lighting=baked] #about [data-placard=active]',{timeout:60000});
  const canvas=page.locator('#screen canvas'),mouse=page.mouse;
  const running=()=>page.waitForSelector('canvas[data-line=running][data-loose="0"][data-jams="0"]',{timeout:6000});
  await running();
  const state=()=>canvas.evaluate(el=>({...el.dataset}));
  const start=Date.now();
  async function mark(label,photo=false){
    const entry={label,elapsedMs:Date.now()-start,...await state()};
    console.log(entry);
    timeline.push(entry);
    if(photo&&out)await page.screenshot({path:out+'/'+label+'.jpg',quality:96});
    return entry;
  }
  async function gesture(modifier,dx,dy){
    await mouse.move(968,420);
    if(modifier)await page.keyboard.down('Shift');
    await mouse.down();
    assert.equal((await state()).drag,modifier?'move':'drive');
    await mouse.move(968+dx,420+dy,{steps:Math.abs(dx)<7?2:9});
    await mouse.up();
    if(modifier)await page.keyboard.up('Shift');
  }
  await gesture(false,29,-11);
  await gesture(true,3,2);
  await page.waitForTimeout(460);
  await running();
  await mark('safe');
  await gesture(true,140,-85);
  await page.waitForTimeout(740);
  const pulled=await mark('first-pull');
  assert.ok(+pulled.loose>0&&+pulled.jams>0&&!pulled.drag);
  await page.keyboard.press('r');
  await running();
  await mark('restored');
  await mouse.move(1355,712);
  await page.waitForTimeout(950);
  await mark('before',true);
  // A stopped line must stay repairable indefinitely.
  await page.waitForTimeout(450);
  await canvas.evaluate(el=>{
    const gl=el.getContext('webgl2'),link=gl.linkProgram;
    window.links=0;
    gl.linkProgram=function(program){window.links++;return link.call(this,program);};
  });
  await mark('pull');
  await gesture(true,140,-85);
  await page.waitForTimeout(1210);
  const smoke=await mark('smoke',true);
  assert.ok(+smoke.jams>0&&+smoke.loose>0&&!smoke.drag);
  await page.waitForSelector('canvas[data-line=stopped]');
  const idle=await mark('stopped');
  assert.equal(idle.line,'stopped');assert.equal(idle.cascade,undefined);
  await activatePanel(page);
  await page.waitForSelector('canvas[data-cascade]',{timeout:12000});
  await mark('started');
  await page.waitForSelector('canvas[data-cascade="4"],canvas[data-cascade="5"]',{timeout:20000});
  await mark('cascade',true);
  await page.waitForSelector('canvas[data-line=ruptured]',{timeout:23000});
  await page.waitForTimeout(240);
  const blast=await mark('blast',true);
  assert.ok(+blast.fragments>0);
  await page.waitForSelector('.restart-workshop',{timeout:16500});
  const glError=await canvas.evaluate(el=>el.getContext('webgl2').getError());
  const linksAfterPull=await page.evaluate(()=>window.links);
  console.log({linksAfterPull,glError});
  assert.equal(glError,0);
  assert.deepEqual(errors,[]);
  if(out)await writeFile(out+'/live.json',JSON.stringify({version:browser.version(),glError,linksAfterPull,errors,timeline},null,2)+'\n');
}finally{
  await browser.close();
}

// Probe a large driven wheel and a stationary fitting. Rendering on the
// production site above uses wall time. Here we can sample the meshing
// ratio every 1/30 second and exercise touch cancellation deterministically.
async function checkParts(){
  const page=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true});
  page.on('pageerror',e=>errors.push(e.message));
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const [rim,fitting]=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,gripOf}=await import('/tools/model-qa.ts');
    const {makeDrag}=await import('/src/workshop/drag.ts');
    const camera=new PerspectiveCamera(50,1.6,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true,clock:()=>.43});
    const canvas=document.createElement('canvas');
    document.body.replaceChildren(canvas);
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:1;touch-action:none';
    const drag=makeDrag(scene,camera,canvas),tower=scene.getObjectByName('central-engine');
    const main=tower.getObjectByName('Gear · 34'),mate=tower.getObjectByName('Gear · 19');
    const shaft=gripOf(main).hub;
    scene.userData.touchMode='move';
    let time=0;
    window.step=(n=1)=>{
      const trace=[];
      for(let i=0;i<n;i++){
        pose(0,1,time+=1/30);
        if(!scene.userData.cascade){
          camera.clearViewOffset();camera.fov=50;camera.updateProjectionMatrix();
          camera.position.set(0,3.07,2.43);camera.lookAt(0,2.96,-2.4);
          camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);
        }
        drag.tick(1/30,true);
        trace.push([main.rotation.z,mate.rotation.z,shaft.backlash,scene.userData.smoke[0].w]);
      }
      const parts=scene.children.filter(n=>n.name.startsWith('Loose · ')).map(n=>n.name);
      return {...canvas.dataset,parts,trace};
    };
    window.step();
    return [[.68,1.69,1.01],[1.17,2.22,.55]].map(xyz=>{
      const v=tower.localToWorld(new Vector3(...xyz)).project(camera);
      return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2];
    });
  });
  const step=n=>page.evaluate(n=>window.step(n),n);
  const {mouse,keyboard}=page;
  const report=[];
  async function verify(label){
    const state=await step(65),samples=state.trace.slice(30);
    const spread=k=>Math.max(...samples.map(v=>v[k]))-Math.min(...samples.map(v=>v[k]));
    assert.equal(state.line,'stopped');
    assert.ok(+state.jams>0&&+state.loose>=1);
    assert.ok(spread(0)<.02&&spread(2)<.02&&samples.at(-1)[3]>.7);
    for(const [a,b] of samples)assert.ok(Math.abs(34*(a-samples[0][0])+19*(b-samples[0][1]))<1e-5);
    const idle=await step(120);
    assert.equal(idle.cascade,undefined);
    assert.equal(idle.line,'stopped');
    report.push({label,parts:state.parts,peakToPeakRad:[spread(0),spread(1)],smoke:samples.at(-1)[3]});
    await keyboard.press('r');
    const reset=await step(65);
    assert.equal(reset.line,'running');assert.equal(reset.jams,'0');assert.equal(reset.loose,'0');
    assert.equal(reset.trace.at(-1)[2],0);assert.equal(reset.trace.at(-1)[3],0);
    assert.deepEqual(reset.parts,[]);
  }
  await mouse.move(...rim);await keyboard.down('Shift');await mouse.down();
  const wheel=await step(1);
  assert.equal(wheel.drag,'move');assert.deepEqual(wheel.parts,['Loose · Gear · 34']);
  await mouse.move(rim[0]+52,rim[1]+30,{steps:4});
  await mouse.up();await keyboard.up('Shift');
  await verify('main wheel');
  await mouse.move(...fitting);await mouse.down();assert.equal((await step(1)).drag,'turn');await mouse.up();
  const session=await page.context().newCDPSession(page);
  const touch=(type,dx=0)=>session.send('Input.dispatchTouchEvent',{
    type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x:fitting[0]+dx,y:fitting[1]}],
  });
  await touch('touchStart');await touch('touchMove',6);await touch('touchEnd');
  assert.equal((await step(3)).jams,'0');
  await touch('touchStart');await touch('touchMove',54);
  assert.equal((await step(2)).line,'running');
  await touch('touchCancel');
  assert.equal((await step(60)).line,'running');
  await touch('touchStart');await touch('touchMove',54);await touch('touchEnd');
  const unpowered=await step(193);
  assert.equal(unpowered.line,'running');assert.equal(unpowered.jams,'0');
  assert.equal(unpowered.loose,'1');assert.equal(unpowered.cascade,undefined);
  await keyboard.press('r');assert.deepEqual((await step(65)).parts,[]);
  await page.close();
  console.log(report);
  if(out)await writeFile(out+'/parts.json',JSON.stringify(report,null,2)+'\n');
}
