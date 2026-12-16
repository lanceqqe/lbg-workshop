// Actual first entry and native click/tap. Advance Chromium's clock by 16 ms.
// Compare the lens basis independently of perspective foreshortening.
import {dev,preview,guest,launch,output,errorsOn,traceSession,json} from './lab.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
const movie=process.env.RECORD==='1',check=process.env.BASELINE!=='1';
const origin=process.env.EDITION==='main'?preview:process.env.EDITION==='guest'?guest:dev;
const results=[];
try{
 for(const size of (process.env.SIZES??'390x844,1440x900,844x390').split(',')){
  const [width,height]=size.split('x').map(Number);
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:width<1000,isMobile:width<1000});
  const errors=errorsOn(page);
  if(origin===dev)await traceSession(page);
  const epoch=Date.parse('2026-12-16T00:00:00Z');
  await page.clock.install({time:new Date(epoch)});
  await page.clock.pauseAt(new Date(epoch+60000));
  await page.goto(origin+'?intro=1&shift=0&lang=ru#about');
  for(let i=0;i<500&&!await page.locator('.wear-glasses').count();i++){await page.clock.runFor(32);await page.waitForTimeout(40)}
  assert.equal(await page.locator('html').getAttribute('data-intro'),'waiting');
  const rect=await page.locator('.wear-glasses span').boundingBox();
  const x=rect.x+rect.width*.5,y=rect.y+rect.height*.5;
  await page.screenshot({path:out+'/'+size+'-waiting.jpg',quality:96});
  if(width<1000)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
  await page.clock.runFor(16);
  assert.equal(await page.locator('html').getAttribute('data-intro'),'playing');
  const frames=[];
  let video,exit;
  if(movie){
    video=spawn('ffmpeg',['-y','-hide_banner','-loglevel','error','-f','image2pipe','-framerate','125/4','-vcodec','mjpeg','-i','pipe:0','-an',
      '-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-threads','4','-crf','15','-preset','fast','-movflags','+faststart',out+'/'+size+'.mp4'],{stdio:['pipe','ignore','inherit']});
    exit=once(video,'close');
  }
  try{
    for(let i=0;i<=100;i++){
      if(i)await page.clock.runFor(32);
      if(origin===dev){
        frames.push(await page.evaluate(()=>{
          const {scene,camera,intro}=lab,leaf=scene.getObjectByName('lens-01'),rim=scene.getObjectByName('goggles');
          const basis=leaf.matrixWorld.elements;
          const axis=i=>Math.hypot(...basis.slice(i,i+3));
          const p=(x,y)=>{
            const v=camera.position.clone().set(x,y,0).applyMatrix4(leaf.matrixWorld).project(camera);
            return [(1+v.x)*innerWidth*.5,(1-v.y)*innerHeight*.5];
          };
          const [l,t,r,b]=[p(-.6,0),p(0,.6),p(.6,0),p(0,-.6)];
          return {intro,axisRatio:axis(0)/axis(4),scale:rim.scale.toArray(),centre:p(0,0),
            diameters:[Math.hypot(l[0]-r[0],l[1]-r[1]),Math.hypot(t[0]-b[0],t[1]-b[1])],
            depth:-rim.position.z};
        }));
      }
      const keep=[0,25,50,65,74,79,81,83,85,87,89,91,93,95,97,99,100].includes(i);
      if(keep||movie){
        const raw=await page.screenshot({path:keep?out+'/'+size+'-'+i+'.jpg':undefined,type:'jpeg',quality:96});
        if(video&&!video.stdin.write(raw))await once(video.stdin,'drain');
      }
    }
  }finally{if(video){video.stdin.end();assert.equal((await exit)[0],0)}}
  await page.clock.runFor(100);
  const final=await page.locator('html').getAttribute('data-intro');
  const error=Math.max(0,...frames.map(f=>Math.abs(f.axisRatio-1)));
  results.push({size,error,frames,final,errors});
  await json(out+'/intro.json',{chrome:browser.version(),origin,results});
  console.log(size,final,'max basis error',error,'at 90%',frames[90]?.diameters);
  assert.equal(final,'complete');assert.deepEqual(errors,[]);
  if(check&&origin===dev)assert(error<1e-6,'Lens stretched while approaching the eye');
  await page.close();
 }
}finally{await browser.close()}
