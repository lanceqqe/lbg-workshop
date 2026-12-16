import { activatePanel } from './panel-actions.mjs';
// Exercise the interlock in the production build, with sound disabled.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[],files=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/\.(wav|mp3)(\?|$)/.test(r.url()))files.push(r.url())});
  await page.goto((process.env.BASE_URL??'http://127.0.0.1:4173/')+'?intro=0&lang=ru&shift=0#contact');
  const running=()=>page.waitForSelector('canvas[data-line=running]',{timeout:60000});
  await running();
  assert.equal(await page.locator('.test-explosion,.sound-toggle,.audio-credits').count(),0);
  assert.equal(await page.locator('.audio-switch').count(),1);
  for(const cancel of [true,false]){
    await activatePanel(page);
    assert.equal(await page.locator('.stop-reaction').count(),1);
    if(cancel){
      await page.keyboard.press('Escape');await running();
      console.log('Escape OK');
    }
  }
  await page.waitForSelector('canvas[data-line=ruptured]',{timeout:90000});
  await page.keyboard.down('ArrowLeft');await page.waitForTimeout(970);await page.keyboard.up('ArrowLeft');
  await page.locator('.restart-workshop').waitFor({timeout:45000});
  assert.deepEqual(files,[]);
  await Promise.all([page.waitForEvent('load'),page.locator('.restart-workshop').click()]);
  await running();
  assert.deepEqual(errors,[]);
  console.log('Silent panel rupture and reload OK');
}finally{await browser.close()}
