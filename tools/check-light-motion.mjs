// Observe each transition in both directions at the actual browser cadence.
// Short independent launches keep memory from a prior WebGL context out of
// the comparison. The screen and timing reports are local diagnostic data.
import {chromium} from 'playwright-core';
import {readFile,mkdir,appendFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const out=process.env.REVIEW_DIR??'art/review/shift/motion';
await mkdir(out,{recursive:true});
const sizes=[[1281,801],[1440,900],[1025,769],[1366,768],[1512,859],[1920,1080],
  [891,725],[1280,800],[993,701],[600,820],[390,844],[320,680],[768,1024],[820,640]];
const [start=0,end=sizes.length]=process.argv.slice(2).map(Number);
const server='http://127.0.0.1:4173/';
const modulePath=async()=>(await readFile('dist/index.html','utf8')).match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
async function pass(width,height,i){
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width,height}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
    const ids=['about','manifesto','capabilities','stack','process','work','security','team','metrics','contact'];
    const entry=await modulePath();
    await page.goto(server+'?intro=0#'+ids[i]);
    const active=id=>page.waitForSelector('#'+id+' .scene-copy[data-placard=active]',{timeout:15000});
    await active(ids[i]);
    assert.equal(await page.locator('script[type=module]').first().getAttribute('src'),entry);
    const result=await page.evaluate(async i=>{
      const screen=document.querySelector('#screen'),canvas=screen.querySelector('canvas');
      if(!canvas)throw Error('Missing WebGL canvas');
      const sections=document.querySelectorAll('section.scene');
      const inset=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0;
      const startY=n=>Math.min(document.documentElement.scrollHeight-innerHeight,sections[n].getBoundingClientRect().top+scrollY-inset);
      const a=startY(i),b=startY(i+1);
      const frames=[],stops=[];
      let lost=false;
      canvas.addEventListener('webglcontextlost',()=>lost=true);
      for(const target of [.5,1,.5,0]){
        const from=scrollY,to=target===1?b:a+(b-a-Math.min(192,innerHeight*.24))*target;
        await new Promise(resolve=>{
          let start,previous;
          const tick=now=>{
            start??=now;
            const t=Math.min(1,(now-start)/2350);
            if(previous)frames.push(now-previous);
            previous=now;
            scrollTo(0,from+(to-from)*(.5-.5*Math.cos(t*Math.PI)));
            if(t<1)requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });
        await new Promise(resolve=>setTimeout(resolve,820));
        stops.push(Number(screen.dataset.progress));
      }
      frames.sort((a,b)=>a-b);
      return {profile:document.documentElement.dataset.profile,frames:frames.length,p95:+frames[Math.floor(frames.length*.95)].toFixed(1),
        max:+frames.at(-1).toFixed(1),lost,stops,canvas:document.querySelectorAll('canvas').length};
    },i);
    await active(ids[i]);
    assert(!result.lost && result.canvas===1);
    for(const [k,offset] of [.5,1,.5,0].entries())assert(Math.abs(result.stops[k]-i-offset)<.004,JSON.stringify(result));
    assert.deepEqual(errors,[]);
    if([1,5,7,8].includes(i))await page.screenshot({path:out+'/'+width+'-'+ids[i]+'.jpg',quality:93});
    const row={width,height,i,entry,...result};
    console.log(JSON.stringify(row));
    await appendFile(out+'/runs.jsonl',JSON.stringify(row)+'\n');
  }finally{await browser.close()}
}
for(const [w,h] of sizes.slice(start,end)){
  for(const i of [8,7,5,4,1,2,3,6,0]){
    for(let attempt=0;attempt<3;attempt++){
      try{await pass(w,h,i);break}
      catch(e){
        await appendFile(out+'/retries.log',w+' '+i+' '+String(e).slice(0,640)+'\n');
        if(attempt===2)throw e;
      }
    }
  }
}
