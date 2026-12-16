import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
let b=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const base=process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
  const capture=process.argv.includes('--capture');
  const p=await b.newPage({viewport:{width:1458,height:820}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
  await p.goto(base+'?intro=0#about');
  const active=id=>p.locator('#'+id+' .scene-copy[data-placard="active"]').waitFor({timeout:16000});
  await active('about');
  const ids=await p.locator('section.scene').evaluateAll(nodes=>nodes.map(n=>n.id));
  assert.equal(ids.length,10);
  for(const [i,id] of ids.entries()){
    await p.evaluate(id=>{location.hash=id},id);
    await active(id);
    await p.waitForFunction(i=>Number(document.querySelector('#screen').dataset.progress)===i,i);
    if(capture) await p.screenshot({path:(process.env.REVIEW_DIR??'/tmp')+'/lbg-fov-'+i+'.png'});
  }
  await p.evaluate(()=>location.hash='work');
  await active('work');
  const copy=p.locator('#work .scene-copy');
  const rect=await copy.boundingBox();
  await p.mouse.click(rect.x+.78*rect.width,rect.y+.5*rect.height);
  await p.locator('.return-bench').waitFor({timeout:5000});
  await p.waitForTimeout(1600);
  const readable=await p.locator('.work-sign[data-projected]').evaluate(node=>{
    const bounds=node.getBoundingClientRect();
    return bounds.left>=0 && bounds.right<=innerWidth && bounds.top>=0 && bounds.bottom<=innerHeight
      && node.scrollHeight<=node.clientHeight+1 && node.scrollWidth<=node.clientWidth+1
      && getComputedStyle(node).userSelect==='text';
  });
  assert(readable,'Bench project text must fit the enamel and remain selectable');
  if(capture) await p.screenshot({path:(process.env.REVIEW_DIR??'art/review')+'/bench.png'});
  await p.keyboard.press('Escape');
  await active('work');
  for(const f of [.5,1,.5,0]){
    await p.evaluate(f=>{
      const work=document.getElementById('work');
      const security=document.getElementById('security');
      scrollTo(0,work.offsetTop+f*(security.offsetTop-work.offsetTop-Math.min(192,innerHeight*.24)));
    },f);
    await p.waitForFunction(f=>Math.abs(+document.querySelector('#screen').dataset.progress-5-f)<.003,f,{timeout:7000});
  }
  await p.evaluate(()=>{
    window.ctx=document.querySelector('#screen canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.ctx.loseContext();
  });
  await p.waitForFunction(()=>document.documentElement.dataset.profile==='static');
  await p.evaluate(()=>window.ctx.restoreContext());
  await p.waitForFunction(()=>document.documentElement.dataset.profile==='full');
  await p.locator('.work-sign[data-projected]').waitFor();
  assert.equal(await p.locator('#contact .action').getAttribute('href'),'https://t.me/veter66');
  assert.deepEqual(errors,[]);
  console.log('10 lenses, clock-to-bench, Escape, scroll, WebGL recovery, Telegram passed');
  await b.close();
  b=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
  const phone=await b.newPage({viewport:{width:390,height:844},hasTouch:true});
  phone.on('pageerror',e=>errors.push(e.message));
  await phone.goto(base+'#work');
  await phone.locator('.work-sign[data-projected]').waitFor();
  if(capture) await phone.screenshot({path:(process.env.REVIEW_DIR??'art/review')+'/glasses-mobile.png'});
  await phone.locator('.inspect-bench').tap();
  await phone.locator('.return-bench').tap();
  const plain=await b.newPage({javaScriptEnabled:false});
  await plain.goto(base+'#work');
  assert.equal(await plain.locator('#screen canvas').count(),0);
  await plain.locator('#work img').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Mobile controls, static HTML passed');
}finally{await b.close()}
