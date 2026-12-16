import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { once } from 'node:events';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1458, height: 820 } });
  page.on('pageerror', err => console.error(err));
  await page.goto('http://127.0.0.1:5173/?graphics=off',{waitUntil:'networkidle'});
  await page.evaluate(async () => {
    const { PerspectiveCamera } = await import('/node_modules/.vite/deps/three.js');
    const { makeWorkshop } = await import('/tools/character-study.ts');
    const { loadWorkerAsset } = await import('/src/workshop/worker-rig.ts');
    const { makeRenderer } = await import('/src/render/three.ts');
    const camera = new PerspectiveCamera(62, 1458/820, .035, 45);
    camera.setViewOffset(1458,820,-.2*1458,0,1458,820);
    const workshop = makeWorkshop(camera, false, await loadWorkerAsset());
    workshop.placards.layout(camera,1458,820);
    const renderer = makeRenderer(false);
    renderer.resize(1080,960);
    camera.setViewOffset(1458,820,520-.2*1458,436,270,240);
    window.capture = ([time,video]) => {
      workshop.pose(5,1,time);
      renderer.draw(workshop.scene,camera);
      return renderer.canvas.toDataURL(video ? 'image/jpeg' : 'image/png',.96);
    };
  });
  const video = process.argv.includes('--video');
  for (let frame=0; frame<(video ? 144 : 1); frame++) {
    const data = await page.evaluate(args => window.capture(args), [video ? frame/24 : 1.45,video]);
    const buffer = Buffer.from(data.split(',')[1], 'base64');
    if (!video) await writeFile('art/review/fitter.png',buffer);
    else if (!process.stdout.write(buffer)) await once(process.stdout,'drain');
  }
  if (!video) {
    await page.goto('http://127.0.0.1:5173/#work');
    await page.waitForSelector('.work-sign[data-projected]');
    await page.waitForTimeout(900);
    await page.screenshot({path:'art/review/work.png'});
  }
} finally {
  await browser.close();
}
