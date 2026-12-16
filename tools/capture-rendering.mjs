// Fixed viewpoints for direct comparisons of the live WebGL frame, with the navigation stowed as in free walk.
import { isolateOptics } from './study-optics.mjs';
import { layoutStudy } from './study-power-layout.mjs';
import { chromium } from 'playwright-core';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
const out=process.argv.slice(2).find(a=>!a.startsWith('--'))??'/tmp/workshop-capture';
const base=process.env.BASE_URL??'http://127.0.0.1:5173/';
const w=+(process.env.WIDTH??1920),h=+(process.env.HEIGHT??Math.round(w*.5625));
const bay=Math.PI/28;
function wall(x,y,z,i=0){
 const a=bay*(1+2*i);
 return [(12.23-z)*Math.sin(a)-x*Math.cos(a),1.92+y,(12.23-z)*Math.cos(a)+x*Math.sin(a)-4];
}
const study=process.env.STUDY??'normal';
const skyAngles={
  oculus:[1.58,2.41,3.82,0,7.40,-4,31],
  zenith:[1.85,2.24,-.38,0,7.76,-4,40],
  globe:[-2.63,3.27,-4.55,0,7.83,-4,48],
  fromWalk:[-.37,3.58,5.76,.18,7.42,-4,40],
  skyClose:[1.35,4.64,1.48,0,8.03,-4,24],
};
const angles={
 about:0,manifesto:1,capabilities:2,stack:3,process:4,work:5,bench:5,security:6,team:7,metrics:8,contact:9,
 pressDrive:[1.35,1.81,-.79,.58,1.5,-.33,54,7],
 pressBack:[.082,1.75,-.748,.534,1.535,-.32,51,7],
 lineWalk:[-1.48,2.24,-.32,-3.55,1.4,-4.07,57],
 pressWalk:[2.683,1.712,-7.052,1.21,1.365,-7.168,56],
 mintRear:[.37,1.757,-1.537,.26,1.58,-.32,51,1],
 winding:[.697,1.782,1.12,.08,1.607,0,42,2],
 rolls:[-.578,1.571,.796,-.02,1.410,0,33,4],
 weights:[.91,1.84,1.14,-.2,1.43,.04,42,8],
 drawer:[.226,.824,1.36,-.446,.456,.26,47,7],
 pump:[-1.087,1.667,.776,-.691,1.36,.139,50,6],
 pressScrew:[-.843,1.947,.27,-.47,1.866,-.115,35,7],
 rollEnd:[-.76,1.66,-.537,-.42,1.505,-.3,37,7],
 rollFront:[-.804,1.434,.756,-.372,1.264,.42,42,7],
 reverse1:.52,reverse2:4.53,reverse3:7.51,
 low:[-1.42,.356,-.936,-.32,1.98,-4,63],
 wall:[...wall(.36,1.10,1.61),...wall(-.012,.84,.1),58],
 hall:[.74,2.02,1.77, 0,2.78,-4,60],
 engine:[-2.21,4.56,3.69, 0,4.04,-4,52],
 pipes:[.68,2.47,-.44, 2.02,2.88,-2.59,48],
 pipe:[1.49,2.84,-1.65, 2.03,2.986,-2.43,38],
 amber:[-1.75,2.47,-1.34, -2.18,2.76,-2.48,37],
 drive:[.7,2.88,-.69, .01,2.84,-2.5,42],
 pool:[3.39,1.14,-8.31, 4.12,.74,-6.78,58],
 stone:[-1.78,1.13,1.42, -2,.76,.17,54],
 crown:[-2.05,6.99,-.855, 0,6.4,-4,49],
 roof:[-4.46,3.56,-1.54, -7,6.47,-11.36,55],
 lantern:[-5.26,3.22,-4.1, -10,5.21,-10.57,52],
 aisle:[-3.55,1.77,3.39, -1.4,1.07,-1.08,56],
 channel:[-3.4,1.07,.22,-1.34,.70,.4,54],
 bridge:[4.22,2.02,-10.41, 3.73,1.12,-6.79,55],
 brass:[-.956,3.02,-.87,-.25,2.93,-2.63,50],
 twin:[2.91,2.1,-1.44,2.02,2.69,-2.48,52],
 manifold:[-.567,1.52,.495,-.843,1.40,-.096,39,3],
 lathe:[.167,1.63,1.12,.03,1.47,0,36,9],
 clock:[-1.415,1.629,1.011,-1.085,1.473,.335,43,5],
 tools:[-.644,1.56,1.02,-.882,1.027,.385,44,5],
 dial:[.4,1.51,.638,.13,1.356,0,43,6],
 terminal:[-.821,1.54,.784,-.895,1.354,0,39,9],
 press:[-.92,2.148,1.30,0,1.446,.012,39,7],
 vessels:[...wall(-.085,.97,2.48),...wall(0,.827,.1),41],
 pumpCase:[-.583,1.594,.741,-.706,1.398,.126,51,6],
 benchClock:[-1.428,1.704,.81,-1.71,1.567,.094,45,5],
 spring:[-1.326,1.612,.489,-1.573,1.523,.089,28,5],
 recorder:[-.455,1.426,.565,-.747,1.295,.114,38,8],
 jaws:[-.047,1.668,.545,-.341,1.498,.032,36,9],
 crossSlide:[.074,1.832,.589,.288,1.484,.157,39,9],
 delivery:[.309,1.494,1.315,0,1.253,.52,44,9],
 sheetMetal:[.537,1.795,.679,.078,1.51,.122,46,4],
 wireExit:[.26,2.221,-.81,.13,1.873,-.131,49,2],
 cabinet:[-.204,.548,.729,-.45,.436,.302,55,7],
 case:[...wall(-.417,.741,1.201,7),...wall(-.266,.567,.3,7),46],
 books:[...wall(-.497,1.449,1.22,7),...wall(-.314,1.045,.322,7),45],
 exhibit:[...wall(-.335,.854,1.52,8),...wall(-.519,.839,.165,8),55],
 level:[...wall(-.513,.723,.971),...wall(-.254,.586,.341),38],
 windowLead:[...wall(.4,3.443,1.62),...wall(-.06,3.99,.16),60],
 portal:[...wall(.055,2.35,3.27),...wall(.036,3.695,.055),65],
 armillary:[1.09,6.706,-1.673,.081,7.172,-4.01,54],
 stairs:[-1.221,1.047,-1.631,-2.113,.348,-.959,49],
 handrail:[.81,2.947,5.457,.351,2.474,4.639,54],
 wetRim:[2.177,.126,-3.924,2.244,0,-3.879,26,null,9],
 wetRimRight:[2.226,.138,-4.001,2.297,0,-3.946,26,null,9],
 receiverLeft:[2.18,2.436,-.74,1.439,2.292,-1.819,39,null,9],
 receiverRight:[2.453,2.436,-.92,1.439,2.292,-1.819,39,null,9],
 puddleLeft:[3.175,1.14,-8.22,4.12,.74,-6.78,58],
 puddleRight:[3.579,1.14,-8.462,4.12,.74,-6.78,58],
 inlet8:[1.219,1.509,-.708,.684,1.372,-.507,52,7],
 inlet1:[.565,1.556,-1.132,.036,1.479,-.454,47,0],
 inlet2:[.207,1.842,-1.494,.693,1.412,-.574,50,1],
 inlet3:[-.19,1.583,-1.147,-.681,1.363,-.528,53,2],
 inlet5:[-.332,1.65,-1.182,-.67,1.358,-.532,48,4],
 inlet10:[.29,1.56,-1.246,.67,1.383,-.532,46,9],

};
if(process.env.VIEWS)Object.assign(angles,JSON.parse(process.env.VIEWS));
const channel=process.env.CHROME_CHANNEL??'chrome';
const browser=await chromium.launch({channel});
const errors=[];
try{
 if(process.argv.includes('--site'))await site();
 else await scene();
}finally{await browser.close()}

