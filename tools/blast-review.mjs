// Capture the real workshop at repeatable simulation times. No test controls,
// fixed clock or RNG override are included in the application bundle.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const folder=process.argv[2]??'/tmp/workshop-blast';
const ignition=process.argv.includes('--ignition');
const options={
  start:Number(process.env.START??(ignition ? .5 : 1/60)),duration:Number(process.env.DURATION??4),
  width:Number(process.env.WIDTH??1440),height:Number(process.env.HEIGHT??900),
  dpr:Number(process.env.VIEW_DPR??1),
  seed:Number(process.env.SEED??1729),station:Number(process.env.STATION??0),
  flyover:!process.argv.includes('--first-person'),
  views:(process.env.VIEWS??'live').split(','),
  passes:Number(process.env.PASSES??2),
  fps:Number(process.env.FPS??0),ignition,freeze:Number(process.env.FREEZE??0),
  fallback:process.argv.includes('--fallback'),replay:process.argv.includes('--replay'),
};
const defaults=ignition?'0.54,1.18,1.32,1.46,1.58,1.72,1.96,2.32,2.66,3.1,4.4,6.3,7.1,8.7':
  '0.017,0.067,0.15,0.26,0.4,0.61,0.82,1.05,1.4,1.85,2.6,3.7,6,10,15';
const times=options.fps?Array.from({length:Math.ceil(options.duration*options.fps)},
  (_,i)=>options.start+i/options.fps)
  :(process.env.TIMES??defaults).split(',').map(Number);
