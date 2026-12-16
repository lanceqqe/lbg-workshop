// Verify the same links used by the live page, including mesh selection
// after batching, one-way feed through a clutch dwell and pointer capture.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const dev=process.env.DEV_URL??'http://127.0.0.1:5173/';
const base=process.env.BASE_URL??'http://127.0.0.1:4173/';
const viewport={width:1440,height:900};
let browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
const errors=[];
const out=process.env.REVIEW_DIR;
if(out)await mkdir(out,{recursive:true});
async function open(url){
  const page=await browser.newPage({viewport});
  await page.routeWebSocket('**/*',()=>{});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,320))});
  await page.goto(url);
  return page;
}
try{
  const lab=await open(dev+'?graphics=off');
  const metrics=await lab.evaluate(async()=>{
    const {PerspectiveCamera,Vector2,Vector3,Group,Raycaster}=await import('/node_modules/.vite/deps/three.js');
    const {pickSurface}=await import('/src/workshop/pick-surface.ts');
    const {makeWorkshop,gripOf,pieces,buildCastings,makeBenchMechanism}=await import('/tools/model-qa.ts');
    const camera=new PerspectiveCamera(62,1.6,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{clock:()=>.92});
    const near=(a,b,label,eps=1e-6)=>{
      if(!(Math.abs(a-b)<eps))throw Error(label+' '+a+' vs '+b);
    };
    const station=i=>scene.getObjectByName('station-'+(i+1));
    const at=(i,name)=>station(i).getObjectByName(name);
    let spans=0,meshes=0,handles=0,slabs=0;
    const shafts=new Map(),units=new Set();
    scene.traverse(n=>{slabs+=n.geometry?.userData.slabs??0});
    const gallery=scene.children.filter(n=>n.name.startsWith('Gallery drive '));
    if(gallery.filter(n=>/^Gallery drive \d+$/.test(n.name)).length!==4)throw Error('Missing gallery pumps');
    if(gallery.filter(n=>n.getObjectByName('Extractor · impeller')).length!==4)throw Error('Missing exhaust drives');
    for(const root of [...Array.from({length:10},(_,i)=>station(i)),scene.getObjectByName('central-engine'),...gallery]){
      const before=handles;
      root.traverse(n=>{
        const link=gripOf(n);
        if(link?.node===n){
          handles++;
          if(!shafts.has(link.hub))shafts.set(link.hub,[]);
          shafts.get(link.hub).push(link);
        }
        if(!n.isMesh||!n.geometry.attributes.normal)return;
        meshes++;
        let end=0;
        for(const piece of pieces(n)){
          near(end,piece.start,'Discontinuous batch '+root.name);
          if(!(piece.count>0&&piece.count%3===0))throw Error('Empty or broken part '+n.name);
          if(piece.unit)units.add(piece.unit);
          end+=piece.count;
          spans++;
        }
        near(end,n.geometry.index?.count??n.geometry.attributes.position.count,'Missing triangles '+n.name);
      });
      if(handles===before)throw Error('No drive at '+root.name);
    }
    const turn=(object,angle)=>{
      const link=gripOf(object);
      if(!link)throw Error('Missing input '+object?.name);
      link.hub.grab();
      link.hub.turn(angle/link.ratio,link.cam);
      return link.hub;
    };
    const angular=(a,b,label,eps=1e-5)=>near(Math.atan2(Math.sin(a-b),Math.cos(a-b)),0,label,eps);
    pose(5,1,2.1);
    const clock=at(5,'Prototype · sidereal movement');
    const a=clock.getObjectByName('Gear · 28'),b=clock.getObjectByName('Gear · 14');
    const az=a.rotation.z,bz=b.rotation.z;
    const train=turn(b,-1.35);
    pose(5,1,4.7);
    near(b.rotation.z-bz,-1.35,'Pinion');
    near(a.rotation.z-az,.675,'28:14 ratio');
    train.release();
    pose(5,1,4.7);
    near(b.rotation.z-bz,-1.35,'Clock jumped on release');
    const vise=at(5,'Bench vice · lead screw'),jaw=at(5,'Bench vice · sliding jaw');
    const screw=turn(vise,Math.PI*2);
    pose(5,1,4.7);
    near(jaw.position.z,.012,'Pitch');
    screw.turn(-500);pose(5,1,4.7);
    near(jaw.position.z,-.0288,'End stop');
    screw.release();
    const rotor=at(8,'Governor · rotating weights'),paper=at(8,'Recorder · paper');
    const chart=turn(paper,.62);
    pose(8,1,6.3);
    near(rotor.rotation.y,paper.rotation.y*5,'Recorder');
    chart.release();
    for(const i of [3,6]){
      const wheel=at(i,'Test pump · flywheel'),slider=at(i,'Test pump · slider');
      const pump=turn(wheel,0);
      for(const delta of [0,2.55,-4.21,.065,1.817]){
        pump.turn(delta);pose(i,1,6.3);
        near(slider.position.y,.483+.071*Math.sin(wheel.rotation.z),'Crank');
      }
      pump.release();
    }
    const valve=at(6,'Isolator · handwheel'),stem=at(6,'Isolator · rising stem');
    const tap=turn(valve,2);
    pose(6,1,7.2);
    near(stem.position.y,.581+.056*valve.rotation.z/2.21,'Valve');
    tap.release();
    for(let i=0;i<120;i++)tap.settle(1/60);
    pose(6,1,7.2);
    near(valve.rotation.z,-2.21,'Return spring');
    // At .92 the printer and lathe have both left the working stroke.
    for(const [id,name] of [[7,'Printer · engraved roller'],[9,'Lathe · drive dogs']]){
      const spindle=at(id,name);
      const old=spindle.rotation.x;
      const angle=id===7?-1.13:1.13;
      const hub=turn(spindle,angle);
      pose(id,1,9.3);
      angular(spindle.rotation.x-old,angle,name+' manual travel',.19);
      const advanced=spindle.rotation.x,phase=hub.at(0);
      hub.turn(0,gripOf(spindle).cam);
      pose(id,1,9.3);
      angular(spindle.rotation.x,advanced,name+' rewound');
      near(hub.at(0),phase,name+' cam moved backward');
      hub.turn(.3,gripOf(spindle).cam);
      if(hub.at(0)<=phase)throw Error(name+' forward stroke stuck after reversal');
      hub.release();
    }
    // Test every pickable input, including a stationary dial face that
    // controls its needle and several handles sharing a single shaft.
    let tested=0;
    pose(5,1,9.3);
    for(const [hub,links] of shafts)for(const link of links){
      const start=links.map(({node})=>node.quaternion.clone());
      const displacement=()=>Math.max(...links.map(({node},i)=>start[i].angleTo(node.quaternion)));
      hub.grab();
      let travel=0;
      for(const angle of [.91,-1.23]){
        const old=hub.at(0);
        hub.turn(angle/link.ratio,link.cam);
        if((hub.at(0)-old)*hub.direction< -1e-8)throw Error('Rewound '+link.node.name);
        pose(5,1,9.3);
        travel=Math.max(travel,displacement());
      }
      if(!(travel>.0001))throw Error('No response from '+link.node.name+' '+travel);
      if(!hub.direction)hub.turn(0,link.cam);
      hub.release();
      pose(5,1,9.3);
      if(!hub.direction)near(displacement(),0,'Manual control failed to return '+link.node.name,1e-5);
      tested++;
    }
    // Read the end ring of the actual high-detail, deforming copper wire.
    // Its centroid should meet the feed even after winding backwards.
    const parent=new Group();
    const winder=buildCastings(true,()=>makeBenchMechanism(parent,2,false));
    let samples=0,worst=0;
    for(const u of [.067,.133,.28,.52,.71,.83,1.19,1.71,.12,-.64,-1.27]){
      winder.setPhase(u);
      parent.updateMatrixWorld(true);
      for(const sign of [-1,1]){
        const reel=parent.getObjectByName('Winder · mandrel '+sign);
        const wire=reel.getObjectByName('Winder · winding');
        const feed=reel.parent.parent.children.filter(n=>n.name==='Winder · feed')[sign===-1?0:1];
        const geometry=wire.geometry,radial=geometry.parameters.radialSegments;
        const row=geometry.drawRange.count/(6*radial);
        const tip=new Vector3();
        for(let i=0;i<radial;i++)tip.add(new Vector3().fromBufferAttribute(geometry.attributes.position,row*(radial+1)+i));
        tip.divideScalar(radial).applyMatrix4(wire.matrixWorld);
        const end=new Vector3(0,.5,0).applyMatrix4(feed.matrixWorld);
        const gap=tip.distanceTo(end);
        worst=Math.max(worst,gap);samples++;
        if(!(gap<.002))throw Error('Open feed at '+u+' on '+sign+' gap '+gap);
      }
    }
    // Coarse rejection must preserve the nearest physical face, including
    // ties and gaps between disconnected pieces of the same material.
    const ray=new Raycaster(),uv=new Vector2();
    let hits=0;
    for(let i=0;i<10;i++){
      pose(i,1,9.3);scene.updateMatrixWorld(true);
      const targets=[];
      for(const root of [...gallery,station(i),scene.getObjectByName('central-engine')])
        root.traverseVisible(n=>{if(n.isMesh&&n.geometry.attributes.normal)targets.push(n);});
      for(let k=0;k<28;k++){
        ray.setFromCamera(uv.set((k%7-3)*.24,(Math.floor(k/7)-1.6)*.32),camera);
        const expected=ray.intersectObjects(targets,false)[0],found=pickSurface(ray,targets);
        if(found?.object!==expected?.object||found?.faceIndex!==expected?.faceIndex||found?.distance!==expected?.distance)
          throw Error('Pick mismatch '+i+' '+k);
        if(found)hits++;
      }
    }
    if(hits<25)throw Error('No usable pick samples');
    return {slabs,meshes,spans,units:units.size,handles,tested,shafts:shafts.size,samples,hits,worstMm:worst*1000};
  });
  console.log('Geometry and linkage',metrics);
  assert(metrics.slabs>1000&&metrics.handles>=109&&metrics.tested===metrics.handles&&metrics.spans>metrics.meshes);
  await lab.close();
  if(!process.argv.includes('--model-only'))for(const mode of ['full','lite']){
    // A bookmarked legacy link must open the same scene and gestures.
    await browser.close();
    browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
    const page=await open(base+'?intro=0&rt=1&shift=0&graphics='+mode+'#security');
    const settled=id=>page.waitForSelector('html[data-profile=full][data-lighting=baked] #'+id+' [data-placard=active]');
    await settled('security');
    const canvas=page.locator('#screen canvas'),mouse=page.mouse;
    const check=async expected=>assert.equal(await canvas.getAttribute('data-drag'),expected);
    // The differential cell is raised 140 mm on its own seat. Use the
    // projected face at 1440 × 900 and verify the struck instrument too.
    const shots=[['security',1237,555,null,'drive'],['security',994,519,null,'drive'],
      ['security',938,622,null,'move'],['work',560,571,'Shift','move'],
      ['work',560,571,'Alt','turn'],['work',560,571,null,'drive'],['about',968,420,null,'drive']];
    for(const [i,[id,x,y,key,expected]] of shots.entries()){
      await page.evaluate(id=>{location.hash=id},id);
      await settled(id);
      await page.waitForFunction(()=>Number.isInteger(+document.getElementById('screen').dataset.progress));
      await mouse.move(x,y);
      await page.waitForSelector('html[data-grip=ready]',{timeout:4500});
      if(key)await page.keyboard.down(key);
      await mouse.down();
      await check(expected);
      if(i===1)assert.match(await canvas.getAttribute('data-drive-part'),/^(Instrument · ΔP|Line pressure 1)$/);
      await mouse.move(x+92,y-41,{steps:9});
      await page.waitForTimeout(330);
      await check(expected);
      if(out&&i===3&&mode==='full')await page.screenshot({path:out+'/removal.png'});
      if(i===0)await page.keyboard.press('Escape');
      if(i===1)await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
      if(i===2)await page.setViewportSize({width:1438,height:900});
      if(i===6)await page.mouse.wheel(0,180);
      if([0,1,2,6].includes(i))await page.waitForFunction(()=>!document.querySelector('#screen canvas').dataset.drag);
      await mouse.up();
      if(key)await page.keyboard.up(key);
      await check(null);
      if(i===2)await page.setViewportSize(viewport);
      if(i===3){
        await page.waitForSelector('canvas[data-loose="1"][data-jams="0"][data-line="running"]',{timeout:3500});
        await page.keyboard.press('r');
        await page.waitForSelector('canvas[data-loose="0"][data-line="running"]',{timeout:6000});
      }
    }
    await page.evaluate(()=>{location.hash='work'});
    await settled('work');
    await page.locator('#work h2').hover();await mouse.down();await check(null);await mouse.up();
    await page.locator('.inspect-bench').click();
    await page.locator('.return-bench').waitFor();
    await page.keyboard.press('Escape');
    await settled('work');
    await page.close();
    console.log(mode,'turn, remove, recover, Escape, blur, resize, wheel, selectable text and bench OK');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
