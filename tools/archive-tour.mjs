import {chromium} from 'playwright-core';
import {once} from 'node:events';

// Capture the real scrolling page, including projected, selectable body copy. Pipe to ffmpeg at 25 fps.
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const start=new Date('2026-12-11T09:00:00Z');
  await page.clock.install({time:start});
  await page.goto('http://127.0.0.1:4173/?scene=archive#about');
  await page.waitForSelector('#about .scene-copy[data-placard=active]');
  await page.clock.pauseAt(new Date(+start+60000));
  const positions=await page.locator('.scene').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top+scrollY));
  for(let frame=0;frame<214;frame++) {
    const chapter=Math.min(2,Math.floor(frame/78));
    const t=Math.max(0,Math.min(1,(frame%78-32)/44));
    const y=positions[chapter]+(chapter===2 ? 0 : t*t*(3-2*t)*(positions[chapter+1]-positions[chapter]));
    await page.evaluate(top=>window.scrollTo(0,top),y);
    await page.clock.runFor(40);
    const jpeg=await page.screenshot({type:'jpeg',quality:93});
    if(!process.stdout.write(jpeg))await once(process.stdout,'drain');
  }
} finally {await browser.close()}