async function scene(){
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
 await page.routeWebSocket('**/*',()=>{});
 const verifyStudy=await isolateOptics(page,study);
 await page.route('**/__capture__',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><link rel="icon" href="data:,"><body></body>'}));
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(['error','warning'].includes(m.type()))console.error(m.text().slice(0,3100))});
 await page.goto(base+'__capture__');
 await mkdir(out,{recursive:true});
 if(process.env.LAYOUT)await page.addScriptTag({content:'window.study='+layoutStudy.toString()});
 const reference=process.env.REFERENCE?JSON.parse(await readFile(process.env.REFERENCE,'utf8')):null;
 if(reference)assert.deepEqual(reference.resolution,[w,h]);
 const lossless=process.env.LOSSLESS==='1';
 const info=await page.evaluate(async ({w,h,layout,lamp,study,reference,preRoll,lossless})=>{
   const {PerspectiveCamera,MathUtils,Vector3}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,loadTransport}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   const {setWorkshopLens}=await import('/src/workshop/views.ts');
   const {auxiliaryReady}=await import('/src/render/auxiliary.ts');
   await auxiliaryReady;
   const camera=new PerspectiveCamera(49,w/h,.035,45);
   const lighting=study==='no-transport'?undefined:await loadTransport();
   const {scene,pose,placards,transport}=makeWorkshop(camera,false,{lighting,stills:true,clock:machineClock(0)});
   if(layout)await window.study(scene,layout);
   const output=makeRenderer(false);
   if((!transport&&study!=='no-transport')||!output)throw Error('Renderer unavailable');
   if(study==='direct'||study==='solar'){
     transport.weight.value=0;scene.environmentIntensity=0;
   }
   output.resize(w,h);
   const drag=lamp?(await import('/src/workshop/drag.ts')).makeDrag(scene,camera,output.canvas):null;
   const gl=output.canvas.getContext('webgl2');
   output.prepare(scene,camera);
   const counts=new Map(),materials=new Set(),geometry=new Set(),lights=[];
   let meshes=0,faces=0;
   scene.traverse(n=>{
     if(n.isLight)lights.push([n.name,n.type,n.intensity,n.distance,n.castShadow]);
     if(!n.isMesh)return;
     meshes++;materials.add(n.material);geometry.add(n.geometry);
     const count=(n.geometry.index?.count??n.geometry.attributes.position.count)/3;
     let parent=n;while(parent.parent&&parent.parent!==scene)parent=parent.parent;
     const name=parent.name||parent.type;
     counts.set(name,(counts.get(name)??0)+count);
     faces+=count;
   });
   let current;
   for(let j=0;j/60<preRoll;j++)pose(0,1,j/60);
   window.setView=([name,entry,t,exposures,offset=0,detail=name==='bench'?1:0])=>{
     const stock=typeof entry==='number';
     camera.clearViewOffset();
     if(stock)setWorkshopLens(camera,w,h);
     else{camera.fov=entry[6];camera.updateProjectionMatrix();}
     placards.layout(camera,w,h);
     if(drag){
       scene.userData.walking=true;
       scene.userData.walkFocus=stock?entry:entry[7]??4.5;
       scene.userData.walkLight=stock||entry[7]!==undefined?1:0;
     }
     pose(stock?entry:entry[7]??entry[8]??4.5,1,t,false,offset,0,detail);
     if(['solar','direct','ambient'].includes(study)){
       scene.traverse(n=>{
         if(n.isLight){
           const fill=n.isHemisphereLight||n.isAmbientLight;
           if(study==='solar'?!n.map:study==='direct'?fill:!fill)n.intensity=0;
         }
         if(n.isMesh&&n.material.emissive)n.material.emissiveIntensity=0;
       });
     }
     if(!stock){
       camera.position.fromArray(entry);
       const aim=new Vector3().fromArray(entry,3);
       if(entry[7]!=null){
         const station=scene.getObjectByName('station-'+(entry[7]+1));
         station.localToWorld(camera.position);station.localToWorld(aim);
       }
       camera.lookAt(aim);camera.updateMatrixWorld(true);camera.userData.focusDistance=camera.position.distanceTo(aim);
     }
     if(reference&&stock){
       const fixed=reference.frames[name];
       camera.position.fromArray(fixed.cam);camera.quaternion.fromArray(fixed.angle);
       camera.projectionMatrix.fromArray(fixed.projection);
       camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
       camera.updateMatrixWorld(true);
     }
     if(drag)for(let k=0;k<65;k++)drag.tick(1/60,true);
     if(name!==current){scene.userData.shadowChange=true;current=name}
     const projection=camera.projectionMatrix.clone();
     for(let i=0;i<exposures;i++)output.draw(scene,camera,detail);
     if(!camera.projectionMatrix.equals(projection))throw Error('Lens changed after draw');
     if(gl.getError())throw Error('WebGL error: '+name);
   };
   window.capture=args=>{
     window.setView(args);
     return {image:output.canvas.toDataURL(lossless?'image/png':'image/jpeg',.977).split(',')[1],cam:camera.position.toArray(),angle:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray()};
   };
   window.probeFrame=(args,save)=>{
     window.setView(args);
     return {gl,image:save?output.canvas.toDataURL('image/jpeg',.98).split(',')[1]:''};
   };
   window.cleanup=()=>{drag?.dispose();transport?.dispose();output.dispose(scene)};
   return {meshes,faces,materials:materials.size,geometry:geometry.size,counts:[...counts].sort((a,b)=>b[1]-a[1]),lights,lighting:lighting?.byteLength??0,hdr:!output.canvas.classList.contains('direct-light')};
 },{w,h,reference,lossless,preRoll:process.env.PREROLL?Number(process.env.SCENE_TIME??2.92):0,layout:process.env.LAYOUT,study,lamp:process.env.WALK_LAMP==='1'});
 verifyStudy();
 if(process.argv.includes('--tour')){
   await tour(page);
 }else if(process.argv.includes('--motion')){
   await motion(page);
 }else{
 const manifest={reference:process.env.REFERENCE,prerollHz:process.env.PREROLL?60:0,resolution:[w,h],study,lamp:process.env.WALK_LAMP==='1',exposures:Number(process.env.EXPOSURES??17),time:Number(process.env.SCENE_TIME??2.92),seed:0,chrome:browser.version(),info,frames:{}};
 for(const [name,entry] of Object.entries(process.argv.includes('--sky')?skyAngles:angles)){
   if(process.env.SHOTS&&!process.env.SHOTS.split(',').includes(name))continue;
   const {image,...transform}=await page.evaluate(args=>window.capture(args),[name,entry,manifest.time,Number(process.env.EXPOSURES??17)]);
   const raw=Buffer.from(image,'base64');
   await writeFile(out+'/'+name+(lossless?'.png':'.jpg'),raw);
   manifest.frames[name]={entry,...transform,sha256:createHash('sha256').update(raw).digest('hex')};
   console.log(name,raw.length);
 }
 await writeFile(out+'/capture.json',JSON.stringify(manifest,null,2));
 }
 await page.evaluate(()=>window.cleanup());
 assert.deepEqual(errors,[]);
}

