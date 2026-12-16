// Probe volumes, roll-off and cue timing at the same camera poses as the site.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1200,height:800}});
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const probes=await page.evaluate(async()=>{
    const {makeWorkshop,pipeSources,gripOf,benchSound,makeMachineSound}=await import('/tools/model-qa.ts');
    const {PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const camera=new PerspectiveCamera(42,1.5,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true,clock:(id,t)=>.1+t*.34});
    let now=0;
    const loops={},events=new Set();
    const player={time:()=>now,play:(clip,gain)=>{if(gain>.002)events.add(clip);return {adjust(){},fade(){}}}};
    const sound=makeMachineSound(player,a=>a,point=>Math.sign(point.x-camera.position.x)*.23,
      (clip,gain,rate,pan,hz)=>{if(gain>.002)events.add(clip);loops[clip]={gain,hz,pan,rate};});
    pose(0,1,now);sound.attach(scene);
    function run(pos,n=12,eye){
      for(let k=0;k<n;k++){
        pose(pos,1,now+=1/30);
        if(eye)camera.position.copy(eye);
        sound.frame(scene,camera,pos,1/30);
      }
      return structuredClone(loops);
    }
    const stations=[];
    for(let i=0;i<10;i++){
      sound.reset();events.clear();run(i,83);stations.push([...events]);
    }
    // Observe the actual paper-covered drum and the pen resting on it.
    // When only the pen is lifted the shaft and stock must keep moving.
    const recorder=benchSound(scene.getObjectByName('station-9')).recorder;
    const {drum,pen,nib,paper,height}=recorder;
    const hub=gripOf(drum).hub;
    function chart(){
      const a=drum.rotation.y,l=run(8,30);
      return {turn:drum.rotation.y-a,contact:!nib.detached&&Math.abs(pen.position.y-drum.position.y)<height/2,
        levels:Object.fromEntries(['journal','recorderPaper','paperEdge','pinion'].map(k=>[k,l[k]?.gain??0]))};
    }
    const running=chart();
    hub.grab();run(8,45);const stopped=chart();hub.release();
    nib.detached=true;const lifted=chart();nib.detached=false;
    const chartTest={roles:[paper.acoustic,nib.acoustic],running,stopped,lifted,restored:chart()};
    sound.reset();
    const path=[1,1.25,1.50,1.75,2].map(x=>{
      // Compare equal travel speeds. Both mechanisms must actually be
      // feeding at the sample, including the two ends of the camera arc.
      const blank=scene.getObjectByName('Mint · travelling blank');
      const guide=scene.getObjectByName('Winder · traverse');
      for(let j=0;j<105;j++){
        const a=blank.position.x,b=guide.position.x;
        const l=run(x,1),phase=(.1+now*.34)%1;
        if(j<8||phase<.759||phase>.774)continue;
        if(!(blank.position.x>a&&Math.abs(guide.position.x-b)>.0001))throw Error('No physical feed at '+x);
        return [+l.indexing.gain.toFixed(3),+l.winder.gain.toFixed(3)];
      }
      throw Error('No simultaneous feed at '+x);
    });
    scene.userData.walking=true;scene.userData.walkLight=0;scene.userData.walkFocus=5;
    const sources=pipeSources(scene);
    const pipes=[];
    for(const supply of [true,false]){
      const pipe=sources.find(s=>s.supply===supply&&s.bore>.04);
      if(!pipe)throw Error('No world-space pipe path');
      const p=pipe.path[10].clone(),key=supply?'supplyFlow':'returnFlow';
      const at=run(5,2,p)[key];
      const near=run(5,2,p.clone().setY(p.y+2.9));
      const far=run(5,2,p.clone().setY(18));
      scene.userData.lineDamaged=true;
      const stopped=run(5,2,p);
      scene.userData.lineDamaged=false;
      pipes.push({at,high:near[key].gain,far:far.supplyFlow.gain+far.returnFlow.gain,stopped:stopped.supplyFlow.gain+stopped.returnFlow.gain});
    }
    return {stations,path,pipes,chartTest};
  });
  console.log(JSON.stringify(probes,null,1));
  const {roles,running,stopped,lifted,restored}=probes.chartTest;
  assert.deepEqual(roles,['paperRoll','nib']);
  for(const motion of [running,restored,lifted])assert(motion.turn>.4);
  assert.equal(stopped.turn,0);
  assert.equal(lifted.contact,false);
  for(const motion of [running,restored]){
    assert(motion.contact);
    for(const k of ['journal','recorderPaper','paperEdge'])assert(motion.levels[k]>.002,k);
  }
  assert(Object.values(stopped.levels).every(g=>g===0));
  assert(lifted.levels.journal>.002&&lifted.levels.recorderPaper>.002&&!lifted.levels.paperEdge);
  assert(!probes.stations[8].some(k=>/^(pinion|tooth\d|paper\d)$/.test(k)));
  const expected=[/duplex/,/stamp/,/winder/,/piston1/,/rolling/,/tick|tock/,/piston2/,/press1/,/^journal$/,/cut/];
  for(const [i,re] of expected.entries())assert(probes.stations[i].some(c=>re.test(c)),'Missing at station '+(i+1));
  const path=probes.path;
  assert(path[0][0]>.04&&path.at(-1)[1]>.12);
  assert(path[2][0]>.005&&path[2][1]>.005,'No overlap at the midpoint');
  assert(path[0][0]>path[2][0]&&path[2][0]>path.at(-1)[0]);
  assert(path[0][1]<path[2][1]&&path[2][1]<path.at(-1)[1]);
  for(const {at,far,stopped} of probes.pipes)assert(at.gain>.08&&!far&&!stopped);
}finally{await browser.close();}
