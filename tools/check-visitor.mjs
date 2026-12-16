// Run after tools/build-visitor.mjs with the exported dist served on port 4185.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base=new URL(process.env.VISITOR_URL??'http://127.0.0.1:4185/');
const clips=JSON.parse(await readFile('src/site/sounds/clips.json','utf8'));
const tracks=new Set(Object.values(clips).map(c=>c[0]));
const forbidden=/\blbg\b|telegram|t\.me\/|обсудим проект|связаться|нашей команды|инженерная команда|let.s build|veter66|@\w+\./i;
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
const errors=[];
function watch(page){
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('recording unavailable'))errors.push(m.text().slice(0,180))});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
  page.on('request',r=>{
    if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==base.origin)errors.push(r.url());
  });
}
async function audience(page){
  const text=await page.evaluate(()=>[
    document.title,document.querySelector('meta[name=description]').content,
    document.body.textContent,...[...document.querySelectorAll('a')].map(a=>a.href),
    ...[...document.querySelectorAll('[aria-label]')].map(a=>a.getAttribute('aria-label')),
  ].join('\n'));
  assert.doesNotMatch(text,forbidden);
  assert.equal(await page.locator('.nav-contact, a[href^="http"],a[href^="mailto:"],a[href^="tel:"]').count(),0);
  assert.equal(await page.locator('section.scene').count(),10);
  assert.equal(await page.locator('#work-project').innerText(),'28 ∶ 14');
  assert(!await page.locator('.test-explosion').isVisible());
}

try{
  const plain=await browser.newPage({javaScriptEnabled:false,viewport:{width:360,height:740}});
  watch(plain);
  await plain.goto(new URL('#work',base).href);
  await audience(plain);
  assert(await plain.locator('#work img').evaluate(img=>img.naturalWidth>0));
  await plain.close();
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  watch(page);
  await page.addInitScript(()=>{
    window.decoded=0;
    const decode=AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData=async function(...args){
      const result=await decode.apply(this,args);
      window.decoded++;
      return result;
    };
  });
  await page.goto(new URL('?intro=0&lang=ru&scene=archive#about',base).href);
  const show=async id=>{
    await page.evaluate(id=>location.hash=id,id);
    const card=page.locator('#'+id+' .scene-copy[data-placard=active][data-relief]');
    await card.waitFor({timeout:60000});
    assert(await card.evaluate(n=>{
      const title=n.querySelector('h1,h2');
      const style=getComputedStyle(title);
      return n.querySelectorAll('h1,h2').length===1&&style.opacity==='1'&&
        style.userSelect==='text'&&style.filter.includes('cast-title-')&&
        !n.hasAttribute('data-neon')&&title.scrollWidth<=title.clientWidth+1;
    }),'The live heading must be visible, fitted and selectable at '+id);
    assert(await card.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.scrollHeight<=n.clientHeight+1),id);
  };
  await show('about');
  assert.equal(await page.title(),'Механическая мастерская');
  await audience(page);
  assert.equal(await page.evaluate(()=>window.decoded),0);
  await page.locator('.audio-switch').click();
  await page.waitForFunction(n=>window.decoded===n,tracks.size,{timeout:30000});
  assert.equal(await page.locator('.audio-credits,.sound-toggle,.test-explosion').count(),0);
  const credit=await page.locator('link[rel=author]').getAttribute('href');
  const url=new URL(credit,base);
  assert.equal(url.origin,base.origin);
  const info=await page.request.get(url.href);
  assert(info.ok());
  assert.equal(((await info.text()).match(/<li>/g)??[]).length,tracks.size);
  const ids=await page.locator('section.scene').evaluateAll(nodes=>nodes.map(n=>n.id));
  for(const id of ids)await show(id);
  await page.locator('.language [lang=en]').click();
  await page.waitForFunction(()=>document.querySelector('#contact-title').textContent==='Lathe.');
  await audience(page);
  await page.setViewportSize({width:390,height:844});
  for(const id of ids.reverse())await show(id);
  assert.equal(await page.title(),'The Mechanical Workshop');
  await page.locator('#about .action').click();
  await page.locator('#contact .scene-copy[data-placard=active]').waitFor();
  assert(await page.locator('.make-part').isVisible());
  await page.locator('.audio-switch').click();
  assert.deepEqual(errors,[]);
  console.log('Visitor edition OK. Static HTML, camera stops, both languages, mobile, credits and',tracks.size,'recordings.');
}finally{await browser.close()}