// Actual DOM, Canvas, typography and first-person framing of the built site.
async function site(){
  await mkdir(out,{recursive:true});
  const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
  if(process.env.NO_WORKERS)await page.addInitScript(()=>{const Original=Worker; window.Worker=class extends Original{constructor(path,opts){if(/indices-worker|paving-worker/.test(String(path)))throw Error('Test worker unavailable');super(path,opts)}};});
  const epoch=Date.parse('2026-12-15T00:00:00Z');
  await page.clock.install({time:new Date(epoch)});
  await page.clock.pauseAt(new Date(epoch+60000));
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const origin=process.env.PREVIEW_URL??'http://127.0.0.1:4173/';
  await page.goto(origin+'?intro=0&shift=0'+(process.env.LANGUAGE?'&lang='+process.env.LANGUAGE:'')+'#about');
  await page.clock.runFor(64);
  await page.waitForSelector('html[data-layout=live] #screen canvas',{state:'attached'});
  let ready=false;
  for(let attempt=0;attempt<500;attempt++){
   if(await page.evaluate(()=>document.documentElement.dataset.profile==='full')){ready=true;break}
   await page.clock.runFor(16);await page.waitForTimeout(32);
  }
  if(!ready)throw Error('live stage not ready');
  await page.clock.runFor(96);
  await page.evaluate(()=>document.fonts.ready);
  const records={};
  for(const name of process.env.SHOTS?.split(',')??['about','security','work','contact']){
   await page.evaluate(id=>{location.hash=id},name);
   for(let i=0;i<12;i++)await page.clock.fastForward(50);
   const p=await page.locator('#screen').getAttribute('data-progress');
   records[name]=Number(p);console.log(name,p);
   await page.screenshot({path:out+'/site-'+name+'.jpg',quality:97});
  }
  assert.deepEqual(errors,[]);
  await writeFile(out+'/site.json',JSON.stringify({viewport:[w,h],channel,progress:records},null,2));
}

