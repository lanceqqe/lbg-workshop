// Feed a silent 25 fps MJPEG stream to ffmpeg. The page, copy and controls
// are the running production build. Only the small cursor ring is for video.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';

const viewport={width:1440,height:900};
const out=process.env.REVIEW_DIR;
if(out)await mkdir(out,{recursive:true});
const sample=process.argv.includes('--sample');
let written=Number(process.env.FROM_FRAME??0);
const stop=Number(process.env.TO_FRAME??Infinity);
const endOfClip=Symbol('clip complete');
async function tour(browser){
  const page=await browser.newPage({viewport,deviceScaleFactor:1.5});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,320))});
  const start=new Date('2026-12-14T01:00:00Z');
  await page.clock.install({time:start});
  // Freeze before the first frame, so restarting a long capture can
  // reproduce the same shaft angles and the same camera at the splice.
  await page.clock.pauseAt(new Date(start.getTime()+60000));
  const origin=process.env.BASE_URL??'http://127.0.0.1:4173/';
  await page.goto(origin+'?intro=0&shift=0#'+(sample?'work':'about'));
  await page.clock.runFor(64);
  await page.waitForSelector('html[data-layout=live] #screen canvas',{state:'attached'});
  await page.evaluate(()=>document.fonts.ready);
  await page.clock.runFor(96);
  await page.waitForSelector('html[data-profile=full][data-lighting=baked] [data-placard=active]');
  const cdp=await page.context().newCDPSession(page);
  // During preroll, simulate the same input at its original time, but
  // skip rasterising discarded frames. The room has no temporal history.
  // Restore normal drawing well before the first frame sent to ffmpeg.
  const warmup=written-10;
  const resume=warmup>0?await page.evaluateHandle(()=>{
    const gl=document.querySelector('#screen canvas').getContext('webgl2');
    const operations=['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','clear','blitFramebuffer'];
    const saved=operations.map(name=>gl[name]);
    operations.forEach(name=>{gl[name]=()=>{}});
    return ()=>operations.forEach((name,i)=>{gl[name]=saved[i]});
  }):null;
  const stops=await page.evaluate(()=>{
    const marker=document.createElement('span');
    marker.style.cssText='position:fixed;z-index:20;display:none;pointer-events:none;width:15px;height:15px;transform:translate(-50%,-50%);border-radius:100%;border:1.4px solid #fff4d6;box-shadow:0 0 7px #14141a, inset 0 0 5px #14141a;background:#ffe6b03b';
    document.body.append(marker);
    document.addEventListener('pointermove',ev=>{
      marker.style.left=ev.clientX+'px';marker.style.top=ev.clientY+'px';
    });
    document.addEventListener('pointerdown',()=>marker.style.display='block',true);
    document.addEventListener('pointerup',()=>marker.style.display='none',true);
    const top=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0;
    return Array.from(document.querySelectorAll('section.scene'),s=>({
      name:s.id,y:Math.min(document.documentElement.scrollHeight-innerHeight,scrollY+s.getBoundingClientRect().top-top)
    }));
  });
  let frame=0;
  async function take(title){
    if(frame>=stop)throw endOfClip;
    if(resume&&frame===warmup)await resume.evaluate(fn=>fn());
    await page.clock.fastForward(40);
    if(frame++<written)return;
    if(title){
      console.error(written,title,await page.locator('#screen').getAttribute('data-progress'));
      if(out)await page.screenshot({path:out+'/'+title+'.png'});
    }
    const {data}=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:96,optimizeForSpeed:true});
    const jpeg=Buffer.from(data,'base64');
    if(!process.stdout.write(jpeg))await once(process.stdout,'drain');
    written++;
  }
  async function hold(frames,title){
    for(let i=0;i<frames;i++)await take(i===Math.floor(frames*.6)?title:undefined);
  }
  const ease=t=>t*t*(3-2*t);
  async function go(from,to){
    const steps=39;
    for(let i=1;i<=steps;i++){
      const y=stops[from].y+ease(i/steps)*(stops[to].y-stops[from].y);
      await page.evaluate(y=>{
        scrollTo(0,y);
        dispatchEvent(new Event('scroll'));
      },y);
      await take();
    }
    await hold(9);
    assert.equal(await page.locator('#'+stops[to].name+' [data-placard=active]').count(),1);
  }
  async function drag(x,y,dx,dy,count,key=false){
    await page.mouse.move(x,y);
    if(key)await page.keyboard.down('Shift');
    await page.mouse.down();
    const kind=await page.locator('#screen canvas').getAttribute('data-drag');
    assert.equal(kind,key?'inspect':'drive');
    for(let i=1;i<=count;i++){
      const t=ease(i/count);
      const offset=key?.18*Math.sin(t*Math.PI):0;
      await page.mouse.move(x+t*dx,y+t*dy+offset*dx);
      await take(key&&i===Math.floor(count*.56)?'inspection':undefined);
    }
    await page.mouse.up();
    if(key)await page.keyboard.up('Shift');
    await page.mouse.move(1,1);
    await hold(9);
  }
  for(let i=sample?5:0;i<stops.length;i++){
    if(i>0&&!(sample&&i===5))await go(i-1,i);
    await hold(i===0?37:i===5?13:i===6?26:i===9?39:19,stops[i].name);
    if(i===5){
      await drag(560,571,181,-53,28);
      await drag(560,571,219,-77,46,true);
      if(sample)break;
      await page.evaluate(()=>document.querySelector('.inspect-bench').click());
      await hold(37);
      await hold(22,'bench');
      await page.keyboard.press('Escape');
      await hold(37);
    }
    if(i===6)await drag(1237,555,89,-72,29);
  }
  assert.deepEqual(errors,[]);
  assert.equal(written,frame);
  console.error('Frames',written,'seconds',written/25);
}
for(let attempt=0;;attempt++){
  const browser=await chromium.launch({channel:'chrome'});
  const previous=written;
  try{
    await tour(browser);
    break;
  }catch(error){
    if(error===endOfClip)break;
    if(attempt>=4||written===previous||!/(closed|crashed|disconnected)/i.test(error.message))throw error;
    console.error('Capture interrupted, replaying to frame',written);
  }finally{await browser.close()}
}
