// Fixed simulation path for comparing render changes. Wall time includes
// GPU completion at block boundaries. Use frame-budget for real-time FPS.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';

const width=Number(process.env.VIEW_WIDTH??1440),height=Number(process.env.VIEW_HEIGHT??900);
const dpr=Number(process.env.VIEW_DPR??1);
const options={width,height,dpr,seed:Number(process.env.SEED??1729),flyover:!process.argv.includes('--first-person')};
assert(Number.isSafeInteger(options.seed),'Expected an integer SEED');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,480));});
  await page.routeWebSocket('**/*',()=>{});
  await page.goto(new URL('?graphics=off',process.env.DEV_URL??'http://127.0.0.1:5173/').href);
  const result=await page.evaluate(async opts=>{
    let seed=opts.seed;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const {PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,makeRenderer,makeDrag,loadTransport,combustionFor}=await import('/tools/model-qa.ts');
    const {setWorkshopLens}=await import('/src/workshop/views.ts');
    const camera=new PerspectiveCamera(49,innerWidth/innerHeight,.035,45);
    const {scene,pose,placards,transport}=makeWorkshop(camera,false,{stills:true,lighting:await loadTransport(),clock:()=>.62});
    const renderer=makeRenderer(false),{canvas}=renderer;
    renderer.resize(innerWidth,innerHeight);
    setWorkshopLens(camera,innerWidth,innerHeight);
    placards.layout(camera,innerWidth,innerHeight);
    document.body.replaceChildren(canvas);
    const drag=makeDrag(scene,camera,canvas,false),gl=canvas.getContext('webgl2');
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const gpu=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    let calls=0,triangles=0,links=0,clock=0;
    for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
      const raw=gl[name],index=name.includes('Elements')?1:2,instanced=name.endsWith('Instanced');
      gl[name]=function(...args){
        calls++;
        if(args[0]===gl.TRIANGLES)triangles+=args[index]*(instanced?args.at(-1):1)/3;
        return raw.apply(this,args);
      };
    }
    const multi=gl.getExtension('WEBGL_multi_draw');
    if(multi){
      const draw=multi.multiDrawElementsWEBGL;
      multi.multiDrawElementsWEBGL=function(...args){
        calls++;
        for(let i=0;i<args.at(-1);i++)triangles+=args[1][i+args[2]]/3;
        return draw.apply(this,args);
      };
    }
    function step(){
      clock+=1/30;pose(0,1,clock);drag.tick(1/30,true);
    }
    function draw(){
      const state=seed;
      renderer.draw(scene,camera);
      seed=state;
    }
    const pixel=new Uint8Array(4);
    function drain(){
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      if(gl.getError()||gl.isContextLost())throw Error('Invalid WebGL frame');
    }
    const rows=[];
    function measure(name,blocks){
      const ms=[],frames=blocks*8;
      let tickMs=0,drawMs=0;
      drain();calls=triangles=0;
      for(let i=0;i<blocks;i++){
        const start=performance.now();
        for(let f=0;f<8;f++){
          const a=performance.now();step();
          const b=performance.now();draw();
          tickMs+=b-a;drawMs+=performance.now()-b;
        }
        drain();ms.push((performance.now()-start)/8);
      }
      rows.push({name,frames,ms:ms.reduce((sum,t)=>sum+t,0)/blocks,blocks:ms,
        tickMs:tickMs/frames,drawMs:drawMs/frames,calls:Math.round(calls/frames),triangles:Math.round(triangles/frames)});
    }
    step();renderer.prepare(scene,camera);
    await combustionFor(scene).preload();
    if(!transport||!combustionFor(scene).simulated)throw Error('Missing baked light or combustion data');
    for(let i=0;i<10;i++){step();draw();}
    measure('idle',2);
    if(opts.flyover)document.querySelector('.blast-flyover').click();
    seed=opts.seed;clock=0;
    document.querySelector('.test-explosion').click();
    for(let i=0;i<37;i++){step();if(!(i%7))draw();}
    const link=gl.linkProgram;
    gl.linkProgram=function(p){links++;return link.call(this,p);};
    measure('ignition',3);
    while(clock<7.74){step();if(Math.round(clock*30)%12===0)draw();}
    measure('overload',3);
    while(!scene.userData.ruined&&clock<12){step();draw();}
    if(!scene.userData.ruined)throw Error('No rupture');
    measure('blast',6);
    measure('smoke',5);
    while(scene.userData.ruinTime<4.5)step();
    measure('cooling',3);
    while(scene.userData.ruinTime<18)step();
    for(let i=0;i<8;i++){step();draw();}
    measure('settled',2);
    const {fragments,wheelDamage,propDamage,debrisSettled}=scene.userData;
    drag.dispose();transport?.dispose();renderer.dispose(scene);
    return {gpu,fragments,wheelDamage,propDamage,debrisSettled,links,rows};
  },options);
  assert.deepEqual(errors,[]);
  assert(result.fragments>0&&result.debrisSettled);
  assert.equal(result.links,0,'Late WebGL programs');
  if(process.argv[2]&&!process.argv[2].startsWith('-'))
    await writeFile(process.argv[2],JSON.stringify({options,...result},null,2)+'\n');
  console.log(result.gpu,result.fragments+' fragments');
  console.log('Phase        ms/frame   tick   submit   calls   triangles');
  for(const r of result.rows)console.log(r.name.padEnd(12),...[r.ms,r.tickMs,r.drawMs,r.calls,r.triangles].map((n,i)=>i<3?n.toFixed(2).padStart(7):n));
}finally{await browser.close();}
