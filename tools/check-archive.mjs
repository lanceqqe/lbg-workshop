import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser=await chromium.launch({channel:'chrome'});
try {
  for(const [width,height] of [[1458,820],[1024,768],[693,777],[390,844],[320,680]]) {
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<500});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:4173/?scene=archive#about');
    const active=id=>page.locator('#'+id+' .scene-copy[data-placard="active"]').waitFor({timeout:9000});
    await active('about');
    await page.locator('#about .action').click({timeout:3000});
    await active('work');
    const sections=await page.locator('.scene').evaluateAll(nodes=>nodes.map(n=>n.id));
    for(const id of sections) {
      await page.evaluate(hash=>location.hash=hash,id);
      await active(id);
      const report=await page.locator('#'+id+' .scene-copy').evaluate(copy=>{
        const body=copy.querySelector('.intro,.scene-list,a');
        const range=document.createRange();
        range.selectNodeContents(body);
        const selection=window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        const selected=selection.toString();
        selection.removeAllRanges();
        const rect=body.getBoundingClientRect();
        return {selected,inside:rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight,
          fits:copy.scrollHeight<=copy.clientHeight+1&&copy.scrollWidth<=copy.clientWidth+1,
          selectable:getComputedStyle(copy).userSelect==='text'};
      });
      assert(report.inside&&report.fits&&report.selected&&report.selectable,JSON.stringify({width,id,report}));
    }
    assert.equal(await page.locator('#contact .action').getAttribute('href'),'https://t.me/veter66');
    assert.deepEqual(errors,[]);
    console.log(width,height,'OK',sections.length);
    await page.close();
  }
} finally {await browser.close()}