assert(times.every((n,i)=>n>0&&(!i||times[i-1]<n)));
assert(!options.freeze||options.fps,'FREEZE expects a moving camera sequence');
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:options.width,height:options.height},deviceScaleFactor:options.dpr});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const state=await page.evaluate(async opts=>{
    let seed=opts.seed;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,makeRenderer,makeDrag,loadTransport,combustionFor}=await import('/tools/model-qa.ts');
    const {setWorkshopLens}=await import('/src/workshop/views.ts');
    const camera=new PerspectiveCamera(49,innerWidth/innerHeight,.035,45);
    const stage=makeWorkshop(camera,false,{stills:true,lighting:await loadTransport(),clock:()=>.62});
    const {scene,pose,placards}=stage;
    const renderer=makeRenderer(false),{canvas}=renderer;
    renderer.resize(innerWidth,innerHeight);
    document.body.replaceChildren(canvas);
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:1';
    setWorkshopLens(camera,innerWidth,innerHeight);
    placards.layout(camera,innerWidth,innerHeight);
    const drag=makeDrag(scene,camera,canvas,false);
    const gl=canvas.getContext('webgl2');
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    let clock=0;
    function step(dt){
      clock+=dt;
      pose(opts.station,1,clock);
      drag.tick(dt,true);
    }
    const render=()=>{
      renderer.draw(scene,camera);
      const error=gl.getError();
      if(error)throw Error('WebGL error '+error);
    };
    step(0);
    renderer.prepare(scene,camera);render();render();
    const link=gl.linkProgram;
    let links=0;
    gl.linkProgram=function(program){links++;return link.call(this,program)};
    if(opts.fallback){
      const Worker=window.Worker;
      window.Worker=class extends Worker{
        constructor(url,opts){
          if(String(url).includes('combustion-worker'))throw Error('Worker deliberately blocked in QA');
          super(url,opts);
        }
      };
    }
    if(opts.flyover)document.querySelector('.blast-flyover').click();
    const test=document.querySelector('.test-explosion');
    const gas=combustionFor(scene);
    if(!gas)throw Error('No combustion pass');
    const runs=[];
    if(opts.replay){
      const live={Buffer:0,Texture:0,Framebuffer:0,Program:0};
      // Camera changes can expose a steam vent or a wheel for the first
      // time. Track one upload per pre-existing attribute separately.
      const original=new WeakSet(),existing=new Set(),bound=new Map();
      scene.traverse(n=>{
        if(!n.geometry)return;
        for(const a of Object.values(n.geometry.attributes))original.add(a.array);
        if(n.geometry.index)original.add(n.geometry.index.array);
      });
      const bind=gl.bindBuffer,upload=gl.bufferData;
      gl.bindBuffer=function(target,buffer){
        bound.set(target,buffer);return bind.call(this,target,buffer);
      };
      gl.bufferData=function(target,data,...args){
        if(original.delete(data))existing.add(bound.get(target));
        return upload.call(this,target,data,...args);
      };
      for(const kind of Object.keys(live)){
        const tracked=new WeakSet(),create=gl['create'+kind],del=gl['delete'+kind];
        gl['create'+kind]=function(...args){
          const object=create.apply(this,args);
          if(object){tracked.add(object);live[kind]++;}
          return object;
        };
        gl['delete'+kind]=function(object){
          if(kind==='Buffer')existing.delete(object);
          if(tracked.delete(object))live[kind]--;
          return del.call(this,object);
        };
      }
      const children=scene.children.length;
      for(let i=0;i<4;i++){
        test.click();
        await gas.preload();
        for(let j=0;j<216;j++){step(.04);if(j%36===0)render();}
        render();
        const fires=scene.children.filter(n=>n.name==='Bearing · oil fire'&&n.visible);
        if(!fires.length||scene.userData.ruined)throw Error('Expected a live, cancellable fire');
        const sources=fires.map(n=>n.position.toArray().map(x=>+x.toFixed(2)));
        test.click();
        for(let j=0;j<40;j++)step(.04);
        render();
        if(scene.getObjectByName('Bearing · oil fire')||scene.getObjectByName('Stalled bearing · smoke')||
           scene.userData.firePower||scene.userData.cascade||scene.userData.smoke.some(c=>c.w)||
           canvas.dataset.line!=='running')throw Error('Cancellation left an active effect');
        const resources={...live,Buffer:live.Buffer-existing.size};
        runs.push({sources,extraChildren:scene.children.length-children,sceneUploads:existing.size,resources});
      }
      if(runs.some(r=>r.extraChildren!==0))
        throw Error('Scene children accumulated after cancellation');
      if(runs.slice(2).some(r=>Object.keys(live).some(k=>r.resources[k]>runs[1].resources[k])))
        throw Error('GPU allocations grew '+JSON.stringify(runs));
      if(new Set(runs.map(r=>JSON.stringify(r.sources))).size<2)throw Error('Identical fires across replays');
      clock=0;step(0);
    }
    seed=opts.seed;
    test.click();
    const randomState=seed;
    await gas.preload();
    if(gas.simulated===opts.fallback)throw Error('Unexpected combustion data availability');
    render();
    seed=randomState;
    if(opts.ignition){
      while(!scene.getObjectByName('Bearing · oil fire')&&clock<2)step(1/60);
    }else{
      while(!scene.userData.ruined&&clock<11)step(1/60);
      if(!scene.userData.ruined)throw Error('Expected rupture');
    }
    const vent=scene.getObjectByName(opts.ignition?'Bearing · oil fire':'Line failure · plume');
    const base=new PerspectiveCamera();
    const f=vent.position.clone(),centre=new Vector3(0,0,-4);
    const axis=f.clone().sub(centre).setY(0).normalize();
    const side=new Vector3(axis.z,0,-axis.x);
    const lip=scene.getObjectByName('Steam outlet 1').getWorldPosition(new Vector3());
    const outside=lip.clone().sub(centre).setY(0).normalize();
    const target=opts.ignition?f.clone().add(new Vector3(0,.36,0)):centre.clone().lerp(f,.57).setY(f.y-.1);
    function position(view,time){
      if(view==='live')return;
      camera.clearViewOffset();
      camera.fov=view==='close'?37:view==='side'?53:49;
      camera.updateProjectionMatrix();
      if(view==='plinth'||view==='wreck'||view==='gallery'||view==='store'||view==='landing'){
        const angle=view==='store'?7.5*Math.PI/14:view==='landing'?69*Math.PI/180:55*Math.PI/180;
        const delta=new Vector3(Math.sin(angle),0,Math.cos(angle));
        const focus=centre.clone();
        if(view==='plinth'||view==='wreck'){
          const close=view==='wreck';
          camera.position.copy(centre).add(new Vector3(close?1.71:1.38,close?2.37:3.93,close?1.07:3.37));
          focus.y=.71;
        }else{
          const inner=view==='landing';
          camera.position.copy(centre).addScaledVector(delta,inner?4.86:7.24);
          camera.position.y=inner?3.14:4.04;
          focus.addScaledVector(delta,inner?8.05:view==='store'?12.04:10.91);
          focus.y=inner?2.08:2.79;
        }
        camera.lookAt(focus);camera.updateMatrixWorld(true);return;
      }
      if(view==='valve'){
        camera.position.copy(lip).addScaledVector(outside,3.05).add(new Vector3(.58,.81,.47));
        camera.lookAt(lip.x,lip.y+.43,lip.z);
        camera.updateMatrixWorld(true);
        return;
      }
      if(view==='orbit'){
        const s=Math.max(0,Math.min(1,(time-opts.start)/opts.duration)),u=s*s*(3-2*s);
        const yaw=-.8+2.03*u,r=2.31-.33*Math.sin(u*Math.PI);
        camera.position.copy(target).addScaledVector(axis,r*Math.cos(yaw)).addScaledVector(side,r*Math.sin(yaw));
        camera.position.y=f.y+.57+.37*(1.-u);
        target.y=f.y+.302+.153*u;
      }
      else if(view==='bearing')camera.position.copy(target).addScaledVector(axis,2.36).addScaledVector(side,.49).setY(f.y+.61);
      else if(view==='macro')camera.position.copy(target).addScaledVector(axis,1.79).addScaledVector(side,-.83).setY(f.y+.46);
      else if(view==='flank')camera.position.copy(target).addScaledVector(axis,.36).addScaledVector(side,2.44).setY(f.y+.76);
      else if(view==='close')camera.position.copy(target).addScaledVector(axis,5.65).addScaledVector(side,-1.7).setY(3.96);
      else if(view==='side')camera.position.copy(centre).addScaledVector(side,8.2).setY(3.17);
      else if(view==='high')camera.position.copy(centre).addScaledVector(side,-5.52).addScaledVector(axis,6.8).setY(7.33);
      else throw Error('Unknown view '+view);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
    }
    window.shot=(time,view)=>{
      const age=()=>opts.ignition?clock:scene.userData.ruinTime;
      const simulationTime=opts.freeze||time;
      while(simulationTime-age()>1e-7)step(Math.min(1/60,simulationTime-age()));
      base.copy(camera,false);
      position(view,time);
      for(let i=0;i<(opts.fps?1:opts.passes);i++)render();
      const data=canvas.toDataURL('image/jpeg',opts.fps ? .964 : .983).split(',')[1];
      camera.copy(base,false);
      return {data,age:age(),links};
    };
    window.release=()=>{drag.dispose();stage.transport?.dispose();renderer.dispose(scene)};
    return {gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),clock,origin:f.toArray(),fragments:scene.userData.fragments,
      plan:scene.userData.damage,wheels:scene.userData.wheelDamage,props:scene.userData.propDamage,shell:scene.userData.globeShards,runs};
  },options);
  console.log(state);
  for(const [index,time] of times.entries()){
    for(const view of options.views){
      const result=await page.evaluate(([t,v])=>window.shot(t,v),[time,view]);
      assert.ok(Math.abs(result.age-(options.freeze||time))<.001,'Simulation clock mismatch');
      const name=view+'-'+String(options.fps?index:Math.round(time*1000)).padStart(5,'0')+'.jpg';
      await writeFile(join(folder,name),Buffer.from(result.data,'base64'));
      if(!options.fps||index%30===0)console.log(name,'new programs',result.links);
      assert.equal(result.links,0,'Shader compiled during rupture');
      assert.deepEqual(errors,[]);
    }
  }
  await page.evaluate(()=>window.release());
  await writeFile(join(folder,'capture.json'),JSON.stringify({options,times,state},null,2)+'\n');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
