// With changed sources and an existing dist, verify an actual live upgrade.
import {chromium} from 'playwright-core';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const url='http://127.0.0.1:4173/#metrics';
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url);
  const ready=()=>page.waitForSelector('html[data-profile=full] #metrics .scene-copy[data-placard=active]');
  await ready();
  const script=()=>page.locator('script[type=module]').first().getAttribute('src');
  const before=await script();
  execFileSync('npm',['run','build']);
  const after=(await readFile('dist/index.html','utf8')).match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
  assert.notEqual(before,after,'Launch with a previously built dist and new sources');
  await page.waitForFunction(expected=>document.querySelector('script[type=module]')?.getAttribute('src')===expected,after,{timeout:18000});
  await ready();
  console.log('Auto-reload',before,'->',await script());
  await page.reload();
  await ready();
  assert.equal(await script(),after);
  assert((await (await page.request.get(url)).text()).includes('src="'+after+'"'));
  assert.deepEqual(errors,[]);
  await page.screenshot({path:(process.env.REVIEW_DIR??'art/review/shift')+'/fresh.jpg',quality:94});
  console.log('Manual reload confirmed',after);
}finally{await browser.close()}
