// Exercise the actual pointer handlers and drive clocks. Render selected
// instants only, so a slow test machine cannot skip the warning stages.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
const review=process.env.REVIEW_DIR;
if(review)await mkdir(review,{recursive:true});

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
const errors=[];
try{
  for(const lite of [true,false]){
    const page=await browser.newPage({viewport:{width:1080,height:720}});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,800));});
    await page.routeWebSocket('**/*',()=>{});
    await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
    const pins=await page.evaluate(async lite=>{
      const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
      const {makeWorkshop,makeRenderer,loadTransport,gripOf,pieces}=await import('/tools/model-qa.ts');
      const {makeDrag}=await import('/src/workshop/drag.ts');
      const {makeLatheJob}=await import('/src/workshop/lathe-job.ts');
      const {planDamage}=await import('/src/workshop/wreckage.ts');
      const camera=new PerspectiveCamera(44,innerWidth/innerHeight,.035,45);
      const {scene,pose,placards,transport}=makeWorkshop(camera,lite,{lighting:lite?null:await loadTransport(),stills:true,clock:()=>.62});
      placards.layout(camera,innerWidth,innerHeight);
      const output=makeRenderer(lite),{canvas}=output;
      output.resize(innerWidth,innerHeight);
      document.body.replaceChildren(canvas);
      canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:1';
      const ceiling=scene.getObjectByName('Hall · ceiling');
      const glass=scene.getObjectByName('Leaded glass · 0');
      const original=[ceiling.material,glass.material];
      const drag=makeDrag(scene,camera,canvas,lite);
      if(ceiling.material.userData.residue!=='hall'||glass.material.userData.residue!=='glass')
        throw Error('Missing overhead or window deposits');
      const actions=document.createElement('div');
      document.body.append(actions);
      const job=makeLatheJob(scene,camera,canvas,actions,drag);
      const station=scene.getObjectByName('station-10');
      const lathe=station.getObjectByName('Finial lathe');
      const wheel=lathe.getObjectByName('Flywheel'),hub=gripOf(wheel).hub;
      const spindle=lathe.getObjectByName('Lathe · live stock');
      const top=station.getObjectByName('Worktop 9');
      if(pieces(top).some(p=>p.kind!=='support'))throw Error('Loose tabletop');
      let coating;
      const finish=top.material.onBeforeCompile;
      top.material.onBeforeCompile=function(shader,renderer){
        finish.call(this,shader,renderer);
        coating=shader.uniforms;
      };
      const profile=()=>{
        // Measure the whole stock, independently of vertex buffer layout.
        const xyz=new Uint32Array(spindle.geometry.attributes.position.array.buffer);
        let hash=0x811c9dc5;
        for(const word of xyz)hash=Math.imul(hash^word,16777619);
        return hash;
      };
      let seconds=0,anchor,travel=0;
      function frame(dt){
        seconds+=dt;
        job.update(dt,true);
        pose(9,1,seconds);
        if(!job.open()&&!scene.userData.ruined&&!scene.userData.cascade){
          camera.position.set(0,2.09,2.39);station.localToWorld(camera.position);
          camera.lookAt(station.localToWorld(new Vector3(0,1.41,0)));
          camera.updateMatrixWorld(true);
        }
        job.apply();
        drag.tick(dt,!job.transition());
        if(anchor){
          travel=Math.max(travel,camera.position.distanceTo(anchor.position));
          if(!anchor.flyover){
            if(travel>1e-6||!camera.projectionMatrix.equals(anchor.lens))throw Error('First-person view drifted');
            if(!scene.userData.ruined&&camera.quaternion.angleTo(anchor.rotation)>1e-6)
              throw Error('First-person view turned without input');
          }
        }
      }
      frame(0);
      scene.updateMatrixWorld(true);
      output.prepare(scene,camera);
      const gl=canvas.getContext('webgl2');
      const render=()=>{
        output.draw(scene,camera);
        if(gl.getError())throw Error('WebGL error');
      };
      render();
      if(scene.getObjectByName('Ash · cooling flakes')||scene.getObjectByName('Bearing · oil fire'))
        throw Error('Warm-up effects left in the workshop');
      const project=(node,v=new Vector3())=>{
        node.localToWorld(v).project(camera);
        return [(1+v.x)*innerWidth/2,(1-v.y)*innerHeight/2];
      };
      const plans=new Set();
      for(let i=0;i<36;i++){
        const plan=planDamage(scene,station,wheel.getWorldPosition(new Vector3())).filter(s=>s.root.name.startsWith('station-'));
        if(new Set(plan.map(s=>s.damage)).size!==3)throw Error('Missing damage tier');
        plans.add(plan.map(s=>s.damage).join());
      }
      if(plans.size<3)throw Error('Replayed damage map');
      window.step=(n)=>{
        for(let i=0;i<n;i++)frame(.04);
        const smoke=scene.userData.smoke[0],centre=wheel.getWorldPosition(new Vector3());
        return {line:canvas.dataset.line,loose:canvas.dataset.loose,drag:canvas.dataset.drag,
          job:document.querySelector('.craft-controls').dataset.step,stock:project(spindle),
          progress:document.querySelector('progress').value,
          sparks:scene.getObjectByName('Feed stop · sparks').visible,phase:hub.at(0),load:drag.load(station),
          cut:profile(),smoke:smoke.w,
          bearingGap:centre.distanceTo(smoke)};
      };
      async function recover(){
        const loss=gl.getExtension('WEBGL_lose_context');
        if(!loss)throw Error('Context loss extension unavailable');
        const restored=new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('No WebGL recovery')),7000);
          canvas.addEventListener('webglcontextlost',event=>{
            event.preventDefault();
            setTimeout(()=>loss.restoreContext(),50);
          },{once:true});
          canvas.addEventListener('webglcontextrestored',()=>{clearTimeout(timer);resolve();},{once:true});
        });
        loss.loseContext();await restored;
        output.prepare(scene,camera);
        window.step(1);render();
      }
      window.blast=async ({restoreFirst,flyover,record})=>{
        const states={};
        function snapshot(name){
          if(record)states[name]=canvas.toDataURL('image/jpeg',.973).split(',')[1];
        }
        const test=document.querySelector('.test-explosion');
        const mode=document.querySelector('.blast-flyover');
        if(mode.getAttribute('aria-pressed')!=='false'||canvas.dataset.blastView!=='first-person')
          throw Error('Expected a first-person start');
        render();
        if(restoreFirst)await recover();
        const link=gl.linkProgram;
        let newPrograms=0;
        gl.linkProgram=function(program){newPrograms++;return link.call(this,program);};
        test.click();window.step(73);
        if(!scene.userData.cascade||!scene.getObjectByName('Bearing · oil fire'))throw Error('Missing ignition');
        render();snapshot('valve');
        test.click();window.step(90);
        if(scene.userData.cascade||scene.getObjectByName('Bearing · oil fire')||canvas.dataset.line!=='running')throw Error('Failed cancellation');
        if(!coating||coating.depositAge.value>=0||coating.deposits.value)throw Error('Residue before rupture');
        if(flyover)mode.click();
        if(mode.getAttribute('aria-pressed')!==String(flyover))throw Error('Wrong camera mode');
        anchor={flyover,position:camera.position.clone(),rotation:camera.quaternion.clone(),lens:camera.projectionMatrix.clone()};
        test.click();
        for(let i=0;i<300&&!scene.userData.ruined;i++)frame(.04);
        if(canvas.dataset.line!=='ruptured')throw Error('Missing rupture');
        const vent=scene.getObjectByName('Line failure · plume');
        const outlets=[1,2,3].map(i=>scene.getObjectByName('Steam outlet '+i).getWorldPosition(new Vector3()));
        if(!outlets.some(p=>p.distanceTo(vent.position)<.001))throw Error('Flash moved away from the outlet');
        const source=vent.position.clone();
        render();snapshot('opening');
        window.step(9);render();snapshot('trip');
        if(!vent.position.equals(source))throw Error('Drifting pressure source');
        const ash=scene.getObjectByName('Ash · cooling flakes').geometry;
        const sources=Object.entries(scene.userData.damage);
        const expected=sources.reduce((n,[name,damage])=>
          n+(name==='central-engine'?10:damage==='ash'?4:1),0)*(lite?22:54);
        if(ash.drawRange.count!==expected||ash.attributes.position.count<expected)
          throw Error('Incomplete ash emission');
        const fragments=scene.children.filter(n=>n.name.startsWith('Wreckage · '));
        const initial=fragments.map(n=>n.position.clone());
        window.step(43);render();snapshot('scatter');
        const moved=fragments.filter((n,i)=>n.position.distanceTo(initial[i])>.35).length;
        if(moved<55||fragments.some(n=>n.matrixWorld.elements.some(x=>!Number.isFinite(x))))throw Error('Invalid fragment flight');
        const missing=[];
        for(const [name,damage] of Object.entries(scene.userData.damage)){
          if(damage!=='ash')continue;
          missing.push(name);
          scene.getObjectByName(name).traverseVisible(n=>{if(n.isMesh)throw Error('Intact casting at '+name);});
        }
        if(missing.length<2||!scene.getObjectByName('Ash · scorched landings'))throw Error('Missing ash');
        window.step(85);render();
        if(document.querySelector('.restart-workshop').hidden)throw Error('Missing restart');
        const total=Number(canvas.dataset.fragments);
        window.step(400);render();snapshot('rest');
        if(flyover&&(travel<10||Math.abs(camera.position.y-6.34)>.01))throw Error('Lost cinematic sweep or reveal');
        if(!flyover&&camera.quaternion.angleTo(anchor.rotation)>1e-6)throw Error('Residual impact shake');
        gl.linkProgram=link;
        if(!scene.userData.debrisSettled)throw Error('Debris still moving');
        if(newPrograms)throw Error('Late effect shader links '+newPrograms);
        if(scene.userData.smoke.some(v=>v.w!==0))throw Error('Orphan smoke');
        const exposure=coating.deposits.value;
        if(coating.depositAge.value<6.2||!exposure?.image.data.some((v,i)=>i%4===0&&v>90))
          throw Error('Missing settled ash after smoke cleared');
        for(const [name,damage] of Object.entries(scene.userData.damage)){
          if(!name.startsWith('station-')||damage!=='stripped')continue;
          const bench=scene.getObjectByName(name);
          const id='Worktop '+(Number(name.slice(8))-1);
          const fallen=scene.getObjectByName('Wreckage · '+id);
          const top=fallen?.getObjectByName(id);
          if(!top?.visible||top.material.userData.residue!=='iron'||bench.getObjectByName(id))
            throw Error('Expected detached, scorched worktop at '+name);
          if(bench.getObjectByName('Cast trestle'))throw Error('Intact support at '+name);
        }
        const {wheelDamage:wheels,propDamage:props,globeShards}=scene.userData;
        if(!wheels.split||!wheels.chipped||wheels.pieces<2*wheels.split)
          throw Error('Missing wheel fracture '+JSON.stringify(wheels));
        if(![12,14,16].includes(globeShards)||scene.getObjectByName('Tower · globe')?.visible||
           fragments.filter(n=>n.name==='Wreckage · Globe · enamel shard'&&n.visible).length!==globeShards)
          throw Error('Globe did not break');
        if(!props.cabinet||!props.instrument||!props.case||!props.panel||!props.bend)
          throw Error('Missing gallery damage '+JSON.stringify(props));
        if(scene.getObjectByName('Optics stand').children.some(n=>n.isMesh&&n.visible))
          throw Error('Intact optics table');
        const cabinets=fragments.filter(n=>n.name==='Wreckage · cabinet');
        if(cabinets.length!==12||cabinets.some(n=>Math.abs(n.matrixWorld.elements[5])>.002))
          throw Error('Cabinets failed to topple');
        const crown=scene.getObjectByName('Hall · crown');
        if(crown.position.y>6.18||fragments.filter(n=>n.name.startsWith('Wreckage · Crown · stay')).length!==1)
          throw Error('Crown stayed level or lost its remaining supports');
        if(scene.children.some(n=>n.name.startsWith('Hall · gas pendant')&&Math.hypot(n.rotation.x,n.rotation.z)>.005))
          throw Error('Gas pendants did not come to rest');
        if(fragments.some(n=>n.matrixWorld.elements.some(x=>!Number.isFinite(x))))
          throw Error('Invalid settled debris');
        // A settled room caches the window shadows. Real context restoration
        // invalidates these textures even though the lens and casters are still.
        if(!lite&&!canvas.classList.contains('direct-light')&&gl.getExtension('WEBGL_lose_context')){
          const updated=new Set(),windows=new Set();
          scene.traverse(node=>{
            if(node.isSpotLight&&node.map&&node.castShadow)windows.add(node.shadow.camera);
            if(!node.isMesh||!node.castShadow)return;
            const before=node.onBeforeShadow;
            node.onBeforeShadow=function(...args){
              const shadowCamera=args[3];
              if(windows.has(shadowCamera))updated.add(shadowCamera);
              before.apply(this,args);
            };
          });
          window.step(1);render();
          if(updated.size)throw Error('Settled shadows still redrawing');
          await recover();
          const solar=[...windows][0];
          if(windows.size!==1||!solar.isOrthographicCamera||!updated.has(solar)||
             updated.size!==windows.size||coating.deposits.value!==exposure)
            throw Error('Lost cached shadows or residue on recovery, window updates '+updated.size);
          updated.clear();
          window.step(1);render();
          if(updated.size)throw Error('Shadows did not settle again');
        }
        let disposed=false;
        exposure.addEventListener('dispose',()=>{disposed=true;});
        job.dispose();drag.dispose();
        if(!disposed||ceiling.material!==original[0]||glass.material!==original[1])throw Error('Leaked coating');
        // Inspect GL while it is still valid. The renderer explicitly relinquishes
        // a retired canvas, after which getError reports CONTEXT_LOST_WEBGL.
        const release=gl.getExtension('WEBGL_lose_context'),lose=release?.loseContext;
        let retired=false;
        if(release)release.loseContext=function(){
          if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw Error('WebGL error before canvas retirement');
          retired=true;
          return lose.call(this);
        };
        try{
          transport?.dispose();output.dispose(scene);
          const error=gl.getError();
          if(release?(!retired||!gl.isContextLost()||error!==gl.CONTEXT_LOST_WEBGL):error!==gl.NO_ERROR)
            throw Error('Unexpected WebGL state on release '+error);
          if(canvas.isConnected)throw Error('Retired canvas still attached');
        }finally{if(release)release.loseContext=lose}
        return {total,moved,missing,plans:plans.size,travel,states};
      };
      return {table:project(top,new Vector3(.84,0,.471)),stock:project(spindle),load:project(lathe.getObjectByName('Load needle'))};
    },lite);
    const step=n=>page.evaluate(n=>window.step(n),n);
    const {mouse}=page;
    await page.keyboard.down('Shift');
    await mouse.move(...pins.table);await mouse.down();await mouse.move(pins.table[0]-92,pins.table[1]);
    const table=await step(46);
    assert.equal(table.drag,undefined,'Structural worktop picked');
    assert.equal(table.smoke,0);assert.equal(table.line,'running');assert.equal(table.loose,'0');
    await mouse.up();await page.keyboard.up('Shift');
    await mouse.move(...pins.load);await mouse.down();
    const dial=await step(54);
    assert.equal(dial.drag,'drive');assert.equal(dial.line,'running');assert.equal(dial.smoke,0);
    await mouse.up();
    // Even a violent single swipe is rate-limited. Leave the drive alone
    // and the accumulated load should disappear without a repair.
    await mouse.move(...pins.stock);await mouse.down();
    await mouse.move(pins.stock[0],pins.stock[1]-345);
    await mouse.up();
    const swipe=await step(11);
    assert(swipe.load>.15&&swipe.load<.4);assert.equal(swipe.line,'running');
    const cooled=await step(62);
    assert.equal(cooled.load,0);assert.equal(cooled.smoke,0);
    await mouse.move(...pins.stock);await mouse.down();
    const start=await step(1);
    assert.equal(start.drag,'drive');
    for(const [i,distance] of [8,113,230,368].entries()){
      await mouse.move(pins.stock[0],pins.stock[1]-distance,{steps:5});
      const state=await step(10);
      assert.equal(state.phase,start.phase,'Reverse drive changed phase');
      assert.equal(state.cut,start.cut,'Reversed a cut');
      if(i===0)assert(state.load<.08);
      if(i===1)assert(state.load>.15&&state.load<.5);
      if(i===2)assert(state.sparks);
      assert.equal(state.line,i===3?'braking':'running');
    }
    await mouse.up();
    const stopped=await step(31);
    assert(stopped.smoke>0&&stopped.bearingGap<.001,'Smoke did not follow the bearing');
    await page.keyboard.press('r');
    const repaired=await step(45);
    assert.equal(repaired.line,'running');assert.equal(repaired.load,0);
    assert.equal(repaired.cut,start.cut);
    // The five-step job uses a separate clutch. Force the same stock
    // backwards before and after fitting the bearings, then finish it.
    await page.evaluate(()=>document.querySelector('.make-part').click());
    await step(20);
    const key=key=>page.keyboard.press(key);
    await key('Enter');assert.equal((await step(30)).job,'clamp');
    await key('Enter');assert.equal((await step(20)).job,'cut');
    await page.keyboard.down('Space');await step(19);await page.keyboard.up('Space');
    async function jamAndRecover(stage){
      const before=await step(2);
      assert.equal(before.job,stage);
      const [x,y]=before.stock;
      for(let i=0;i<3;i++){
        await mouse.move(x,y);await mouse.down();await mouse.move(x,y-114,{steps:5});await mouse.up();
        const state=await step(11);
        assert.equal(state.job,stage);assert.equal(state.progress,before.progress);
        assert.equal(state.line,i<2?'running':'braking');
      }
      await key('r');
      const after=await step(38);
      assert.equal(after.line,'running');assert.equal(after.job,stage);
      assert.equal(after.progress,before.progress);
      return after.stock;
    }
    await jamAndRecover('cut');
    await page.keyboard.down('Space');await step(115);await page.keyboard.up('Space');
    const fit=await jamAndRecover('fit');
    await mouse.click(...fit);await step(30);
    await jamAndRecover('ready');
    await key('Enter');
    const done=await step(134);
    assert.equal(done.job,'done');assert.equal(done.progress,1);
    await key('Escape');await step(20);
    const outcome=await page.evaluate(options=>window.blast(options),{
      record:!!review,restoreFirst:process.argv.includes('--restore-first'),flyover:process.argv.includes('--flyover'),
    });
    for(const [key,image] of Object.entries(outcome.states))await writeFile(review+'/'+(lite?'lite-':'full-')+key+'.jpg',Buffer.from(image,'base64'));
    delete outcome.states;
    assert(outcome.total>(lite?450:960));
    console.log(lite?'lite':'full',outcome);
    await page.close();
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
