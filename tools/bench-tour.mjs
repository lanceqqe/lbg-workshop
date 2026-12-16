import { chromium } from 'playwright-core';
import { once } from 'node:events';

// Pipe JPEG frames to ffmpeg at 25 fps. Drive the actual page, including the selectable copy.
const browser = await chromium.launch({channel:'chrome'});
try {
  const portrait = process.argv.includes('--portrait');
  const viewport = portrait ? {width:800,height:896} : {width:1280,height:720};
  const page = await browser.newPage({viewport});
  const start = new Date('2026-12-11T12:00:00Z');
  await page.clock.install({time:start});
  await page.goto('http://127.0.0.1:4173/#work');
  await page.waitForSelector('.work-sign[data-projected]');
  await page.clock.pauseAt(new Date(start.getTime()+60000));
  const button = await page.locator('.inspect-bench').boundingBox();
  for(let frame=0;frame<(portrait ? 230 : 180);frame++) {
    if(frame===20) await page.mouse.click(button.x+button.width*.5,button.y+button.height*.5);
    if(!portrait && frame===88) await page.keyboard.press('Escape');
    if(!portrait && frame>=125 && frame<=165) {
      const t = (frame-125)/40;
      await page.evaluate(f=>{
        const work = document.querySelector('#work');
        window.scrollTo(0,window.scrollY+work.getBoundingClientRect().top+work.offsetHeight*f);
      },t*t*(3-2*t));
    }
    await page.clock.runFor(40);
    const jpeg=await page.screenshot({type:'jpeg',quality:94});
    if(!process.stdout.write(jpeg)) await once(process.stdout,'drain');
  }
} finally { await browser.close(); }
