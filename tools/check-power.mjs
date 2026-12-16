// Hold, remove and force actual meshes with production picking. Advance
// simulation time explicitly so a slow GPU cannot skip an intermediate state.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1080,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const powered=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3,Quaternion}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,onLine,driveLine}=await import('/tools/model-qa.ts');
    const {makeDrag}=await import('/src/workshop/drag.ts');
    const camera=new PerspectiveCamera(46,1.5,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true});
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:4';
    document.body.replaceChildren(canvas);
    const events=[];
    const sound={
      grab:(root,p,{part,drive})=>events.push(part?.object.name??drive.node.name),
      impact:k=>events.push(k),move:()=>{},contact:()=>{},release:()=>{},reset:()=>{}
    };
    scene.userData.impact=sound.impact;
    const drag=makeDrag(scene,camera,canvas,false,sound);
    const clock=scene.getObjectByName('Prototype · sidereal movement').getObjectByName('Gear · 28');
    const main=scene.getObjectByName('central-engine'),wheel=main.getObjectByName('Gear · 34');
    const pump=scene.getObjectByName('station-7').getObjectByName('Test pump · flywheel');
    const line=driveLine(scene),station=scene.getObjectByName('station-8');
    const press=station.getObjectByName('Flywheel');
    const others=line.branches.filter(b=>b.run.station!==station);
    const motors={clock,wheel,pump,press};
    let t=0,face=clock,range=.72;
    window.face=key=>{face=motors[key];range=key==='wheel'?4.87:key==='press'?1.3:key==='pump'?.92:.72;};
    window.step=(n=1)=>{
      for(let i=0;i<n;i++){
        pose(5,1,t+=1/25);
        if(!scene.userData.cascade&&!scene.userData.ruined){
          const center=face.getWorldPosition(new Vector3());
          const direction=new Vector3(0,0,range).applyQuaternion(face.parent.getWorldQuaternion(new Quaternion()));
          camera.position.copy(center).add(direction);
          camera.lookAt(center);camera.updateMatrixWorld(true);
          scene.updateMatrixWorld(true);
        }
        drag.tick(1/25,true);
      }
      return {...canvas.dataset,events:events.splice(0),clock:clock.rotation.z,engine:main.userData.rotorAngle,
        pump:pump.rotation.z,press:press.rotation.z,alert:scene.userData.cascade,smoke:scene.userData.smoke[0].w,
        pressure:scene.userData.linePressure,primary:line.primary()?.name,local:line.isolated()?.name,
        feed:station.userData.admission,pressSpeed:station.userData.driveSpeed,vent:scene.userData.smoke[1].w,
        otherAngles:others.map(b=>b.run.axle.rotation.z),
        damaged:line.branches.filter(b=>b.run.station.userData.damaged).map(b=>b.run.id),
        hint:document.querySelector('.machine-hint').textContent};
    };
    window.closeTest=()=>drag.dispose();
    return scene.children.filter(onLine).map(n=>n.name).sort();
  });
  assert.deepEqual(powered,['central-engine','station-1','station-10','station-2','station-3','station-5','station-8']);
  const tick=(n=1)=>page.evaluate(n=>window.step(n),n);
  const {mouse,keyboard}=page;
  const start=async(key,remove=false)=>{
    await page.evaluate(k=>window.face(k),key);await tick(2);
    // The left rim stays clear of the sidereal dial as the spokes rotate.
    if(key==='wheel')await mouse.move(420,291);
    else await mouse.move(669,360);
    if(remove)await keyboard.down('Shift');
    await mouse.down();
    const s=await tick();
    console.log('grab',key,s.events,s.drag);
    assert.equal(s.drag,remove?'move':'drive',JSON.stringify(s));
    if(key==='wheel')assert.equal(s.drivePart,'Gear · 34');
    return s;
  };
  async function release(){
    await mouse.up();await keyboard.up('Shift');return tick();
  }
  for(const name of ['clock','pump']){
    const begin=await start(name);
    const held=await tick(178);
    assert.equal(held.line,'running');assert.equal(held.jams,'0');
    assert.equal(held[name],begin[name]);assert(held.engine>begin.engine+2);
    assert.equal(held.smoke,0);assert.equal(held.alert,undefined);
    await release();const resumed=await tick(9);
    assert.notEqual(resumed[name],held[name]);
    await start(name,true);await mouse.move(790,246,{steps:6});await release();
    const removed=await tick(40),rest=await tick(150);
    assert.equal(rest.line,'running');assert.equal(rest.jams,'0');
    assert.equal(rest[name],removed[name]);assert.equal(rest.loose,'1');
    await keyboard.press('r');const reset=await tick(35);
    assert.equal(reset.loose,'0');assert.notEqual(reset[name],rest[name]);
  }
  const grip=await start('press');
  const before=await tick(63);
  assert.equal(before.jams,'0');assert.equal(before.press,grip.press);
  const trip=await tick();
  assert.equal(trip.local,'station-8');assert.equal(trip.jams,'1');
  const stopped=await tick(56);
  assert.equal(stopped.line,'running',JSON.stringify(stopped));
  assert.equal(stopped.primary,undefined);assert.equal(stopped.vent,0);
  assert.deepEqual(stopped.damaged,[8]);assert.equal(stopped.pressSpeed,0);
  assert(stopped.feed<.001&&stopped.pressure>.99);
  assert.match(stopped.hint,/Печатный станок|Letterpress/);
  await release();
  const still=await tick(171);
  assert(still.engine>stopped.engine+3);assert.equal(still.press,stopped.press);
  assert(still.otherAngles.every((angle,i)=>angle!==stopped.otherAngles[i]));
  assert.notEqual(still.clock,stopped.clock);assert.notEqual(still.pump,stopped.pump);assert(!still.alert);
  console.log('Local press trip',JSON.stringify({trip,stopped,still}));
  await keyboard.press('r');
  const restarted=await tick();
  assert.equal(restarted.line,'running');assert.equal(restarted.jams,'0');
  assert(Math.abs(restarted.press-still.press)<.1&&restarted.engine>still.engine);
  assert.notEqual((await tick(90)).press,still.press);
  // An independent, deliberate tower jam must still work with a local trip.
  await start('press');await tick(70);await release();
  await start('wheel');
  const halt=await tick(120);
  assert.equal(halt.line,'stopped');assert.equal(halt.primary,'central-engine');
  assert.equal(halt.jams,'2');assert.equal((await tick(25)).engine,halt.engine);
  await release();
  await start('wheel');
  assert(!(await tick(150)).alert);await release();
  for(let i=1;i<=3;i++){
    await start('wheel');
    await mouse.move(612,245,{steps:8});await mouse.move(515,225,{steps:5});
    const after=await tick(4);
    console.log('pull',i,after.hint,after.alert);
    assert.equal(Boolean(after.alert),i===3,JSON.stringify(after));
    await release();
  }
  await keyboard.press('Escape');const repaired=await tick(46);
  assert.equal(repaired.jams,'0');assert.equal(repaired.line,'running');assert(!repaired.alert);
  // A deliberate test at LETTERPRESS can still start and be cancelled
  // before or after tripping its local clutch.
  for(const local of [false,true]){
    await start('press');await tick(local?70:3);await release();
    const ready=await tick(2);
    assert.equal(ready.jams,local?'1':'0');assert.equal(ready.line,'running');
    // This isolated scene is mounted over the static fallback.
    await page.evaluate(()=>document.querySelector('.test-explosion').click());
    const armed=await tick(3);
    assert(armed.alert);assert.equal(armed.line,'braking');
    await keyboard.press('Escape');
    const clear=await tick(48);
    assert(!clear.alert&&!clear.local&&!clear.primary);
    assert.equal(clear.jams,'0');assert.equal(clear.line,'running');
    console.log('Deliberate test, previous local jam:',local,armed.primary,'cancelled');
  }
  await page.evaluate(()=>window.closeTest());assert.deepEqual(errors,[]);
  console.log('Independent instruments, isolated press, tower brake, three deliberate pulls and repair OK');
}finally{await browser.close();}
