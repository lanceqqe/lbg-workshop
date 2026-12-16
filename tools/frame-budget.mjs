import { openPanel } from './panel-actions.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { observeRendering } from './observe-rendering.mjs';

const duration=Number(process.env.SAMPLE_MS??3500);
const shift=process.env.SHIFT??'0';
const seed=process.env.SEED===undefined?undefined:Number(process.env.SEED);
const blast=process.argv.includes('--blast');
const touch=process.argv.includes('--touch');
const viewport={width:Number(process.env.VIEW_WIDTH??1440),height:Number(process.env.VIEW_HEIGHT??900)};
const deviceScaleFactor=Number(process.env.VIEW_DPR??1);
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try {
  const page = await browser.newPage({viewport,deviceScaleFactor,hasTouch:touch,isMobile:touch,reducedMotion:process.argv.includes('--reduce')?'reduce':'no-preference'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  // Count all passes, including shadow maps and post-processing. The renderer
  // resets its own statistics between passes.
  await page.addInitScript(observeRendering,{budget:true});
  // Limit the seed to the test page. Reset before the button press so
  // differences in loading time don't advance the damage sequence.
  if(seed!==undefined){
    assert(Number.isSafeInteger(seed),'Expected an integer SEED');
    await page.addInitScript(initial=>{
      let state=initial;
      window.resetSequence=()=>{state=initial;};
      Math.random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    },seed);
    console.log('Test seed',seed);
  }
  // Optional bounded run for headless hosts. Advance only the unmeasured
  // gap between settling and the last sample. All timed rAF deltas stay real.
  if(process.argv.includes('--fast-settle'))await page.addInitScript(()=>{
    const raf=requestAnimationFrame.bind(window);
    let last=-1,offset=0;
    window.requestAnimationFrame=fn=>raf(t=>{
      if(window.fast&&t!==last){last=t;offset+=80}
      fn(t+offset);
    });
  });
  const start=performance.now();
  await page.goto((process.env.BASE_URL ?? 'http://127.0.0.1:4173/')+'?intro=0&shift='+encodeURIComponent(shift)+(process.argv.includes('--flyover')?'&flyover=1':'')+(blast?'#about':'#work'));
  await page.waitForSelector(blast?'html[data-profile=full] #screen canvas[data-line=running]':'.work-sign[data-projected]',{timeout:60000});
  console.log(blast?'Workshop ready at':'Projected sign at',Math.round(performance.now()-start),'ms');
  console.log('Viewport',viewport,'DPR',deviceScaleFactor,await page.locator('#screen canvas').evaluate(el=>({
    width:el.width,height:el.height,profile:document.documentElement.dataset.profile,
    lighting:document.documentElement.dataset.lighting,
  })));
  function report(view,rows){
    assert(rows.length > 0, 'No WebGL frames for '+view);
    const q = (i,f) => rows.map(r=>r[i]).sort((a,b)=>a-b)[Math.floor(rows.length*f)];
    console.log(view, {
      frames: rows.length,
      fps: Math.round(rows.length*1000/rows.reduce((s,r)=>s+r[0],0)),
      medianMs:+q(0,.5).toFixed(2), p95ms:+q(0,.95).toFixed(2), maxMs: Math.round(Math.max(...rows.map(r=>r[0]))),
      calls: q(1,.5), triangles: q(2,.5),
    });
  }
  if(blast){
    // Measure the player's real first activation, including any shader
    // compilation stalls. Separate the flash from the slower settling.
    await page.waitForTimeout(1200);
    const gpu=await page.evaluate(()=>{
      const gl=document.querySelector('#screen canvas').getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      window.samples=[];
      return ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    });
    console.log({gpu});
    await page.waitForTimeout(duration);
    report('idle',await page.evaluate(()=>window.samples));
    const press=await openPanel(page);
    await page.evaluate(()=>{
      const screen=document.querySelector('#screen canvas');
      const observer=new MutationObserver(()=>{
        if(screen.dataset.line!=='ruptured')return;
        window.rupture=performance.now();
        observer.disconnect();
      });
      observer.observe(screen,{attributes:true,attributeFilter:['data-line']});
      const gl=screen.getContext('webgl2'),link=gl.linkProgram;
      window.links=0;
      gl.linkProgram=function(program){window.links++;return link.call(this,program);};
      window.samples=[];
      window.resetSequence?.();
    });
    await press();
    if(touch){
      await page.waitForSelector('canvas[data-cascade]');
      await page.setViewportSize({width:viewport.height,height:viewport.width});
      await page.waitForFunction(()=>innerWidth>innerHeight);
      await page.setViewportSize(viewport);
      await page.waitForFunction(()=>innerHeight>innerWidth);
    }
    await page.locator('.restart-workshop').waitFor({timeout:90000});
    const {rows,t,fragments,links}=await page.evaluate(()=>({
      rows:window.samples,t:window.rupture,links:window.links,
      fragments:Number(document.querySelector('#screen canvas').dataset.fragments),
    }));
    assert(t>0&&fragments>0,'Explosion did not occur');
    console.log({fragments,links});
    report('overload',rows.filter(r=>r[3]<t-100));
    report('blast',rows.filter(r=>r[3]>=t-100&&r[3]<t+1400));
    report('settling',rows.filter(r=>r[3]>=t+1400));
    // The simulation caps dt at 80 ms. Wait through the final dust
    // particles even on devices rendering below 12.5 frames per second.
    if(process.argv.includes('--fast-settle')){
      await page.evaluate(()=>new Promise(resolve=>{
        window.fast=true;
        let frames=150;
        const advance=()=>{if(--frames>0)requestAnimationFrame(advance);else{window.fast=false;resolve()}};
        requestAnimationFrame(advance);
      }));
      await page.waitForTimeout(400);
    }else await page.waitForFunction(()=>window.samples.reduce((s,r)=>s+(r[3]>=window.rupture?Math.min(80,r[0]):0),0)>14000,
      null,{timeout:120000});
    await page.evaluate(()=>window.samples=[]);
    await page.waitForTimeout(duration);
    report('settled',await page.evaluate(()=>window.samples));
    assert.equal(await page.locator('.audio-switch').getAttribute('aria-pressed'),'false');
    if(process.argv.includes('--reload')){
      await Promise.all([page.waitForEvent('load'),page.locator('.restart-workshop').click()]);
      await page.waitForSelector('#screen canvas[data-line=running]',{timeout:60000});
      console.log('Reload OK');
    }
  }
  for (const view of blast?[]:['work','bench','about','scroll']) {
    if (view === 'bench') await page.locator('.inspect-bench').click();
    if (view === 'about') {
      await page.keyboard.press('Escape');
      await page.evaluate(() => location.hash='about');
    }
    await page.waitForTimeout(2300);
    await page.evaluate(() => window.samples=[]);
    if (view === 'scroll') {
      await page.evaluate(duration => new Promise(resolve => {
        const start = performance.now();
        const distance = document.querySelector('#manifesto').offsetTop - document.querySelector('#about').offsetTop;
        function move(now) {
          const t = Math.max(0,Math.min(1,(now-start)/duration));
          scrollTo(0,distance*(.5-.5*Math.cos(2*Math.PI*t)));
          if (t < 1) requestAnimationFrame(move);
          else resolve();
        }
        requestAnimationFrame(move);
      }),duration);
    } else await page.waitForTimeout(duration);
    report(view,await page.evaluate(() => window.samples));
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
