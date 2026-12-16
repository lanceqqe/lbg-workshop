// Playwright forces focus even on a hidden page. Use a separate local
// Chrome for Testing process with a temporary profile and a private pipe
// to observe actual Page Visibility transitions without that override.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import assert from 'node:assert/strict';

const profile=await mkdtemp(join(tmpdir(),'workshop-visible-'));
const headless=!process.env.HEADED;
const browser=spawn(chromium.executablePath(),[
  '--user-data-dir='+profile,'--no-default-browser-check','--no-first-run','--disable-background-networking',
  '--remote-debugging-pipe','--no-startup-window','--window-size=1152,794',
  ...(headless?['--headless=new']:['--disable-backgrounding-occluded-windows']),
],{stdio:['ignore','ignore','ignore','pipe','pipe']});
const finished=once(browser,'exit');
let serial=0,fragment='';
const waiting=new Map();
browser.stdio[4].setEncoding('utf8').on('data',text=>{
  const packets=(fragment+text).split('\0');
  fragment=packets.pop();
  for(const packet of packets){
    if(!packet)continue;
    const {id,error,result}=JSON.parse(packet);
    if(!waiting.has(id))continue;
    const {resolve,reject,timer}=waiting.get(id);
    clearTimeout(timer);waiting.delete(id);
    if(error)reject(Error(error.message));
    else resolve(result);
  }
});
function send(method,params={},sessionId){
  const id=++serial;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{waiting.delete(id);reject(Error('Timeout '+method));},20000);
    waiting.set(id,{resolve,reject,timer});
    browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
}
try{
  const {product}=await send('Browser.getVersion');
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const run=async expression=>{
    const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,returnByValue:true},sessionId);
    if(exceptionDetails)throw Error(exceptionDetails.text);
    return result.value;
  };
  await send('Page.enable',{},sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.tabLog=[];window.submissions=0;
    const gl=WebGL2RenderingContext.prototype;
    const draw=gl.drawElements;
    gl.drawElements=function(...args){
      if(this.canvas.parentNode?.id==='screen')submissions++;
      return draw.apply(this,args);
    };
    document.addEventListener('visibilitychange',()=>{
      tabLog.push({state:document.visibilityState,at:performance.now(),submissions});
    });
  `},sessionId);
  await send('Page.navigate',{url:(process.env.BASE_URL??'http://127.0.0.1:4173/')+'?intro=0&shift=0#work'},sessionId);
  await send('Target.activateTarget',{targetId});
  const start=Date.now();
  while(!await run("document.documentElement?.dataset.profile==='full'&&window.submissions>0")){
    if(Date.now()-start>60000)throw Error('No rendered workshop. State '+await run('document.visibilityState'));
    await pause(300);
  }
  await pause(750);
  const before=await run('({state:document.visibilityState,submissions})');
  const other=await send('Target.createTarget',{url:'about:blank',background:false,newWindow:false});
  await send('Target.activateTarget',{targetId:other.targetId});
  await pause(2340);
  const hidden=await run('({state:document.visibilityState,submissions})');
  await send('Target.activateTarget',{targetId});
  await pause(1400);
  const after=await run(`({state:document.visibilityState,submissions,events:window.tabLog,
    glError:document.querySelector('#screen canvas').getContext('webgl2').getError(),
    profile:document.documentElement.dataset.profile,lighting:document.documentElement.dataset.lighting})`);
  const report={product,headless,before,hidden,after};
  console.log(report);
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2));
  const i=after.events.findLastIndex(e=>e.state==='hidden');
  assert.equal(before.state,'visible');
  assert.equal(hidden.state,'hidden');
  assert(i>=0&&after.events[i+1]?.state==='visible');
  assert.equal(after.events[i].submissions,after.events[i+1].submissions);
  assert(after.submissions>hidden.submissions&&after.glError===0&&after.profile==='full'&&after.lighting==='baked');
}finally{
  if(browser.exitCode===null)await send('Browser.close').catch(()=>browser.kill());
  await finished;
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
