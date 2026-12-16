import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/?intro=0#about');
  await page.waitForSelector('.scene-copy[data-placard="active"]');
  const stops=await page.evaluate(()=>{
    const inset=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0;
    const cap=document.documentElement.scrollHeight-innerHeight;
    const y=[...document.querySelectorAll('section.scene')].map(n=>Math.min(cap,n.getBoundingClientRect().top+scrollY-inset));
    return y.flatMap((start,i)=>i===9?[start]:[start,start+(y[i+1]-start-Math.min(192,innerHeight*.24))/2]);
  });
  assert.equal(stops.length,19);
  for(const i of [...stops.keys(),...Array.from({length:18},(_,n)=>17-n)]){
    await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),stops[i]);
    await page.waitForFunction(n=>Math.abs(Number(document.querySelector('#screen').dataset.progress)-n/2)<.002,i,{timeout:6000});
    if(i%2===0)await page.locator('section.scene').nth(i/2).locator('.scene-copy[data-placard="active"]').waitFor({timeout:3000});
    else await page.waitForTimeout(100);
  }
  console.log('9 transitions forward and back, 18 midpoint stops, 19 arrivals');
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
