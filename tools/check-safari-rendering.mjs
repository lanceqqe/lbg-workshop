// Local macOS Safari QA without enabling Remote Automation. Serve the built
// site in a fixed same-origin frame, capture only its WebGL output and close
// the temporary server. The outer frame never accesses other browser tabs.
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {execFile} from 'node:child_process';
const out=resolve(process.argv[2]??'/tmp/workshop-safari');
const dist=resolve(process.env.DIST??'dist');
await mkdir(out,{recursive:true});
const token=randomBytes(13).toString('hex');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.bin':'application/octet-stream','.webp':'image/webp','.svg':'image/svg+xml'};
const test=()=>{
 const send=(type,item)=>fetch('/'+TOKEN+'/'+type,{method:'POST',body:JSON.stringify(item)}).catch(()=>{});
 const outer=window.parent;
 const record={agent:navigator.userAgent,dpr:devicePixelRatio,errors:[],warnings:[],views:{},times:[]};
 addEventListener('error',e=>{record.errors.push(String(e.message));send('message','error '+e.message)});
 for(const level of ['error','warn']){
   const original=console[level];
   console[level]=function(...args){
     const value=args.join(' ').slice(0,830);const list=level==='warn'?record.warnings:record.errors;
     if(list.length<20)list.push(value);
     original.apply(this,args)
   }
 }
 let count=0,request,measure,last;
 const raf=requestAnimationFrame.bind(window);
 const gl=WebGL2RenderingContext.prototype,draw=gl.drawElements;
 gl.drawElements=function(...args){if(this.canvas.parentNode?.id==='screen')count++;return draw.apply(this,args)};
 window.requestAnimationFrame=cb=>raf(t=>{
   const before=count;
   cb(t);
   if(count>before){
     if(!record.readyMs)record.readyMs=performance.now();
     if(measure&&last&&t>last)record.times.push(t-last);
     last=t;
     if(request){
       const c=document.querySelector('#screen canvas'),g=c.getContext('webgl2');
       const view=request;request=null;
       record.views[view]={profile:document.documentElement.dataset.profile,lighting:document.documentElement.dataset.lighting,hash:location.hash,canvas:[c.width,c.height],size:[innerWidth,innerHeight],hdr:!c.classList.contains('direct-light'),error:g.getError(),lost:g.isContextLost(),multiDraw:!!g.getExtension('WEBGL_multi_draw'),active:document.querySelector('section:has([data-placard=active])')?.id};
       send('message',[view,record.views[view]]);
       send('image',{name:view,data:c.toDataURL('image/jpeg',.954).split(',')[1]});
     }
   }
 });
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const shot=async name=>{request=name;for(let i=0;request&&i<50;i++)await wait(90);await wait(370)};
 send('message',[navigator.userAgent,innerWidth,innerHeight,document.visibilityState]);
 addEventListener('load',async()=>{
   try{
     const start=Date.now();
     while(!document.querySelector('.work-sign[data-projected]')&&Date.now()-start<55000)await wait(230);
     if(!record.readyMs)throw Error('No rendered frame, profile '+document.documentElement.dataset.profile);
     await wait(1200);
     await shot('work');
     document.querySelector('.inspect-bench').click();
     await wait(2600);
     record.inspect=!document.querySelector('.return-bench').hidden;
     await shot('inspection');
     document.querySelector('.return-bench').click();
     location.hash='security';
     await wait(2400);await shot('security');
     window.frameElement.style.width='832px';window.frameElement.style.height='602px';
     await wait(920);await shot('resized');
     window.frameElement.style.width='960px';window.frameElement.style.height='540px';
     location.hash='about';await wait(1740);await shot('about');
     measure=true;await wait(5500);measure=false;
     record.last=document.querySelector('#screen canvas').getContext('webgl2').getError();
     if(record.times.length)record.fps=record.times.length*1000/record.times.reduce((s,v)=>s+v);
   }catch(e){record.errors.push(String(e))}
   await send('result',record);outer.postMessage(TOKEN,location.origin);
 });
};
let origin,stop,result;
const server=createServer(async(req,res)=>{
 try{
  const {pathname}=new URL(req.url,origin);
  if(req.headers.host!==new URL(origin).host){res.writeHead(400);return res.end();}
  res.setHeader('cache-control','no-store');
  if(req.method==='POST'&&pathname.startsWith('/'+token+'/')&&req.headers.origin===origin){
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>8000000)throw Error('Too long')}
   const x=JSON.parse(raw);
   if(pathname.endsWith('/image')&&/^[a-z]+$/.test(x.name))await writeFile(out+'/safari-'+x.name+'.jpg',Buffer.from(x.data,'base64'));
   if(pathname.endsWith('/message'))console.log(JSON.stringify(x).slice(0,350));
   if(pathname.endsWith('/result')){
    result=x;
    await writeFile(out+'/safari.json',JSON.stringify(x,null,2));console.log('finished',x.readyMs,x.fps,x.errors,x.warnings?.slice(0,3));setTimeout(stop,1200);
   }
   res.writeHead(204);return res.end()
  }
  if(pathname==='/'+token){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(`<!doctype html><meta charset=utf-8><title>LBG · Проверка Safari</title><style>body{background:#161817;color:#e0caa1;font:16px system-ui;margin:0;display:grid;place-items:center;min-height:100vh}iframe{border:none}</style><iframe style="width:960px;height:540px" src="/?intro=0&shift=0#work"></iframe><script>addEventListener('message',event=>{if(event.origin===location.origin&&event.data==='${token}'){document.body.innerHTML='<main>Проверка мастерской завершена. Окно можно закрыть.</main>';window.close()}})</script>`);
  }
  if(pathname==='/'){
   const html=await readFile(dist+'/index.html','utf8');res.setHeader('Content-Type','text/html; charset=utf-8');
   return res.end(html.replace('<head>','<head><script>const TOKEN="'+token+'";('+test.toString()+')();</script>'));
  }
  const file=resolve(dist,'.'+pathname);
  if(!file.startsWith(dist+'/')||!mime[extname(file)])throw Error('File type');
  const meta=await stat(file);if(!meta.isFile())throw Error('Not a file');
  res.setHeader('Content-Type',mime[extname(file)]);res.setHeader('Content-Length',meta.size);createReadStream(file).pipe(res)
 }catch{res.writeHead(404);res.end()}
});
server.listen(0,'127.0.0.1',()=>{
 origin='http://127.0.0.1:'+server.address().port;
 console.log('Local Safari test',origin);
 execFile('open',[...(process.env.FRONT?[]:['-g']),'-a','Safari',origin+'/'+token],err=>{if(err)console.error(err.message)});
});
const timer=setTimeout(()=>{console.log('Timed out');stop()},105000);
stop=()=>{clearTimeout(timer);server.close();server.closeAllConnections()};

await new Promise(resolve=>server.once('close',resolve));
assert(result,'No Safari result returned');
assert.deepEqual(result.errors,[]);
assert(result.inspect&&result.times.length>0);
for(const name of ['work','inspection','resized','security','about']){
  const shot=result.views[name];
  assert(shot&&!shot.lost&&shot.error===0&&shot.lighting==='baked'&&shot.profile==='full',name);
}
