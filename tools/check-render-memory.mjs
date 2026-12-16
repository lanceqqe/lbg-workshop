// Run independently of the speed test. Allocation accounting and GC affect cadence.
// BASE_URL=http://127.0.0.1:4173/ SOAK_SECONDS=180 node tools/check-render-memory.mjs out.json
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const base=process.env.BASE_URL??'http://127.0.0.1:4173/';
const soak=Number(process.env.SOAK_SECONDS??120);
const viewport={width:1920,height:1080};
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium',headless:!process.env.HEADED});
const report={browser:browser.version(),platform:process.platform,headless:!process.env.HEADED,
 viewport,soak,observations:[],errors:[]};

// Count logical stores, not driver occupancy. One record per WebGL context.
// No strong references to allocations are retained across calls.
function monitor(){
  const logs=window.allocations=[];
  const proto=WebGL2RenderingContext.prototype;
  const contexts=new WeakMap(),storage=new WeakMap();
  const group=gl=>{
    if(!contexts.has(gl)){
      const info={textures:0,buffers:0,renderbuffers:0,formats:{},unknown:[],lost:false};
      logs.push(info);
      contexts.set(gl,info);
      gl.canvas.addEventListener('webglcontextlost',()=>{
        info.lost=true;
        contexts.delete(gl);
      },{once:true});
    }
    return contexts.get(gl);
  };
  function update(gl,type,object,bytes,format,slot='storage'){
    if(!object)return;
    const cells=storage.get(object)??new Map();
    const info=group(gl);
    const change=(key,delta)=>{
      info[type]+=delta;
      if(key)info.formats[key]=(info.formats[key]??0)+delta;
    };
    if(bytes===null){
      for(const cell of cells.values())change(cell.format,-cell.bytes);
      storage.delete(object);
      return;
    }
    const old=cells.get(slot);
    if(old)change(old.format,-old.bytes);
    change(format,bytes);
    cells.set(slot,{bytes,format});
    storage.set(object,cells);
  }
  const formats={
    1:['R8','R8UI','R8I','RED','ALPHA','LUMINANCE'],
    2:['R16F','R16I','R16UI','RG8','RG8I','RG8UI','RG','DEPTH_COMPONENT16','RGB565','RGB5_A1','RGBA4'],
    3:['RGB','RGB8','SRGB8'],
    4:['RGBA8','SRGB8_ALPHA8','RGBA','RGBA8UI','RGBA8I','RG16F','R32I','R32UI','R32F',
       'DEPTH_COMPONENT','DEPTH_COMPONENT24','DEPTH_COMPONENT32F','DEPTH24_STENCIL8','R11F_G11F_B10F','RGB10_A2'],
    6:['RGB16F'],8:['RGBA16F','RG32F','RG32UI','DEPTH32F_STENCIL8'],12:['RGB32F'],16:['RGBA32F','RGBA32UI'],
  };
  const table=new Map();
  for(const [bytes,names] of Object.entries(formats))for(const name of names)table.set(proto[name],[name,Number(bytes)]);
  function bytes(gl,format){
    if(table.has(format))return table.get(format);
    const {unknown}=group(gl);
    if(!unknown.includes(format))unknown.push(format);
    return [String(format),0];
  }
  const hook=(name,observe)=>{
    const original=proto[name];
    proto[name]=function(...args){
      const result=original.apply(this,args);
      if(!this.isContextLost())observe(this,...args);
      return result;
    };
  };
  const texBinding=(gl,t)=>gl.getParameter(
    t===gl.TEXTURE_2D?gl.TEXTURE_BINDING_2D:t===gl.TEXTURE_3D?gl.TEXTURE_BINDING_3D:
    t===gl.TEXTURE_2D_ARRAY?gl.TEXTURE_BINDING_2D_ARRAY:gl.TEXTURE_BINDING_CUBE_MAP);
  function tex(gl,target,levels,format,w,h,d=1){
    const [key,size]=bytes(gl,format);
    let total=0;
    for(let i=0;i<levels;i++){
      total+=w*h*d*size;
      w=Math.max(1,w>>1);
      h=Math.max(1,h>>1);
      if(target===gl.TEXTURE_3D)d=Math.max(1,d>>1);
    }
    update(gl,'textures',texBinding(gl,target),total*(target===gl.TEXTURE_CUBE_MAP?6:1),key);
  }
  hook('texStorage2D',tex);
  hook('texStorage3D',tex);
  function texImage(gl,target,level,format,...rest){
    const [key,size]=bytes(gl,format);
    const image=rest.length===3?rest.at(-1):null;
    const w=image?.width??rest[0],h=image?.height??rest[1];
    const d=target===gl.TEXTURE_3D||target===gl.TEXTURE_2D_ARRAY?rest[2]:1;
    update(gl,'textures',texBinding(gl,target),w*h*d*size,key,target+'/'+level);
  }
  hook('texImage2D',texImage);
  hook('texImage3D',texImage);
  function renderbuffer(gl,target,n,format,w,h){
    const [key,size]=bytes(gl,format);
    update(gl,'renderbuffers',gl.getParameter(gl.RENDERBUFFER_BINDING),w*h*Math.max(1,n)*size,key);
  }
  hook('renderbufferStorageMultisample',renderbuffer);
  hook('renderbufferStorage',(gl,t,...rest)=>renderbuffer(gl,t,1,...rest));
  hook('bufferData',(gl,target,source,_,offset=0,length=0)=>{
    const key=target===gl.ARRAY_BUFFER?gl.ARRAY_BUFFER_BINDING:
      target===gl.ELEMENT_ARRAY_BUFFER?gl.ELEMENT_ARRAY_BUFFER_BINDING:target;
    const unit=source.BYTES_PER_ELEMENT??1;
    const n=typeof source==='number'?source:length?length*unit:source.byteLength-offset*unit;
    update(gl,'buffers',gl.getParameter(key),n);
  });
  for(const [name,key] of [['Buffer','buffers'],['Texture','textures'],['Renderbuffer','renderbuffers']])
    hook('delete'+name,(gl,obj)=>update(gl,key,obj,null));

}
try{
  const context=await browser.newContext({viewport,deviceScaleFactor:1});
  const page=await context.newPage();
  const tab=await page.context().newCDPSession(page),session=await browser.newBrowserCDPSession();
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  await page.addInitScript(monitor);
  await page.goto(base+'?intro=0&shift=0#work');
  const live=async()=>page.waitForFunction(()=>document.documentElement.dataset.profile==='full'&&
    document.querySelector('#screen canvas')&&document.querySelector('.work-sign[data-projected]'),null,{timeout:90000});
  await live();
  const inspect=async label=>{
    await tab.send('HeapProfiler.collectGarbage');
    const heap=await tab.send('Runtime.getHeapUsage');
    const {processInfo}=await session.send('SystemInfo.getProcessInfo');
    let rssKiB=null;
    if(['linux','darwin'].includes(process.platform)){
      const processes=processInfo.filter(p=>['GPU','renderer','browser'].includes(p.type));
      const list=execFileSync('ps',['-o','pid=,rss=','-p',processes.map(p=>p.id).join(',')],{encoding:'utf8'});
      const byId=new Map(list.trim().split('\n').map(r=>r.trim().split(/\s+/).map(Number)));
      rssKiB=Object.fromEntries(['renderer','GPU','browser'].map(type=>[
        type,processes.filter(p=>p.type===type).map(p=>byId.get(p.id)??0),
      ]));
    }
    const data=await page.evaluate(()=>{
      const canvas=document.querySelector('#screen canvas');
      const gl=canvas?.getContext('webgl2');
      const allocations=window.allocations.filter(a=>!a.lost);
      return {atMS:Math.round(performance.now()),profile:document.documentElement.dataset.profile,
        lighting:document.documentElement.dataset.lighting,canvas:canvas?[canvas.width,canvas.height]:null,
        glError:gl?.getError(),allocations,logicalBytes:allocations.reduce((n,a)=>n+a.textures+a.buffers+a.renderbuffers,0)};
    });
    report.observations.push({label,...data,heap,rssKiB});
    console.log(label,data.atMS,data.canvas,'GL MB',Math.round(data.logicalBytes/1e6),'heap MB',Math.round(heap.usedSize/1e6),
      'backing MB',Math.round(heap.backingStorageSize/1e6),'KiB',rssKiB);
    if(data.glError!==undefined)assert.equal(data.glError,0);
  };
  await page.waitForTimeout(2400);
  await inspect('work');
  await page.locator('.inspect-bench').click();
  await page.waitForTimeout(2000);
  await inspect('bench');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1800);
  const start=Date.now();
  for(let n=0;Date.now()-start<soak*1000;n++){
    const view=['about','manifesto','security','contact','work'][n%5];
    await page.evaluate(view=>{location.hash=view},view);
    await page.waitForTimeout(Math.min(6000,Math.max(800,soak*100)));
    if(n%5===4)await inspect('tour-'+(n+1)/5);
  }
  await page.evaluate(()=>{location.hash='work'});
  await live();
  await page.waitForTimeout(1400);
  await inspect('afterTour');
  for(const size of [{width:980,height:744},viewport]){
    await page.setViewportSize(size);
    await page.waitForTimeout(1400);
    await inspect('resize-'+size.width);
  }
  if(process.env.SKIP_RESTORE!=='1'){
    await page.evaluate(()=>{
      const gl=document.querySelector('#screen canvas').getContext('webgl2');
      const ext=gl.getExtension('WEBGL_lose_context');
      if(!ext)throw Error('WEBGL_lose_context unavailable');
      gl.canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),600),{once:true});
      ext.loseContext();
    });
    await page.waitForFunction(()=>document.documentElement.dataset.profile==='static');
    await live();
    await page.waitForTimeout(1300);
    await inspect('restored');
  }
  for(let i=0;i<2;i++){
    // Exercise explicit disposal without destroying the allocation observer.
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false})));
    await page.waitForFunction(()=>!document.querySelector('#screen canvas'));
    await page.waitForTimeout(1200);
    await inspect('released-'+i);
    if(i===0){
      await page.reload();
      await live();
      await page.waitForTimeout(1200);
      await inspect('reopened');
    }
  }
  if(process.env.CHECK_RELEASE){
    for(const shot of report.observations.filter(o=>o.label.startsWith('released-'))){
      assert(shot.allocations.every(a=>!a.buffers&&!a.renderbuffers&&a.textures<=36),
        'Render targets or geometry survived disposal');
    }
  }
  assert.deepEqual(report.errors,[]);
}finally{
  await browser.close();
  await writeFile(process.argv[2]??'render-memory.json',JSON.stringify(report,null,2));
}
