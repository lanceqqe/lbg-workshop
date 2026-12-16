// Compare a real lifted tool, a control in the same position without
// its cast shadow and the original assembly after returning its index.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const folder=process.argv[2]??'/tmp/day-shift-supports';
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.routeWebSocket('**/*',()=>{});
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 const inventory=await page.evaluate(async()=>{
   const {PerspectiveCamera,Vector3,Box3,Quaternion}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,pieces,liftPart,loadTransport}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   await (await import('/src/render/auxiliary.ts')).auxiliaryReady;
   const camera=new PerspectiveCamera(43,1.6,.035,45);
   const {scene,pose,transport}=makeWorkshop(camera,false,{stills:true,lighting:await loadTransport(),clock:machineClock(0)});
   const output=makeRenderer(false);output.resize(innerWidth,innerHeight);pose(3,1,2.92);
   const inventory={},gl=output.canvas.getContext('webgl2');
   const image=()=>output.canvas.toDataURL('image/jpeg',.98).split(',')[1];
   const size=innerWidth*innerHeight,readout=()=>{const x=new Uint8Array(size*4);
     gl.readPixels(0,0,innerWidth,innerHeight,gl.RGBA,gl.UNSIGNED_BYTE,x);if(gl.getError())throw Error('GL error');return x;};
   const delta=(a,b)=>{
     let sum=0,dark=0,lighter=0,peak=0;
     for(let i=0;i<a.length;i+=4){
       const diff=.25*(a[i]-b[i])+.5*(a[i+1]-b[i+1])+.25*(a[i+2]-b[i+2]);
       if(diff< -12)dark++;
       if(diff>12)lighter++;
       sum+=Math.abs(diff);peak=Math.max(peak,Math.abs(diff));
     }
     return {mae:sum/size,dark,lighter,peak};
   };
   scene.updateMatrixWorld(true);
   scene.traverse(node=>{
     if(!node.isMesh||!node.geometry.attributes.normal)return;
     let source;
     for(let p=node;p&&p!==scene;p=p.parent)if(/^(Pattern stores|Line · (supply |distributor|cylinder |governor))/.test(p.name))source=p.name.split(' · ').at(-1).replace(/ [0-9]+$/,'');
     if(!source)return;
     const row=inventory[source]??={all:0,opaque:0,cast:0,receive:0,solar:0,desk:0};
     row.all++;if(node.material.transparent)return;
     row.opaque++;if(node.castShadow)row.cast++;
     if(node.receiveShadow)row.receive++;
     if(node.castShadow&&node.layers.isEnabled(1))row.solar++;
     if(node.castShadow&&node.layers.isEnabled(2))row.desk++;
   });
   output.prepare(scene,camera);
   const draw=()=>{scene.userData.shadowChange=true;for(let k=0;k<18;k++)output.draw(scene,camera)};
   let loose,before,above,objects,root,picked,patch;
   const masked=()=>{
     const index=patch.node.geometry.index;
     if(!index)return false;
     for(let k=0;k<patch.span.count;k++)if(index.getX(patch.span.start+k)!==0)return false;
     return true;
   };
   window.testSupport=([key,id,type,position])=>{
     pose(id,1,2.92);scene.updateMatrixWorld(true);
     root=scene.getObjectByName('station-'+(id+1));objects=[];
     root.traverseVisible(o=>{if(o.isMesh&&o.geometry.attributes.normal&&!o.userData.fluidParticle&&
       !(o.material.isMeshBasicMaterial&&o.material.transparent&&!o.material.depthWrite))objects.push(o)});
     const picks=objects.flatMap(mesh=>pieces(mesh).filter(p=>p.tool===type||p.mount?.name===type).map(part=>({mesh,part})));
     if(!picks.length)throw Error('Unreachable tool '+type);
     picked=picks[0];patch=undefined;
     root.traverse(node=>{
       if(!node.isMesh)return;
       const span=pieces(node).find(p=>p.contactFor===picked.part.unit);
       if(span)patch={node,span,shape:node.geometry};
     });
     if(!patch||masked())throw Error('Contact missing at rest '+key);
     loose=liftPart(scene,root,objects,picked.mesh,picked.part);
     const anchor=loose.object.position.clone(),local=root.worldToLocal(anchor.clone());
     const box=new Box3().setFromObject(loose.object,true),floor=box.min.y-root.position.y;
     loose.restore();loose=null;
     camera.position.copy(root.localToWorld(local.clone().add(new Vector3(...position))));
     camera.lookAt(anchor.clone().add(new Vector3(0,.051,0)));camera.updateMatrixWorld(true);
     camera.userData.focusDistance=camera.position.distanceTo(anchor);
     draw();before=readout();
     return {name:key,pose:local.toArray(),floor,image:image()};
   };
   window.stepSupport=stage=>{
     if(stage==='lift'){
       loose=liftPart(scene,root,objects,picked.mesh,picked.part);
       loose.object.position.y+=.109;
       loose.object.position.add(new Vector3(-.035,0,.012).applyQuaternion(root.getWorldQuaternion(new Quaternion())));
     }
     if(stage==='no-cast')loose.object.traverse(o=>{if(o.isMesh)o.castShadow=false});
     if(stage==='empty')loose.object.visible=false;
     if(stage==='return'){loose.restore();loose=null;}
     if(masked()!==(stage!=='return'))throw Error('Stale contact patch '+stage);
     if(!loose&&patch.node.geometry!==patch.shape)throw Error('Retained private index');
     draw();const pixels=readout();
     if(stage==='lift')above=pixels;

     return {stage,patchRemoved:masked(),nodes:loose?.object.children.length,cast:loose?.object.children.filter(n=>n.castShadow).length,
       delta:delta(stage==='no-cast'?above:before,pixels),image:image()};
   };
   window.finish=()=>{transport.dispose();output.dispose(scene)};
   return inventory;
 });
 const shots=[];
 for(const row of [['key',3,'wrench',[.12,.472,.355]],['driver',5,'driver',[.19,.434,.27]]]){
   const {image,...item}=await page.evaluate(row=>window.testSupport(row),row);
   console.log(item);shots.push(item);item.states=[];
   await writeFile(folder+'/'+row[0]+'-rest.jpg',Buffer.from(image,'base64'));
   for(const state of ['lift','no-cast','empty','return']){
     const {image,...result}=await page.evaluate(s=>window.stepSupport(s),state);
     console.log(row[0],state,result.delta);item.states.push(result);
     await writeFile(folder+'/'+row[0]+'-'+state+'.jpg',Buffer.from(image,'base64'));
   }
 }
 await page.evaluate(()=>window.finish());
 await writeFile(folder+'/shadows.json',JSON.stringify({inventory,shots,errors},null,2));
 assert.deepEqual(errors,[]);
 for(const entry of ['Pattern stores and steam manifold','supply','cylinder','distributor']){
   const info=inventory[entry];
   assert(info.opaque>0&&info.cast===info.opaque&&info.receive===info.opaque,entry);
 }
 for(const row of shots){
   assert(row.states[0].cast>0&&row.states[1].delta.dark>8);
   assert(row.states.at(-1).delta.mae<1.5);
 }
}finally{await browser.close()}
