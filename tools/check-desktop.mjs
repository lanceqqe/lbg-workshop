import {chromium} from 'playwright-core';
import {readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const entry=(await readFile('dist/index.html','utf8')).match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
const dir=process.env.REVIEW_DIR??'art/review/shift/desktop';
await mkdir(dir,{recursive:true});
const width=Number(process.env.WIDTH??1440);
const height=Math.round(width*.625);
const chrome=await chromium.launch({channel:'chrome'});
try{
  const page=await chrome.newPage({viewport:{width,height}});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const url='http://127.0.0.1:4173/';
  assert((await (await page.request.get(url)).text()).includes(entry));
  const ids=process.argv.length>2?process.argv.slice(2):['metrics','team','work'];
  await page.goto(url+(ids[0]==='about'?'?intro=0':'')+'#'+ids[0]);
  await page.reload();
  for(const id of ids){
    await page.evaluate(id=>location.hash=id,id);
    await page.waitForSelector('html[data-profile=full] #'+id+' .scene-copy[data-placard=active]',{timeout:26000});
    assert.equal(await page.locator('script[type=module]').first().getAttribute('src'),entry);
    await page.waitForTimeout(450);
    await page.screenshot({path:dir+'/'+width+'-'+id+'.jpg',quality:96});
    console.log(entry,width,id);
    if(id==='work'){
      await page.locator('.inspect-bench').click();
      await page.waitForTimeout(1900);
      await page.screenshot({path:dir+'/'+width+'-bench.jpg',quality:96});
      await page.keyboard.press('Escape');
    }
  }
  assert.deepEqual(errors,[]);
}finally{await chrome.close()}
