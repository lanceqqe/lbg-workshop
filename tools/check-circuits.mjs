// Drive each pump by the same captured pointer as the visitor. Measure
// the original shaft, solver, instrument, mixer and a second unaffected run.
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
  const page=await browser.newPage({viewport:{width:1080,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const owners=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3,Quaternion}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,makeDrag,makeMachineSound,pipeSources,driveLine,makeInteraction}=await import('/tools/model-qa.ts');
    const camera=new PerspectiveCamera(46,1.5,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true});
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:4';
    document.body.replaceChildren(canvas);
    const drag=makeDrag(scene,camera,canvas),line=driveLine(scene),hover=makeInteraction(scene);
    const pipes=pipeSources(scene).filter(p=>p.owner);
    const runs=pipes.map(p=>{
      const root=scene.getObjectByName(p.owner),large=root.name.startsWith('Gallery');
      const wheel=root.getObjectByName(large?'Gallery · flywheel':'Test pump · flywheel');
      return {p,root,wheel,large};
    });
    const voices=new Set();
    let t=0,i=0;
    const mixer=makeMachineSound({time:()=>t,play(clip,gain,rate,balance,loop){
      const v={gain,adjust(g){this.gain=g},fade(){voices.delete(this)}};
      if(loop&&/Flow$/.test(clip))voices.add(v);
      return v;
    }},first=>first,()=>0,()=>{});
    const eye=new PerspectiveCamera(),origin=new Vector3(),rotation=new Quaternion();
    pose(6,1,0);mixer.attach(scene);
    window.select=k=>{i=k;mixer.reset()};
    window.faceWinder=()=>{
      const fly=scene.getObjectByName('station-3').getObjectByName('Flywheel');
      fly.getWorldPosition(origin);
      camera.position.set(0,0,1.3).applyQuaternion(fly.parent.getWorldQuaternion(rotation)).add(origin);
      camera.lookAt(origin);camera.updateMatrixWorld(true);
    };
    window.tick=(frames=1)=>{
      const {p,root,wheel,large}=runs[i];
      const bench=root.name==='station-4'?3:6;
      const d=large?1.635:.689,r=large?.482:.146;
      let independent;
      for(let k=0;k<frames;k++){
        pose(bench,1,t+=1/30);
        wheel.getWorldPosition(origin);
        wheel.parent.getWorldQuaternion(rotation);
        camera.position.set(0,0,d).applyQuaternion(rotation).add(origin);
        camera.lookAt(origin);camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);
        drag.tick(1/30,true);
        eye.position.copy(p.path[3]);mixer.frame(scene,eye,bench,1/30);
        if(!large&&k===frames-1&&line.state()==='stopped')
          independent=hover.step(camera,bench,1/30,0,0);
      }
      const radius=360*r/Math.tan(23*Math.PI/180)/d;
      return {owner:p.owner,radius,angle:wheel.rotation.z,velocity:Math.abs(p.flow.velocity),
        speed:p.flow.supply,flow:root.userData.litresPerMinute,neighbour:Math.abs(pipes[(i+1)%6].flow.velocity),
        active:[...voices].map(v=>v.gain),independent,drag:canvas.dataset.drag,loose:canvas.dataset.loose,
        line:line.state(),fault:line.primary()?.name,parts:scene.children.filter(v=>v.name.startsWith('Loose ·')).map(v=>v.name)};
    };
    window.dispose=()=>{drag.dispose();mixer.reset();return voices.size};
    return pipes.map(p=>p.owner);
  });
  assert.equal(owners.length,6);assert.equal(new Set(owners).size,6);
  const tick=n=>page.evaluate(n=>window.tick(n),n);
  const move=(r,a=.79)=>page.mouse.move(540+r*Math.cos(a),360-r*Math.sin(a));
  const report=[];
  for(const [i,owner] of owners.entries()){
    await page.evaluate(i=>window.select(i),i);
    const normal=await tick(24);
    await page.evaluate(()=>window.faceWinder());
    await page.mouse.move(402,360);await page.mouse.down();
    assert.equal((await tick(2)).drag,'drive');
    await tick(99);await page.mouse.up();
    const jam=await tick(42);
    assert.equal(jam.line,'stopped');assert.equal(jam.fault,'station-3');
    assert(jam.angle>normal.angle&&jam.velocity>.09&&jam.active.some(v=>v>.06));
    if(i>=4)assert.equal(jam.independent,'Test pump · flywheel');
    await move(jam.radius);await page.mouse.down();
    const first=await tick(1);
    console.log(owner,first.drag,first.parts);
    assert.equal(first.drag,'drive');
    const still=await tick(95);
    assert.equal(still.angle,first.angle);
    assert(first.velocity>still.velocity+.04&&still.velocity<.001&&still.speed<.001);
    assert(still.neighbour>.079);assert.equal(still.fault,'station-3');
    for(let j=1;j<=16;j++){
      await move(jam.radius,.79+j*.092);
      await tick(1);
    }
    const hand=await tick(1);
    assert(hand.angle>still.angle+1&&hand.velocity>.024&&hand.speed>.21);
    await page.mouse.up();
    await tick(12);
    await page.keyboard.press('r');await tick(58);
    await move(jam.radius);await page.keyboard.down('Shift');await page.mouse.down();
    const taking=await tick(1);
    console.log('removing',taking.parts);
    assert.equal(taking.drag,'move');assert(taking.parts.some(s=>s.endsWith('flywheel')));
    await page.mouse.move(398,347,{steps:7});
    await page.waitForTimeout(210); // lower wheel rather than flicking it out of the hall
    await page.mouse.up();await page.keyboard.up('Shift');
    const off=await tick(106);
    assert.equal(off.loose,'1',JSON.stringify(off));assert.equal(off.line,'running');
    assert(off.velocity<.001&&off.speed<.001&&off.neighbour>.08);
    await page.keyboard.press('r');
    const reset=await tick(60);
    assert.equal(reset.loose,'0');assert(reset.velocity>.08&&reset.angle>off.angle);
    let returned;
    if(i===0){
      // The real physics world returns an out-of-bounds tool to its home
      // slot. The empty bearing must then release its mechanical lock too.
      await move(jam.radius);await page.keyboard.down('Shift');await page.mouse.down();
      await tick(1);
      await page.mouse.move(319,179,{steps:7});await page.mouse.up();await page.keyboard.up('Shift');
      const thrown=await tick(5);assert.equal(thrown.loose,'1');
      returned=await tick(180);
      if(returned.loose==='1'){ // it landed within the hall
        await page.keyboard.press('r');returned=await tick(60);
      }
      assert(returned.velocity>.08&&returned.angle>thrown.angle&&returned.loose==='0',JSON.stringify(returned));
      console.log('Thrown governor restored',returned.angle,returned.velocity);
    }
    report.push({owner,normal,jam,first,still,hand,off,reset,returned});
  }
  assert.equal(await page.evaluate(()=>window.dispose()),0);
  assert.deepEqual(errors,[]);
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2));
  console.log('6 independent runs, valve inertia, hand rotation, wheel removal, sound and restart passed');
}finally{await browser.close()}
