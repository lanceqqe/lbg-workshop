// Real pointer events in a deterministic workshop. Test camera positions in
// the room, including the left approach to LETTERPRESS and the wall tanks.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const dir=process.env.REVIEW_DIR;
if(dir)await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
const errors=[],report={browser:browser.version(),errors};
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,800))});
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const start=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,makeRenderer,loadTransport,gripOf,pieces}=await import('/tools/model-qa.ts');
    const {makeDrag}=await import('/src/workshop/drag.ts');
    const {radial,towerRadius}=await import('/src/workshop/views.ts');
    const camera=new PerspectiveCamera(44,innerWidth/innerHeight,.035,45);
    const {scene,pose,transport}=makeWorkshop(camera,false,{lighting:await loadTransport(),stills:true,clock:()=>.43});
    const output=makeRenderer(false),canvas=output.canvas;
    output.resize(innerWidth,innerHeight);
    document.body.replaceChildren(canvas);
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:1';
    const drag=makeDrag(scene,camera,canvas);
    const station=scene.getObjectByName('station-8'),press=station.getObjectByName('Drawing press');
    const roller=press.getObjectByName('Printer · engraved roller'),web=press.getObjectByName('Printer · web out');
    const shaft=gripOf(roller).hub;
    const a=Math.PI/28,up=new Vector3(0,1,0);
    const world=(x,y,z)=>new Vector3(x,y,z).applyAxisAngle(up,a+Math.PI).add(radial(a,towerRadius-.37,1.92));
    const project=v=>{v.project(camera);return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2]};
    const local=(x,y,z)=>press.localToWorld(new Vector3(x,y,z));
    let t=0,view='press';
    const watch=[];
    scene.traverse(n=>{if(n.isMesh&&n.geometry.attributes.normal&&pieces(n).some(p=>p.mount))watch.push([n,n.geometry])});
    const summary=()=>({
      line:canvas.dataset.line,jams:+canvas.dataset.jams,drag:canvas.dataset.drag,loose:+canvas.dataset.loose,
      load:drag.load(station),phase:shaft.at(0),offset:web.material.map.offset.y,roller:roller.rotation.x,
      hint:document.querySelector('.machine-hint').hidden?'':document.querySelector('.machine-hint').textContent,
      missing:watch.filter(([n,g])=>n.geometry!==g).length,
      looseParts:scene.children.filter(n=>n.name.startsWith('Loose · ')).map(n=>[n.name,...n.position.toArray()]),
    });
    window.step=(n=1,next)=>{
      if(next)view=next;
      for(let i=0;i<n;i++){
        const dt=1/30;t+=dt;
        pose(view==='press'?7:0,1,t);
        camera.clearViewOffset();camera.fov=view==='press'?43:41;camera.updateProjectionMatrix();
        camera.position.copy(view==='press'?local(-.92,1.11,1.32):world(-.085,.97,2.48));
        const aim=view==='press'?local(0,.408,.032):world(0,.827,.1);
        camera.lookAt(aim);camera.userData.focusDistance=camera.position.distanceTo(aim);
        camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);
        drag.tick(dt,true);
      }
      return summary();
    };
    window.step();
    output.prepare(scene,camera);
    window.draw=()=>output.draw(scene,camera);
    window.snapshot=()=>{
      scene.userData.shadowChange=true;
      for(let i=0;i<9;i++)output.draw(scene,camera);
      if(canvas.getContext('webgl2').getError())throw Error('Workshop draw error');
      return canvas.toDataURL('image/jpeg',.963).split(',')[1];
    };
    window.points=()=>({
      web:project(local(-.075,.342,.135)),front:project(local(-.075,.291,.366)),
      roller:project(local(0,.543,.064)),
      tank:project(world(-.376,.66,.269)),neck:project(world(-.2535,1.408,.175)),
      band:project(world(-.35,.343,.296)),
    });
    window.shutdown=()=>{drag.dispose();transport.dispose();output.dispose(scene)};
    return {count:watch.length,pins:window.points()};
  });
  const {mouse,keyboard}=page;
  const step=(n=1,view)=>page.evaluate(([n,view])=>window.step(n,view),[n,view]);
  const render=async name=>{
    const bytes=await page.evaluate(()=>window.snapshot());
    if(dir)await writeFile(dir+'/'+name+'.jpg',Buffer.from(bytes,'base64'));
  };
  const hold=async (xy,shift=false)=>{
    if(shift)await keyboard.down('Shift');
    await mouse.move(...xy);await step();
    await mouse.down();return step();
  };
  const up=async()=>{await mouse.up();await keyboard.up('Shift');return step()};
  const reset=async()=>{await keyboard.press('r');const s=await step(65);assert.equal(s.jams,0);assert.equal(s.line,'running');assert.equal(s.loose,0);assert.equal(s.looseParts.length,0);assert.equal(s.missing,0)};
  const {web,front,roller}=start.pins;
  const delta=front.map((v,i)=>v-web[i]);
  const moveAlong=(k,steps=1)=>mouse.move(web[0]+delta[0]*k,web[1]+delta[1]*k,{steps});
  console.log('Sites',start.count,'paper',web,front,'roller',roller);
  await render('press');
  const touch=await hold(web);
  console.log('Sheet',touch.drag,touch.hint);
  assert.equal(touch.drag,'drive');
  assert.match(touch.hint,/бумаг|paper/i);assert.match(touch.hint,/↘/);
  await step(9);await up();
  const initial=await hold(web);
  let slow;
  for(let i=1;i<=106;i++){
    await moveAlong(.38*i/106);
    slow=await step();
    assert.equal(slow.line,'running','Slow forward rotation counted as a stall');
  }
  assert(slow.offset>initial.offset+.06,'Sheet did not travel');
  assert(Math.abs(slow.roller+slow.offset*Math.PI)<.00001,'Slip at the print nip');
  report.slow={initial,slow};
  console.log('Slow feed',slow.offset-initial.offset,'load',slow.load);
  await render('press-fed');
  await up();
  const roll=await hold(roller);
  assert.equal(roll.drag,'drive');
  await mouse.move(roller[0],roller[1]-59,{steps:30});
  const rolled=await step(4);
  console.log('Roll',rolled.offset-roll.offset,rolled.hint);
  assert(rolled.offset>roll.offset);
  await up();
  for(let i=0;i<12;i++){
    await hold(web);await moveAlong(-.018);await step(2);await up();
  }
  assert.equal((await step()).jams,0);
  const held=await hold(web);
  const warning=await step(54);assert.equal(warning.line,'running');assert.match(warning.hint,/заклинивания|Jam in/);
  const jam=await step(24); // 78 steps at 30 Hz = 2.6 seconds.
  assert.equal(jam.line,'running');assert.equal(jam.jams,1);assert.equal(jam.offset,held.offset);
  await up();const parked=await step(40);
  assert.equal(parked.line,'running');assert.equal(parked.jams,1);assert.equal(parked.offset,held.offset);
  report.hold={warning,jam};await reset();
  let blocked;
  for(let i=0;i<8;i++){
    const before=await hold(web);
    await moveAlong(-1.32,17);
    blocked=await step(11);
    assert.equal(blocked.offset,before.offset,'Reversed printed sheet');
    await up();
    if(blocked.jams)break;
  }
  console.log('Reverse',blocked.line);
  assert.equal(blocked.jams,1);
  assert.equal(blocked.line,'running');
  report.reverse=blocked;await step(31);await render('press-jam');await reset();
  await hold(roller,true);
  await mouse.move(roller[0]-191,roller[1]-45,{steps:11});
  const opened=await step(3);
  console.log('Removed roller',opened.looseParts.map(r=>r[0]));
  assert.equal(opened.jams,1);
  assert.equal(opened.line,'running');
  assert.equal(opened.loose,2);
  assert(opened.looseParts.some(item=>item[0].endsWith('web out')));
  await keyboard.press('Escape');await up();await reset();
  await step(2,'wall');
  const {tank,neck,band}=await page.evaluate(()=>window.points());
  console.log('Tank',tank,'neck',neck,'band',band);
  await render('vessels');
  const pull=async (pin,x=-220)=>{
    const s=await hold(pin,true);
    console.log('Picked',s.drag,s.looseParts.map(v=>v[0]));
    assert.equal(s.drag,'move');
    await mouse.move(pin[0]+x,pin[1]+13,{steps:10});return step(2);
  };
  const lifted=await pull(tank);
  console.log('Falling',lifted.looseParts.map(v=>v[0]));
  assert.equal(lifted.loose,6);
  assert.equal(lifted.jams,0);
  assert(lifted.looseParts.every(([name])=>name.endsWith(' 1')));
  await page.waitForTimeout(320);
  const fallen=await step(19);
  assert(fallen.looseParts.slice(1).every((v,i)=>v[2]<lifted.looseParts[i+1][2]-.049),'A hanging fitting remained');
  await render('vessels-fall');
  await up();const rest=await step(89);
  assert.equal(rest.loose,7);assert.equal(rest.jams,0);
  await render('vessels-rest');
  report.dismantle={lifted,fallen,rest};
  await reset();await render('vessels-restored');
  const one=await pull(band);assert.equal(one.loose,0);await up();
  assert.equal((await step(12)).loose,1);
  const again=await pull(tank);
  assert.equal(again.loose,6);
  await keyboard.press('Escape');await up();assert.equal((await step()).loose,1);
  await reset();
  // The gallery supply pipes are fixed, even with the removal modifier.
  // The vessel and the bands directly below are still removable above.
  const hanging=await hold(neck,true);
  assert.equal(hanging.drag,undefined);
  await mouse.move(neck[0]-220,neck[1]+13,{steps:10});
  assert.equal((await step(3)).loose,0);
  await up();await reset();
  if(process.env.HAND_VIDEO){
    await step(4,'press');
    await page.evaluate(()=>{for(let i=0;i<10;i++)window.draw()});
    // A pointer halo makes the tested drag direction visible in the capture.
    // The clock advances exactly once per recorded frame.
    const codec=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30',
      '-vcodec','mjpeg','-i','pipe:0','-an','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264',
      '-threads','3','-crf','16','-preset','fast','-movflags','+faststart',process.env.HAND_VIDEO],{stdio:['pipe','ignore','inherit']});
    const finished=once(codec,'close');
    await page.evaluate(()=>{
      const dot=document.createElement('div');
      dot.style.cssText='position:fixed;width:19px;height:19px;pointer-events:none;z-index:9;border:2px solid white;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 1px 4px black,0 0 0 4px #986d3c99;display:none';
      for(const name of ['pointerdown','pointerup','pointermove'])addEventListener(name,e=>{
        dot.style.display='block';dot.style.left=e.clientX+'px';dot.style.top=e.clientY+'px';
        dot.style.background=e.buttons?'#f5ad4d':'#271c1244';
      });
      document.body.append(dot);
    });
    const film=async(n,onFrame)=>{
      for(let i=0;i<n;i++){
        if(onFrame)await onFrame((1-Math.cos(Math.PI*(i+1)/n))*.5);
        await page.evaluate(()=>{window.step();window.draw()});
        const image=await page.screenshot({type:'jpeg',quality:96});
        if(!codec.stdin.write(image))await once(codec.stdin,'drain');
      }
    };
    try{
      const {web,front}=start.pins;
      await mouse.move(...web);await film(25);
      await mouse.down();
      await film(66,k=>mouse.move(web[0]+(front[0]-web[0])*k,web[1]+(front[1]-web[1])*k));
      assert.equal((await step()).jams,0);
      await mouse.up();await film(11);
      await mouse.move(...start.pins.roller);await mouse.down();
      await film(83);
      assert.equal((await step()).jams,1);
      await mouse.up();await film(36);
      await keyboard.press('r');await film(43);
      await step(2,'wall');
      const {tank}=await page.evaluate(()=>window.points());
      await mouse.move(...tank);
      await page.evaluate(()=>{for(let i=0;i<10;i++)window.draw()});
      await film(34);
      await keyboard.down('Shift');await mouse.down();
      await film(19,k=>mouse.move(tank[0]-295*k,tank[1]-86*k));
      await film(16);await mouse.up();await keyboard.up('Shift');await film(44);
      assert.equal((await step()).loose,7);
      await keyboard.press('r');await film(45);
      assert.equal((await step()).loose,0);
    }finally{
      codec.stdin.end();
      assert.equal((await finished)[0],0);
    }
    console.log('Recorded',process.env.HAND_VIDEO);
  }
  await page.evaluate(()=>window.shutdown());
  assert.deepEqual(errors,[]);
  console.log('OK',start.count,'registered meshes');
}finally{
  if(dir)await writeFile(dir+'/handling.json',JSON.stringify(report,null,2));
  await browser.close();
}
