// Run against a production preview or the published Pages URL.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const base=process.env.BASE_URL??'http://127.0.0.1:4173/';
const apple='AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0';
const cases=[
  ['iPhone',webkit,402,874,3,`Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) ${apple} Mobile/15E148 Safari/604.1`],
  ['Android',chromium,412,915,3,'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'],
  ['iPad',webkit,1024,1366,2,`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) ${apple} Safari/605.1.15`],
];

for(const [name,engine,width,height,deviceScaleFactor,userAgent] of cases){
  const browser=await engine.launch(engine===chromium?{channel:'chromium'}:{});
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width,height},deviceScaleFactor,userAgent});
    const errors=[];
    let documents=0;
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',request=>{
      if(request.resourceType()==='document')documents++;
      if(/\/(workshop-rt|paving-worker|indices-worker)-/.test(request.url()))errors.push(request.url());
    });
    await page.goto(base);
    assert.match(await page.locator('meta[name=viewport]').getAttribute('content'),/viewport-fit=cover/);
    await page.locator('.wear-glasses').tap();
    await page.locator('html[data-intro=complete] #about [data-placard=active]').waitFor();
    const canvas=await page.waitForSelector('#screen canvas.direct-light');
    const checkCanvas=async()=>{
      const state=await canvas.evaluate(c=>{
        const gl=c.getContext('webgl2');
        const bounds=c.getBoundingClientRect();
        return [c.isConnected,c.width*c.height,gl.isContextLost(),gl.getError(),bounds.top,bounds.bottom-innerHeight];
      });
      assert(state[0] && state[1]>0 && state[1]<=900000 && !state[2] && state[3]===0,JSON.stringify(state));
      assert(Math.abs(state[4])<=1 && Math.abs(state[5])<=1,'Scene must fill the visible height');
    };
    await checkCanvas();
    if(width<540){
      const face=page.locator('#about .scene-copy');
      const checkFace=async()=>assert(await face.evaluate(panel=>{
        const rect=panel.getBoundingClientRect();
        const text=getComputedStyle(panel.querySelector('.intro'));
        const button=panel.querySelector('.action').getBoundingClientRect();
        return rect.height/rect.width>.71 && text.backgroundImage==='none' &&
          text.backgroundColor==='rgba(0, 0, 0, 0)' && button.bottom<=rect.bottom+1;
      }),'The first sign should fit its copy and preserve its proportions');
      await checkFace();
      await page.setViewportSize({width,height:height-140});
      await page.waitForFunction(()=>document.querySelector('#screen').clientHeight===innerHeight);
      await checkCanvas();
      await checkFace();
    }
    await page.locator('#about .action').tap();
    await page.locator('.work-sign[data-projected=active]').waitFor();
    assert.equal(await page.locator('.work-sign .case-text').evaluate(el=>getComputedStyle(el).userSelect),'text');
    await page.setViewportSize({width:height,height:width});
    await page.waitForFunction(()=>{const c=document.querySelector('#screen canvas');return c.width>c.height;});
    await checkCanvas();
    await page.locator('.nav-contact').tap();
    await page.locator('#contact [data-placard=active]').waitFor();
    await page.locator('.explore').tap();
    const arrows=page.locator('.walk-pad button');
    await arrows.first().waitFor();
    assert.equal(await arrows.count(),4);
    for(const arrow of await arrows.all()){
      assert(await arrow.evaluate(el=>{
        const style=getComputedStyle(el);
        const blocked=!el.dispatchEvent(new Event('contextmenu',{bubbles:true,cancelable:true}));
        return blocked && style.userSelect==='none' &&
          (!CSS.supports('-webkit-touch-callout','none') || style.getPropertyValue('-webkit-touch-callout')==='none');
      }));
      await arrow.tap();
    }
    await page.locator('.leave-walk').tap();
    await page.locator('.explore').waitFor();
    assert.equal(documents,1);
    assert.deepEqual(errors,[]);
    console.log(name,'intro, work, rotation, contact and movement buttons passed');

    if(name==='iPhone'){
      // Simulate a killed tab with no pagehide, then check normal reload.
      const recovery=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width,height},userAgent});
      await recovery.addInitScript(()=>{
        if(sessionStorage.getItem('tested'))return;
        sessionStorage.setItem('tested','1');
        sessionStorage.setItem('lbg.workshop.starting:'+location.pathname,String(Date.now()));
      });
      await recovery.goto(base);
      await recovery.waitForFunction(()=>document.querySelector('#about img').naturalWidth>1);
      assert.equal(await recovery.locator('#screen canvas,.wear-glasses').count(),0);
      await recovery.reload();
      await recovery.locator('.wear-glasses').waitFor();
      await recovery.goto(base+'?graphics=off#contact');
      await recovery.locator('#contact .action').waitFor();
      assert.equal(await recovery.locator('#screen canvas,.wear-glasses').count(),0);
      console.log('Interrupted startup, retry and static link passed');
    }
  }finally{await browser.close();}
}
