// Pick each book by its actual cover with the pointer. The book above
// and the dividers are free bodies when their own support disappears.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir=process.argv[2]??'/tmp/press-books';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
const errors=[],frames=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
 await page.routeWebSocket('**/*',()=>{});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 await page.evaluate(async()=>{
   const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,makeDrag,loadTransport,pieces}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   await (await import('/src/render/auxiliary.ts')).auxiliaryReady;
   const camera=new PerspectiveCamera(42,1.6,.035,45),output=makeRenderer(false),canvas=output.canvas;
   const {scene,pose,transport}=makeWorkshop(camera,false,{stills:true,clock:machineClock(0),lighting:await loadTransport()});
   output.resize(1440,900);document.body.replaceChildren(canvas);
   canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:30';
   const root=scene.getObjectByName('station-8');
   const drag=makeDrag(scene,camera,canvas);
   pose(7,1,2.92);scene.updateMatrixWorld(true);
   const stock=new Map(),links=new Set();
   root.traverse(node=>{
     if(!node.isMesh)return;
     stock.set(node,node.geometry);
     for(const part of pieces(node))if(part.tool&&part.mount)links.add(part.mount);
   });
   if(links.size!==3)throw Error('Need two books and dividers');
   const local=(...args)=>root.localToWorld(new Vector3(...args));
   const aim=(y=1.063)=>{
     camera.position.copy(local(-1.095,1.194,1.018));
     const focus=local(-.972,y,.414);
     camera.lookAt(focus);camera.userData.focusDistance=camera.position.distanceTo(focus);
     camera.updateMatrixWorld(true);
   };
   aim();output.prepare(scene,camera);
   window.inspectBooks=([label,ticks,upper])=>{
     if(upper!==undefined)aim(upper?1.127:1.063);
     for(let i=0;i<ticks;i++)drag.tick(1/60,true);
     scene.updateMatrixWorld(true);
     const loose=scene.children.filter(n=>n.name.startsWith('Loose · ')).map(node=>({
       name:node.name,at:root.worldToLocal(node.position.clone()).toArray(),
     }));
     const masks=[...stock].filter(([node,geometry])=>geometry!==node.geometry).length;
     const gone=[...links].filter(p=>p.detached).map(p=>p.name).sort();
     const stats={label,ticks,loose,gone,masks,drag:canvas.dataset.drag,line:canvas.dataset.line,jams:+canvas.dataset.jams};
     if(label.endsWith('view'))aim(false);
     scene.userData.shadowChange=true;
     for(let i=0;i<10;i++)output.draw(scene,camera);
     return {stats,image:canvas.toDataURL('image/jpeg',.97).split(',')[1]};
   };
   window.done=()=>{drag.dispose();transport.dispose();output.dispose(scene)};
 });
 const snap=async(label,ticks=1,upper)=>{
   const {stats,image}=await page.evaluate(arg=>window.inspectBooks(arg),[label,ticks,upper]);
   await writeFile(dir+'/'+label+'.jpg',Buffer.from(image,'base64'));
   frames.push(stats);console.log(label,stats.drag,stats.gone,stats.loose.map(p=>[p.name,p.at[1].toFixed(4)]),stats.masks);
   assert.equal(stats.line,'running');assert.equal(stats.jams,0);
   return stats;
 };
 const original=state=>{assert.deepEqual(state.gone,[]);assert.deepEqual(state.loose,[]);assert.equal(state.masks,0)};
 for(const [which,expected,cancel] of [['upper',2,true],['lower',3,false]]){
   original(await snap(which+'-rest',3,which==='upper'));
   await page.mouse.move(720,450);await page.mouse.down();
   const held=await snap(which+'-picked');
   assert.equal(held.drag,'move');
   assert.equal(held.loose[0].name,'Loose · Printer · '+which+' book');
   await page.mouse.move(351,247,{steps:8});
   const above=await snap(which+'-lift',1);
   assert.equal(above.gone.length,expected);assert.equal(above.loose.length,expected);
   assert(above.masks>0);
   await page.waitForTimeout(280);
   const fallen=await snap(which+'-fall',36);
   for(const p of above.loose.slice(1)){
     const result=fallen.loose.find(q=>q.name===p.name);
     assert(result&&result.at[1]<p.at[1]-.018,'Dependent part did not fall '+p.name);
   }
   if(cancel){await page.keyboard.press('Escape');await page.mouse.up()}
   else{
     await page.mouse.up();await snap(which+'-settled',72);
     await page.keyboard.press('r');
   }
   original(await snap(which+'-restored',66));
 }
 await page.evaluate(()=>window.done());
 assert.deepEqual(errors,[]);
}finally{
 await writeFile(dir+'/stack.json',JSON.stringify({frames,errors},null,2));
 await browser.close();
}
