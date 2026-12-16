import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
const width=1440,height=900;
const origin=process.env.BASE_URL??'http://127.0.0.1:4173/';
const errors=[],requests=[];
try {
  const page=await browser.newPage({viewport:{width,height}});
  await page.routeWebSocket('**/*',()=>{});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350));});
  page.on('request',r=>requests.push(r.url()));
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const report=await page.evaluate(async({width,height})=>{
    const {PerspectiveCamera,Vector3,MathUtils}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,makeInteraction,makeRenderer,loadTransport}=await import('/tools/model-qa.ts');
    const {opticalOffset}=await import('/src/workshop/views.ts');
    const {meshPhase}=await import('/src/workshop/machines.ts');
    const camera=new PerspectiveCamera(MathUtils.clamp(MathUtils.radToDeg(2*Math.atan(1.2*height/width)),49,62),width/height,.035,45);
    camera.setViewOffset(width,height,opticalOffset(width,height),0,width,height);
    const lighting=await loadTransport();
    const {scene,pose,placards,transport}=makeWorkshop(camera,false,{lighting});
    placards.layout(camera,width,height);
    const interaction=makeInteraction(scene);
    const stations=Array.from({length:10},(_,i)=>scene.getObjectByName('station-'+(i+1)));
    const checks=[],errors=[],fail=s=>errors.push(s);
    const find=name=>scene.getObjectByName(name);
    let workpoints=0,wash=0,panes=0;
    scene.traverse(n=>{
      if(n.isSkinnedMesh||n.isBone||/rigged-mechanic|workshop-hand|service-walk/i.test(n.name))fail('Character '+n.name);
      if(n.name.startsWith('Crown lantern '))wash++;
      if(n.isSpotLight&&n.map&&n.castShadow)panes++;
      if(n.name==='Lamp · counterweight')workpoints++;
    });
    const {daylight}=await import('/src/workshop/daylight.ts');
    const sun=find('Window · arched panes'),projection=sun?.shadow.camera;
    let sunny=0;
    for(let i=0;i<28;i++){
      const a=(i+.5)*Math.PI/14;
      if(daylight.sun.x*Math.sin(a)+daylight.sun.z*Math.cos(a)>0)sunny++;
    }
    const dir=sun?.position.clone().sub(sun.target.position).normalize();
    if(!transport||wash!==3||panes!==1||workpoints!==5||sunny!==14||
       !projection?.isOrthographicCamera||!dir||dir.dot(daylight.sun)<.999999||
       sun.map.image.width!==sun.shadow.mapSize.x||sun.map.image.height!==sun.shadow.mapSize.y||
       [0,1,2].some(i=>!find('Leaded glass · '+i)))fail('Missing sun, pane, atlas or work light');
    const getPoint=(object,x=0,y=0,z=0)=>object.localToWorld(new Vector3(x,y,z)).project(camera);
    for(const i of [0,1,2,3,4,5,6,7,8,9,8,7,6,5,4,3,2,1,0,9,4,6,2,5,5,0]){
      pose(i,1,2.92);
      if(!stations.every((o,n)=>o.userData.focus===(n===i?1:0)))fail('Wrong bench '+i);
      const active=placards.project(camera,width,height).filter(f=>f.interactive);
      if(active.length!==1||active[0].index!==i)fail('Wrong plate '+i);
    }
    for(let i=0;i<9;i++){
      pose(i+.5,1,2.92);
      if(stations.some(o=>o.userData.focus!==0)||find('Reflected task light').intensity>0)fail('Light crossing '+i);
    }
    // Project the real attachment points, then run the same ray test used by
    // pointermove in the browser. Hardware and the camera remain in one frame.
    for(const [i,name,dy=0,dz=0] of [
      [0,'Sidereal dial 1'],[1,'Lamp · counterweight',-.22],[2,'Load needle'],
      [3,'Line pressure 1'],[4,'Load needle'],[5,'Prototype · sidereal movement',.393,.04],
      [6,'Isolator · handwheel'],[7,'Lamp · counterweight',-.22],
      [8,'Governor · rotating weights',-.213],[9,'Load needle'],
      [3,'Test pump · flywheel'],[6,'Line pressure 1'],
    ]){
      pose(i,1,2.92);
      const target=stations[i].getObjectByName(name)??find(name);
      const v=getPoint(target,0,dy,dz);
      if(Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))>1)fail(name+' out of frame');
      const hit=interaction.step(camera,i,1/60,v.x,v.y);
      if(hit!==name)fail('Expected '+name+', got '+hit+' at '+i);
      checks.push({i,name,x:Math.round((v.x+1)*width/2),y:Math.round((1-v.y)*height/2)});
      const watch=name.startsWith('Sidereal')?find('Tower · hand'):name.startsWith('Prototype')?target.getObjectByName('Gear · 28'):target;
      const before=watch.quaternion.clone();
      for(let f=0;f<18;f++)interaction.step(camera,i,1/60,v.x,v.y);
      pose(i,1,2.92);
      if(watch.quaternion.angleTo(before)<.03)fail('Stationary on hover '+name);
      if(i===5){
        const second=target.getObjectByName('Gear · 14');
        const phase=meshPhase(watch.rotation.z,28,14,.172,-.109);
        if(Math.abs(phase-second.rotation.z)>1e-6)fail('Clock phase');
      }
      if(name==='Isolator · handwheel'){
        const stem=stations[6].getObjectByName('Isolator · rising stem');
        if(Math.abs((stem.position.y-.581)/.056-target.rotation.z/2.21)>1e-6)fail('Stem pitch');
      }
      for(let f=0;f<220;f++)interaction.step(camera,i,1/60);
      pose(i,1,2.92);
      if(/Lamp|pressure|needle|Isolator/i.test(name)&&watch.quaternion.angleTo(before)>.0001)fail('Failed to settle '+name);
    }
    const output=makeRenderer(false);
    output.resize(width,height);
    const gl=output.canvas.getContext('webgl2');
    const render=weight=>{
      transport.weight.value=weight;
      pose(6,1,3.8);
      output.draw(scene,camera);
      const image=new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,image);
      return image;
    };
    const a=render(1),b=render(0),repeat=render(1);
    let different=0,unstable=0,delta=0;
    for(let k=0;k<a.length;k+=4){
      const diff=Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2]);
      if(diff>6)different++;
      delta+=diff;
      if(Math.abs(a[k]-repeat[k])+Math.abs(a[k+1]-repeat[k+1])+Math.abs(a[k+2]-repeat[k+2])>3)unstable++;
    }
    const pixels=width*height;
    if(different<pixels*.08||unstable>pixels*.0005||gl.getError())fail('Transport or repeat error');
    const light={different:different/pixels,average:delta/(3*pixels),unstable,bytes:lighting.byteLength};
    transport.dispose();
    output.dispose(scene);
    return {checks,light,errors};
  },{width,height});
  console.log(report);
  assert.deepEqual(report.errors,[]);
  requests.length=0;
  await page.goto(origin+'?intro=0&rt=1&shift=0#about');
  await page.waitForSelector('html[data-profile=full][data-lighting=baked] #screen canvas');
  const ids=await page.locator('section.scene').evaluateAll(all=>all.map(el=>el.id));
  const canvas=page.locator('#screen canvas');
  for(const {i,name,x,y} of report.checks){
    await page.mouse.move(2,2);
    await page.evaluate(id=>{location.hash=id;},ids[i]);
    await page.waitForFunction(i=>Number(document.querySelector('#screen').dataset.progress)===i,i);
    await page.mouse.move(x,y);
    try {
      await page.waitForFunction(n=>document.querySelector('#screen canvas').dataset.hover===n,name,{timeout:3500});
    }catch(error){
      console.error('Missed',i,name,x,y,await canvas.getAttribute('data-hover'),await page.evaluate(([x,y])=>document.elementFromPoint(x,y).className,[x,y]));
      throw error;
    }
  }
  await page.locator('#'+ids[6]+' .scene-copy').hover();
  await page.waitForFunction(()=>!document.querySelector('#screen canvas').dataset.hover);
  const control=page.locator('.compare-light');
  assert.equal(await control.count(),0);
  assert.equal(requests.filter(u=>u.includes('workshop-rt')).length,1);
  assert.equal(requests.some(u=>/mechanic\.glb|portraits\.bin|glove\.bin|complexions\.webp|cloth\//.test(u)),false);
  requests.length=0;
  await page.goto(origin+'?intro=0&rt=0&graphics=lite#work');
  await page.waitForSelector('html[data-profile=full][data-lighting=baked] .work-sign[data-projected]');
  assert.equal(requests.filter(u=>u.includes('workshop-rt')).length,1);
  let attempts=0;
  await page.route('**/*workshop-rt*.bin*',route=>++attempts===2?route.continue():route.fulfill({status:200,body:'invalid'}));
  await page.goto(origin+'?intro=0#work');
  await page.waitForSelector('html[data-profile=full][data-lighting=baked] .work-sign[data-projected]');
  assert.equal(attempts,2);
  await page.goto(origin+'?intro=0&rt=1#about');
  await page.waitForSelector('html[data-lighting=direct][data-profile=full] #about [data-placard=active]');
  assert.equal(attempts,4);
  assert.equal(await control.count(),0);
  assert.deepEqual(errors,[]);
  console.log('Live cursor, single lighting path, legacy links and damaged light fallback passed');
}finally{await browser.close()}