// Identical positions, times and sample rectangles across revisions.
// Read only a 450 x 326 region. No timing result is derived from readPixels.
async function motion(page){
  assert.equal(w,1920);
  await page.evaluate(()=>{
    const width=450,height=326;
    const buffers=[0,1].map(()=>new Uint8Array(width*height*4));
    window.sample=([mode,i,save,drive])=>{
      const u=mode==='locked'?0:Math.min(i,32),t=2.92+u/50;
      const view=mode==='teeth'?drive:mode==='orbit'?.37+.008*u:0;
      const info=window.probeFrame([mode,view,t,1],save);
      const gl=info.gl,buf=buffers[i%2],previous=buffers[1-i%2];
      const x=Math.ceil(gl.drawingBufferWidth*(mode==='teeth'?.64:.568));
      gl.readPixels(x,Math.ceil(gl.drawingBufferHeight*.4),width,height,gl.RGBA,gl.UNSIGNED_BYTE,buf);
      if(gl.getError())throw Error('Motion readback failed');
      let total=0,high=0,changed=0,maximum=0;
      for(let k=0;k<buf.length;k+=4){
        const e=Math.abs(.25*(buf[k]-previous[k])+.5*(buf[k+1]-previous[k+1])+.25*(buf[k+2]-previous[k+2]));
        total+=e;maximum=Math.max(e,maximum);if(e>16)changed++;if(e>64)high++;
      }
      return {mode,i,mae:total/(width*height),pixels16:changed,pixels64:high,max:maximum,image:info.image};
    };
  });
  const data=[];
  for(const mode of ['locked','orbit','teeth']){
    for(let i=0;i<=48;i++){
      const save=[0,16,24,31,32,33,39,48].includes(i);
      const {image,...stats}=await page.evaluate(args=>window.sample(args),[mode,i,save,angles.drive]);
      if(i)data.push(stats);
      if(save)await writeFile(out+'/'+mode+i+'.jpg',Buffer.from(image,'base64'));
    }
    const segment=data.filter(r=>r.mode===mode&&r.i>=16&&r.i<=32);
    console.log(mode,...['mae','pixels16','pixels64','max'].map(f=>(segment.reduce((a,r)=>a+r[f],0)/segment.length).toFixed(3)));
    await writeFile(out+'/motion.json',JSON.stringify(data,null,2));
  }
}

