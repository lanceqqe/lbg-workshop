// Diagnostic page only. Attribute actual GL submissions to the object
// about to be drawn, including shadow cameras and multi-draw members.
// Timing numbers from this instrumented run are NOT the release benchmark.
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 await page.routeWebSocket('**/*',()=>{});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,250))});
 const report=await page.evaluate(async()=>{
   const {PerspectiveCamera,Object3D}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,loadTransport}=await import('/tools/model-qa.ts');
   const {opticalOffset}=await import('/src/workshop/views.ts');
   const camera=new PerspectiveCamera(49,1920/1080,.035,45);
   camera.setViewOffset(1920,1080,opticalOffset(1920,1080),0,1920,1080);
   const {scene,pose,transport}=makeWorkshop(camera,false,{lighting:await loadTransport(),stills:true});
   const output=makeRenderer(false);
   output.resize(1920,1080);
   document.body.replaceChildren(output.canvas);
   const gl=output.canvas.getContext('webgl2');
   const stats={},queries=[],timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
   let group,pass,live=false,query;
   function phase(key){
     if(!live||pass===key)return;
     if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);query=null;}
     pass=key;
     if(timer&&key){
       query=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
       queries.push({query,key});
     }
   }
   function mesh(obj){
     let node=obj;
     while(node.parent&&node.parent!==scene)node=node.parent;
     group=node.name||obj.name||obj.type;
   }
   const orig=Object3D.prototype;
   orig.onBeforeShadow=function(renderer,obj,view,camera){
     if(!live)return;
     mesh(this);phase('shadow '+camera.layers.mask+' / '+(camera.isOrthographicCamera?'solar':camera.far));
   };
   orig.onBeforeRender=function(renderer,room,view,g,m){
     if(!live||!g)return;
     mesh(this);phase(view===camera?view.layers.mask===128?'depth':m?.transparent?'glass':'material':view.layers.isEnabled(6)?'mirror':'post');
   };
   function account(n){
     if(!live||!pass)return;
     const row=stats[pass]??={calls:0,tris:0,by:{},gpu:[]};row.calls++;row.tris+=n;
     const job=row.by[group]??={calls:0,tris:0};job.calls++;job.tris+=n;
   }
   for(const func of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
     const call=gl[func],offset=func.includes('Elements')?1:2;
     gl[func]=function(...a){
       if(a[0]===gl.TRIANGLES)account(a[offset]/3*(func.endsWith('Instanced')?a.at(-1):1));
       return call.apply(gl,a);
     };
   }
   const api=gl.getExtension('WEBGL_multi_draw');
   if(api){
     const draw=api.multiDrawElementsWEBGL;
     api.multiDrawElementsWEBGL=function(...a){
       let n=0;for(let i=0;i<a.at(-1);i++)n+=a[1][i+a[2]];
       account(n/3);return draw.apply(api,a);
     };
   }
   pose(0,1,2.92);output.prepare(scene,camera);
   for(let i=0;i<26;i++){
     pose(.46,1,2.92+i/60);
     await new Promise(requestAnimationFrame);
     live=i>=14;
     output.draw(scene,camera);phase(null);
   }
   live=false;
   const data=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
   for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
   for(const {query,key} of queries){
     if(stats[key]&&gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)&&!gl.getParameter(timer.GPU_DISJOINT_EXT))
       stats[key].gpu.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
     gl.deleteQuery(query);
   }
   for(const row of Object.values(stats)){
     row.perFrame=Math.round(row.tris/12);row.meanCalls=Math.round(row.calls/12);
     row.gpuMs=+((row.gpu.reduce((a,b)=>a+b,0)/12).toFixed(3));
     row.largest=Object.entries(row.by).sort((a,b)=>b[1].tris-a[1].tris).slice(0,8)
       .map(([name,item])=>[name,Math.round(item.tris/12),Math.round(item.calls/12)]);
   }
   transport.dispose();output.dispose(scene);return stats;
 });
 if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2));
 for(const [key,row] of Object.entries(report))console.log(key,row.perFrame,row.meanCalls,row.gpuMs,row.largest.slice(0,4));
}finally{await browser.close()}
