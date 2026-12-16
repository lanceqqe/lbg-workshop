import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
const entry=(await readFile('dist/index.html','utf8')).match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width:583,height:777},deviceScaleFactor:2});
  const errors=[],characterRequests=[];
  page.on('request',req=>{
    if(/\/(?:mechanic\.glb|portraits\.bin|glove\.bin|complexions\.webp|cloth\/)/i.test(req.url()))characterRequests.push(req.url());
  });
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const out=process.env.REVIEW_DIR??'art/review/gaze';
  await mkdir(out,{recursive:true});
  const preview='http://127.0.0.1:4173/';
  const html=await (await page.request.get(preview)).text();
  assert(html.includes('src="'+entry+'"'));
  await page.goto(preview+'?intro=0&shift=0#security');
  await page.reload();
  await page.waitForSelector('#security .scene-copy[data-placard=active]');
  assert.equal(await page.locator('script[type=module]').first().getAttribute('src'),entry);
  // A desktop side panel often starts narrow, then expands. It should
  // render the same full scene throughout, with its original game state.
  const canvas=await page.waitForSelector('#screen canvas[data-line=running]');
  const state=()=>page.evaluate(first=>({
    profile:document.documentElement.dataset.profile,
    light:document.documentElement.dataset.lighting,
    same:first===document.querySelector('#screen canvas'),
    width:first.width,height:first.height,
  }),canvas);
  const narrow=await state();
  await page.screenshot({path:out+'/security-narrow.png'});
  await page.setViewportSize({width:931,height:777});
  await page.waitForFunction(()=>document.querySelector('#screen canvas')?.clientWidth===931);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const expanded=await state();
  await page.screenshot({path:out+'/security-expanded.png'});
  console.log('Panel size change',narrow,expanded);
  assert.deepEqual(narrow,{profile:'full',light:'baked',same:true,width:1166,height:1554});
  assert.deepEqual(expanded,{profile:'full',light:'baked',same:true,width:1862,height:1554});
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(()=>location.hash='metrics');
  await page.reload();
  assert.equal(await page.locator('script[type=module]').first().getAttribute('src'),entry);
  for(const id of ['metrics','work','team']){
    await page.evaluate(id=>location.hash=id,id);
    await page.waitForSelector('html[data-profile=full] #'+id+' .scene-copy[data-placard=active]');
    await page.screenshot({path:out+'/preview-'+id+'.jpg',quality:94});
  }
  console.log('Reloaded',entry,'1280 × 800, full');
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const counts=await page.evaluate(async()=>{
    const {PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/src/workshop/workshop.ts');
    return [true,false].map(lite=>{
      const {scene,pose}=makeWorkshop(new PerspectiveCamera(),lite);
      const characters=new Set(),stations=new Set();
      for(const pos of [0,1.3,5,8,9,7.85,5,0]){
        pose(pos,1,1.45,false,0,0,pos===5?1:0);
        scene.traverse(o=>{
          if(o.isSkinnedMesh||o.isBone||/rigged-mechanic|apron panel|fitted glove|operator fixation|fitter fixation/i.test(o.name))characters.add(o.uuid);
          if(o.name.startsWith('station-'))stations.add(o.uuid);
        });
      }
      return {characters:characters.size,stations:stations.size};
    });
  });
  assert.deepEqual(counts,[{characters:0,stations:10},{characters:0,stations:10}]);
  assert.deepEqual(characterRequests,[]);
  await page.close();
  const touch=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  touch.on('pageerror',e=>errors.push(e.message));
  for(const [choice,profile,light] of [['','full','baked'],['full','full','baked']]){
    await touch.goto(preview+'?intro=0'+(choice?'&graphics='+choice:'')+'#security');
    await touch.waitForSelector('#screen canvas[data-line=running]');
    assert.equal(await touch.locator('html').getAttribute('data-profile'),profile);
    assert.equal(await touch.locator('html').getAttribute('data-lighting'),light);
    console.log('Touch',choice||'auto',profile,light);
  }
  assert.deepEqual(errors,[]);
  console.log('No character assets, bones or costumes in lite or full',counts);
}finally{await browser.close()}
