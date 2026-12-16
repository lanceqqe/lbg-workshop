// Render the live room for no-WebGL, no-script and reduced-motion readers.
// Their text already lives in HTML, so the travelling placards stay folded.
import {chromium} from 'playwright-core';
import {execFileSync} from 'node:child_process';
import {mkdtemp, mkdir, writeFile, copyFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=await mkdtemp(join(tmpdir(),'workshop-stills-'));
const target=process.env.STILL_OUTPUT??'public/media';
const width=1458,height=820;
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
let server;
try{
  if(!process.env.BASE_URL){
    const {createServer}=await import('vite');
    server=await createServer({server:{host:'127.0.0.1',port:5193,hmr:false},logLevel:'error'});
    await server.listen();
  }
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.BASE_URL??server.resolvedUrls.local[0])+'?graphics=off');
  const sections=await page.evaluate(async({w,h})=>{
    const {PerspectiveCamera,MathUtils}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/src/workshop/workshop.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const {setWorkshopLens,views}=await import('/src/workshop/views.ts');
    const {loadTransport}=await import('/src/render/baked-light.ts');
    const camera=new PerspectiveCamera(49,w/h,.035,45);
    setWorkshopLens(camera,w,h);
    const {scene,pose,placards,transport}=makeWorkshop(camera,false,{lighting:await loadTransport(),stills:true});
    const output=makeRenderer(false);
    if(!transport||!output||output.canvas.classList.contains('direct-light'))throw Error('Full renderer and lighting are required');
    placards.layout(camera,w,h);
    output.resize(w,h);
    output.prepare(scene,camera);
    const ids=Array.from(document.querySelectorAll('section.scene'),s=>s.id);
    if(ids.length!==views.length)throw Error('Mismatched HTML sections');
    // Give the recorder actual samples on its way to the fixed instant.
    for(let j=0;j/60<2.92;j++)pose(0,1,j/60);
    window.capture=i=>{
      pose(i,1,2.92);
      scene.traverseVisible(node=>{
        if(node.isSkinnedMesh||node.isBone||node.name.startsWith('placard-'))throw Error('Unexpected '+node.name);
      });
      // Integrate a full subpixel sequence at one mechanical instant.
      for(let frame=0;frame<17;frame++)output.draw(scene,camera);
      const canvas=output.canvas;
      if(canvas.width!==2*w||canvas.height!==2*h||canvas.getContext('webgl2').getError())throw Error('Invalid render');
      return canvas.toDataURL('image/png').split(',')[1];
    };
    window.release=()=>{transport.dispose();output.dispose(scene);};
    return ids;
  },{w:width,h:height});
  for(const [i,id] of sections.entries()){
    const raw=await page.evaluate(index=>window.capture(index),i);
    const png=join(directory,id+'.png');
    await writeFile(png,Buffer.from(raw,'base64'));
    execFileSync('cwebp',['-quiet','-q','93','-m','6','-sharp_yuv','-resize','2187','1230',png,'-o',join(directory,id+'.webp')]);
    console.log(id,'2916 × 1640 → 2187 × 1230');
  }
  if(errors.length)throw Error(errors.join('\n'));
  await page.evaluate(()=>window.release());
  await page.close();
  await mkdir(target,{recursive:true});
  for(const id of sections)await copyFile(join(directory,id+'.webp'),join(target,id+'.webp'));
}finally{
  await browser.close();
  await server?.close();
  await rm(directory,{force:true,recursive:true});
}
