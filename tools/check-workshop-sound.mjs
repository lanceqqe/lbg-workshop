import { activatePanel } from './panel-actions.mjs';
// Exercise the production audio graph and the same merged triangle ranges
// used by the gallery. Run with vite dev and vite preview on the usual ports.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base=process.env.BASE_URL??'http://127.0.0.1:4173/';
const dev=process.env.DEV_URL??'http://127.0.0.1:5173/';
const cues=JSON.parse(await readFile('src/site/sounds/clips.json','utf8'));
const files=new Set(Object.values(cues).map(c=>c[0]));
const errors=[];

async function open(browser,url,hash){
  const page=await browser.newPage({viewport:{width:1184,height:740}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('recording unavailable'))errors.push(m.text().slice(0,300))});
  await page.routeWebSocket('**/*',()=>{});
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(/^https?:/.test(u)&&!u.startsWith(url)){errors.push(u);return r.abort();}
    return r.continue();
  });
  await page.addInitScript(cues=>{
    const raw=new WeakMap(),names=new WeakMap(),ctx=AudioContext.prototype;
    const array=Response.prototype.arrayBuffer,decode=ctx.decodeAudioData,start=AudioBufferSourceNode.prototype.start;
    const qa=window.qa={events:[],errors:[],loaded:[],live:new Map()};
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(dest,...args){
      if(dest===this.context.destination&&this instanceof WaveShaperNode){
        const split=this.context.createChannelSplitter(2);
        connect.call(this,split);
        const samples=new Float32Array(16384);
        const meters=[0,1].map(c=>{
          const meter=this.context.createAnalyser();meter.fftSize=samples.length;
          split.connect(meter,c);return meter;
        });
        qa.peak=0;
        qa.read=()=>{
          let peak=0;
          for(const meter of meters){
            meter.getFloatTimeDomainData(samples);
            for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]));
          }
          qa.peak=Math.max(qa.peak,peak);return peak;
        };
        setInterval(qa.read,128);
      }
      return connect.call(this,dest,...args);
    };
    Response.prototype.arrayBuffer=async function(){
      const bytes=await array.call(this);raw.set(bytes,this.url);return bytes;
    };
    ctx.decodeAudioData=async function(bytes,...params){
      const u=raw.get(bytes),buffer=await decode.call(this,bytes,...params);
      const name=new URL(u).pathname.split('/').pop().replace(/-[\w-]{8}(?=\.(mp3|wav)$)/,'');
      names.set(buffer,name);qa.loaded.push(name);
      for(const [cue,[file,t,len]] of Object.entries(cues))if(name===file&&t+len>buffer.duration+.001)qa.errors.push(cue+' extends past EOF');
      return buffer;
    };
    AudioBufferSourceNode.prototype.start=function(...args){
      const name=names.get(this.buffer);
      const offset=this.loop?this.loopStart:args[1];
      const cue=Object.entries(cues).find(([,c])=>c[0]===name&&offset>=c[1]-.00001&&offset<c[1]+c[2]);
      if(!cue)qa.errors.push('Playback without local recording: '+String(name));
      qa.events.push(cue?.[0]);qa.live.set(this,cue?.[0]);
      this.addEventListener('ended',()=>qa.live.delete(this),{once:true});
      return start.apply(this,args);
    };
    ctx.createOscillator=()=>{qa.errors.push('Unexpected oscillator');throw Error('Synthesis disabled')};
  },cues);
  await page.goto(url+hash);
  return page;
}
async function loaded(page){
  await page.waitForFunction(n=>window.qa.loaded.length>=n,files.size,{timeout:25000});
  const d=await page.evaluate(()=>({files:qa.loaded,errors:qa.errors}));
  assert.deepEqual(d.errors,[]);assert.deepEqual(new Set(d.files),files);
  assert.equal(d.files.length,files.size);
}
const hits=page=>page.evaluate(()=>qa.events.splice(0));
async function gallery(browser){
  const page=await open(browser,dev,'?graphics=off&lang=ru');
  await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,gripOf}=await import('/tools/model-qa.ts');
    const {makeDrag}=await import('/src/workshop/drag.ts');
    const {createWorkshopSound}=await import('/src/site/workshop-sound.ts');
    const {radial,towerRadius}=await import('/src/workshop/views.ts');
    const camera=new PerspectiveCamera(48,innerWidth/innerHeight,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true});
    const sound=createWorkshopSound(),canvas=document.createElement('canvas');
    const enable=document.createElement('button');enable.textContent='Start';
    document.body.replaceChildren(canvas,enable);
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%';
    enable.style.cssText='position:fixed;top:0;left:0;z-index:100';
    enable.onclick=()=>sound.toggle();
    sound.available(true);
    pose(9,1,2);scene.updateMatrixWorld(true);
    scene.userData.walking=true;scene.userData.walkFocus=9;scene.userData.walkLight=0;
    qa.picks=[];qa.drops=[];
    const drag=makeDrag(scene,camera,canvas,false,{...sound,
      grab(root,p,item){qa.picks.push([item.part?.object.name??item.drive?.node.name,item.surface??'mounted',item.part?.acoustic]);sound.grab(root,p,item)},
      contact(part,surface,speed,p,hit){qa.drops.push([part.object.name,surface,Math.round(speed*10),part.acoustic]);sound.contact(part,surface,speed,p,hit)}
    });
    const up=new Vector3(0,1,0);
    const world=(i,x,y,z)=>{
      const a=(i+.5)*Math.PI/14;
      return new Vector3(x,y,z).applyAxisAngle(up,a+Math.PI).add(radial(a,towerRadius-.37,1.92));
    };
    const loose=()=>scene.children.filter(n=>n.name.startsWith('Loose · '));
    qa.tick=(n=1)=>{
      for(let k=0;k<n;k++){drag.tick(1/60,true);sound.frame(scene,camera,9,1/60)}
      scene.updateMatrixWorld(true);
      return {drag:canvas.dataset.drag,loose:loose().map(o=>o.name),picks:qa.picks.splice(0),drops:qa.drops.splice(0),sounds:qa.events.splice(0)};
    };
    qa.aim=([i,x,y,z])=>{
      const p=i<0?loose()[0].position:world(i,x,y,z);
      camera.position.copy(i<0?p.clone().add(new Vector3(.035,.60,.065)):world(i,x,y+.014,1.15));
      camera.lookAt(p);camera.updateMatrixWorld(true);qa.tick();
    };
    qa.turn=name=>{
      const node=scene.getObjectByName(name),drive=node&&gripOf(node);
      if(!drive)throw Error('Missing control '+name);
      const point=node.getWorldPosition(new Vector3());
      qa.events.length=0;
      sound.grab(node,point,{drive});
      const grab=qa.events.splice(0);
      sound.move('turn',.4,point);
      const turn=qa.events.splice(0);
      sound.release();
      return {name,grab,turn};
    };
    qa.close=()=>{drag.dispose();sound.dispose()};
  });
  await page.locator('button',{hasText:'Start'}).click();
  await loaded(page);
  const tick=n=>page.evaluate(n=>qa.tick(n),n);
  const pick=async(point,shift=false)=>{
    await page.evaluate(point=>qa.aim(point),point);
    await page.mouse.move(592,370);
    if(shift)await page.keyboard.down('Shift');
    await page.mouse.down();
    const state=await tick();
    if(shift)await page.keyboard.up('Shift');
    return state;
  };
  for(const point of [[7,-.28,.76,.339],[7,-.28,.085,.339],[5,0,1.26,.245],[5,.68,1.48,.27],[5,.192,1.77,.2]]){
    for(const shift of [false,true]){
      const state=await pick(point,shift);
      await page.mouse.up();
      assert(!state.drag&&!state.picks.length,'Fixed shelf or pipe selected '+JSON.stringify({point,shift,state}));
    }
  }
  const cases=[
    ['book',[7,-.28,1.038,.27],/^binding/,/^pages/],
    ['case',[7,-.28,.596,.33],/^wood(Tap|Stop)$/,/^board[1-4]$/],
    ['wrench',[10,-.79-.161*1.67,.734+.217*1.67,-.262+.047*1.67],/^(grip|lift)/,/^key/],
    ['driver',[10,-.79+.061*1.67,.734+.197*1.67,-.262+.053*1.67],/^lift/,/^nut/],
  ];
  const sequences=new Set();
  for(const [name,point,grab,drop] of cases){
    const state=await pick(point);
    assert.equal(state.drag,'move',JSON.stringify({name,state}));
    assert(state.picks[0][0].includes(name),JSON.stringify({name,state}));
    assert.equal(state.picks[0][2],name,'Wrong picked body');
    if(name==='case')assert(!state.sounds.some(k=>/^(drawer|tools|box)/.test(k)),JSON.stringify(state));
    assert(state.sounds.some(x=>grab.test(x)),JSON.stringify({name,state}));
    await page.mouse.move(653,246,{steps:4});
    await page.waitForTimeout(235);
    const lifted=await tick(3);
    assert.equal(lifted.drops.length,0);
    await page.mouse.up();
    const landed=await tick(122);
    console.log(name,state.sounds,landed.drops,landed.sounds);
    assert(landed.drops.some(d=>d[1]==='stone'&&d[2]>3&&d[3]===name),JSON.stringify(landed));
    assert(landed.sounds.some(x=>drop.test(x)),JSON.stringify(landed));
    if(name==='wrench')assert(landed.sounds.some(x=>/^solid/.test(x)),'Missing stone contact');
    sequences.add(state.sounds[0]+'/'+landed.sounds[0]);
    const again=await pick([-1,0,0,0]);
    assert.equal(again.drag,'move',JSON.stringify({name,again}));
    assert.equal(again.picks[0][1],'stone');
    assert.equal(again.picks[0][2],name,'Lost material on second pickup');
    if(name==='case')assert(again.sounds.every(k=>!(/^(drawer|tools|box)/.test(k)))&&again.sounds.some(k=>grab.test(k)));
    assert(again.sounds.length>0);
    assert.notEqual(again.sounds[0],state.sounds[0],name+' repeats the same pickup');
    await page.mouse.move(685,204,{steps:4});
    await page.waitForTimeout(210);await page.mouse.up();
    const second=await tick(128);
    assert(second.drops.some(d=>d[3]===name&&d[2]>3)&&second.sounds.some(x=>drop.test(x)),JSON.stringify({name,again,second}));
    await page.keyboard.press('r');
    assert.deepEqual((await tick(66)).loose,[]);
  }
  assert.equal(sequences.size,cases.length);
  for(const [control,expected] of [
    ['Gallery · flywheel',[/^grind$/,/^mesh/]],
    ['Tower · valve',[/^valveStem$/,/^wheel/,/^creak/]],
    ['Bench vice · lead screw',[/^threads$/,/^(wheel|joint)/]],
    ['Hand control',[/^linkage$/,/^clutch/]],
    ['Load needle',[/^(tooth|pinch)/]],
  ]){
    const sample=await page.evaluate(name=>qa.turn(name),control);
    console.log(control,sample.grab,sample.turn);
    assert(sample.grab.length>0&&expected.every(re=>sample.turn.some(k=>re.test(k))),JSON.stringify(sample));
    if(control!=='Load needle')assert(!sample.turn.some(k=>/^(tooth|pinch|slack)/.test(k)),JSON.stringify(sample));
  }
  await page.waitForFunction(()=>![...qa.live.values()].some(k=>['threads','grind','valveStem','linkage'].includes(k)),null,{timeout:1800});
  assert.deepEqual(await page.evaluate(()=>qa.errors),[]);
  await page.evaluate(()=>qa.close());await page.close();
}
async function movement(browser){
  const page=await open(browser,base,'?intro=0&shift=0&lang=ru#contact');
  await page.waitForSelector('html[data-profile=full] canvas[data-line=running]',{timeout:60000});
  await page.locator('.audio-switch').click();
  await loaded(page);
  await page.waitForFunction(()=>qa.events.includes('rail')&&qa.events.some(x=>x==='railEnd'||x==='seat2'),null,{timeout:25000});
  const lathe=await hits(page);
  assert(lathe.some(x=>/^solid/.test(x)),'Missing lathe landing');
  await page.locator('.explore').click();
  await page.keyboard.down('a');
  await page.waitForFunction(()=>qa.events.filter(x=>/^(heel|sole)/.test(x)).length>=3,null,{timeout:12000});
  await page.keyboard.up('a');
  const steps=(await hits(page)).filter(x=>/^(heel|sole)/.test(x));
  assert.equal(new Set(steps.slice(0,3)).size,3);
  console.log('Lathe and steps',lathe,steps);
  await page.locator('.visit-panel').click();
  await page.waitForTimeout(900);
  assert(!(await hits(page)).some(x=>/^(heel|sole)/.test(x)),'Unexpected footsteps at rest');
  assert.deepEqual(await page.evaluate(()=>qa.errors),[]);
  await page.close();
}
async function preview(browser){
  const page=await open(browser,base,'?intro=0&shift=0&lang=ru#about');
  await page.waitForSelector('html[data-profile=full] canvas[data-line=running]',{timeout:60000});
  assert.equal(await page.evaluate(()=>qa.loaded.length),0);
  const button=page.locator('.audio-switch');
  await button.click();await loaded(page);
  await page.waitForFunction(()=>qa.events.includes('engine')&&qa.peak>0);
  const volume=value=>page.locator('.audio-tools input').evaluate((input,v)=>{
    input.value=String(v);input.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  await volume(0);await page.waitForTimeout(650);
  assert.equal(await page.evaluate(()=>qa.read()),0);
  await volume(100);
  await page.waitForFunction(()=>qa.read()>0);
  // Exercise the same visibility handler without relying on the headless
  // browser's background scheduling policy.
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(650);
  assert.equal(await page.evaluate(()=>qa.read()),0);
  await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
  await page.waitForFunction(()=>qa.read()>0);
  await button.click();await page.waitForFunction(()=>!qa.live.size);
  await button.click();await page.waitForFunction(()=>qa.live.size>=2);
  await hits(page);
  await activatePanel(page);
  await page.waitForFunction(()=>qa.events.includes('fire'),null,{timeout:15000});
  await page.keyboard.press('Escape');
  await page.waitForSelector('canvas[data-line=running]');
  const cancel=await hits(page);
  assert(cancel.includes('siren')&&!cancel.includes('blast'));
  const active=await page.evaluate(()=>[...qa.live.values()]);
  assert(!active.some(x=>['siren','sirenStop','fire','embers','vent'].includes(x)),JSON.stringify(active));
  await activatePanel(page);
  await page.waitForSelector('canvas[data-line=ruptured]',{timeout:55000});
  await page.locator('.restart-workshop').waitFor({timeout:27000});
  const events=await hits(page);
  const peak=await page.evaluate(()=>qa.peak);
  console.log('Master peak dBFS',20*Math.log10(peak),'Emergency',events);
  assert(peak>0&&peak<.97);
  for(const cue of ['siren','sirenStop','fire','embers','blast','rupture','crash'])assert.equal(events.filter(x=>x===cue).length,1,cue);
  assert(events.indexOf('siren')<events.indexOf('fire')&&events.indexOf('fire')<events.indexOf('blast'));
  assert(!events.some(x=>/^(water|drop|bubbles)/.test(x)));
  await button.click();await page.waitForFunction(()=>!qa.live.size);
  assert.deepEqual(await page.evaluate(()=>qa.errors),[]);
  await page.close();
}
// Release WebGL resources between scenarios, including the GPU process.
async function check(scenario){
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
  try{await scenario(browser);}
  finally{await browser.close();}
}
if(!process.argv.includes('--preview'))await check(gallery);
if(!process.argv.includes('--gallery')){await check(movement);await check(preview);}
assert.deepEqual(errors,[]);
console.log('OK',files.size,'local recordings,',Object.keys(cues).length,'excerpts');
