// Development-only instrumentation. No test switch, global or synthetic input ships.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
export const route='about manifesto capabilities stack process work security team metrics contact'.split(' ');
export const dev=process.env.DEV_URL??'http://127.0.0.1:5173/';
export const preview=process.env.PREVIEW_URL??'http://127.0.0.1:4173/';
export const guest=process.env.GUEST_URL??'http://127.0.0.1:4185/';
export const launch=()=>chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
export async function output(){
  assert(process.argv[2],'Specify a new output directory');
  await mkdir(process.argv[2],{recursive:true});
  return process.argv[2];
}
export const json=(path,data)=>writeFile(path,JSON.stringify(data,null,2)+'\n');
export function errorsOn(page){
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text()); console.error(m.text().slice(0,500))}});
  return errors;
}
export async function station(page,name){
  await page.evaluate(id=>{
    if(location.hash==='#'+id)document.getElementById(id).scrollIntoView({block:'start'});
    else location.hash=id;
  },name);
  await page.waitForFunction(([i,id])=>document.getElementById('screen').dataset.progress!==undefined&&
    Math.abs(+document.getElementById('screen').dataset.progress-i)<.00005&&
    document.querySelector('#'+id+' .scene-copy[data-placard=active]'),[route.indexOf(name),name],{timeout:12000});
}
export async function live(page,origin=preview,lang='ru',section='about'){
  await page.goto(origin+'?intro=0&shift=0&lang='+lang+'#'+section);
  await page.waitForSelector('html[data-profile=full] #screen canvas',{timeout:60000});
  await page.evaluate(()=>document.fonts.ready);
  await station(page,section);
}
export async function traceSession(page,{fixed=false}={}){
  await page.routeWebSocket('**/*',()=>{});
  await page.route(/\/src\/engine\/session\.ts(\?|$)/,async r=>{
    const response=await r.fetch();
    let code=await response.text();
    const key='const observer = new ResizeObserver(requestFrame);';
    assert(code.includes(key));
    code=code.replace(key,key+'\nwindow.lab={stage,output,camera,canvas,scene,drag,options,walk,job,pose,placards,views,frame:0,get detail(){return detail},get time(){return driveTime},get intro(){return introElapsed/introDuration}};');
    if(fixed){
      const clock=/driveTime \+= delta \/ [^;]+;/;
      assert(clock.test(code));
      code=code.replace(clock,process.env.PREROLL?
        'if(!lab.primed){for(let i=0;i/60<2.92;i++)pose(0,1,i/60);lab.primed=true;}driveTime=lab.timeOverride??2.92;':
        'driveTime=window.lab.timeOverride??2.92;');
      const draw='output.draw(scene, camera, detail);';
      assert(code.includes(draw));
      code=code.replace(draw,'if(!window.lab.locked) '+draw);
    }
    await r.fulfill({response,body:code});
  });
}