// Direct WebGL exposures with the machinery running. The video clock is
// deterministic, independent of benchmark cadence and encoder throughput.
async function tour(page){
  const rate=30;
  const shots=[
    ['about',108],['engine',94,[.74,-.16,-.38,.34,.16,.04,-2]],
    ['drive',89,[-.31,.12,.05,-.048,.046,.01,1]],
    ['twin',104,[.10,.36,-.035,.026,.25,.018,.7]],
    ['manifold',78,[-.046,.006,.005,-.031,-.038,0,1.3]],
    ['pool',92,[.12,.103,.092,.1,.002,.02,-2]],
    ['work',155],
  ];
  const encoder=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(rate),
    '-vcodec','mjpeg','-i','pipe:0','-an','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-vcodec','libx264','-threads','4',
    '-crf','16','-preset','medium','-movflags','+faststart',out+'/tour.mp4'],{stdio:['pipe','ignore','inherit']});
  const exit=once(encoder,'close');
  let frame=0;
  try{
    for(const [name,count,shift] of shots){
      console.log(name,frame);
      for(let i=0;i<count;i++,frame++){
        const phase=i/(count-1)-.5;
        const entry=name==='twin'?[2.91,2.36,-1.44,2.02,2.84,-2.48,52]:angles[name];
        const moving=shift?entry.map((v,k)=>v+phase*(shift[k]??0)):entry;
        const inspection=name==='work'?Math.min(1,Math.max(0,(i-38)/64)):0;
        const {image}=await page.evaluate(args=>window.capture(args),[name,moving,2.92+frame/rate,i?1:9,phase*1.28,inspection]);
        if(!encoder.stdin.write(Buffer.from(image,'base64')))await once(encoder.stdin,'drain');
      }
    }
  }finally{
    encoder.stdin.end();
    const [code]=await exit;
    assert.equal(code,0);
  }
}
