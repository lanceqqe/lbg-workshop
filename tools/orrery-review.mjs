import {chromium} from 'playwright-core';
import {once} from 'node:events';
const browser=await chromium.launch({channel:'chrome'});
const movie=process.argv.includes('--video');
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',error=>console.error(error));
  await page.routeWebSocket('**/*',()=>{});
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  await page.route('**/src/engine/session.ts*',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/const moved = oldX[^;]+;/,
      'driveTime=window.workTime??1.45; const moved=true; window.shotTime=driveTime;');
    await route.fulfill({response,body});
  });
  await page.goto('http://127.0.0.1:5173/?intro=0#about');
  const ids=await page.locator('section.scene').evaluateAll(nodes=>nodes.map(n=>n.id));
  for(const index of (movie?[0,5,8]:[0,5,8,1,2,3,4,6,7,9])){
    const id=ids[index];
    if(movie && process.env.SHOT && process.env.SHOT!==id)continue;
    await page.evaluate(id=>location.hash=id,id);
    await page.waitForFunction(i=>Number(document.querySelector('#screen').dataset.progress)===i,index);
    await page.waitForSelector('#'+id+' .scene-copy[data-placard="active"]');
    await page.waitForTimeout(320);
    if(!movie) await page.screenshot({path:(process.env.REVIEW_DIR??'art/review/orrery')+'/'+id+'.jpg',quality:94});
    else for(let frame=Number(process.env.START_FRAME??0);frame<96;frame++){
      await page.evaluate(t=>window.workTime=t,frame/24);
      await page.waitForFunction(t=>window.shotTime===t,frame/24);
      const jpeg=await page.screenshot({type:'jpeg',quality:93});
      if(!process.stdout.write(jpeg))await once(process.stdout,'drain');
    }
  }
}finally{await browser.close()}
