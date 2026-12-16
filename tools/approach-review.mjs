import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
const out='art/review/next/'+(process.argv[2]??'after');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  // Freeze just the simulation clock and dolly in the dev response. Keep HTML projection live.
  await page.route('**/src/engine/session.ts*',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/const moved = oldX[^;]+;/,
      'detail = window.reviewDetail ?? 0; driveTime = 1.45; const moved = true; window.reviewPose = detail;');
    if(!body.includes('window.reviewPose'))throw Error('Missing pose hook');
    await route.fulfill({response,body});
  });
  await page.goto('http://127.0.0.1:5173/#work');
  await page.waitForSelector('.work-sign[data-projected]');
  await page.waitForTimeout(750);
  for(const step of [0,25,50,75,100,75,50,25,0].entries()){
    const [i,percent]=step;
    await page.evaluate(p=>window.reviewDetail=p/100,percent);
    await page.waitForFunction(p=>window.reviewPose===p/100,percent);
    await page.waitForTimeout(180);
    await page.screenshot({path:out+'/'+i+'.png'});
  }
} finally {await browser.close()}
