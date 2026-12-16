// Measure visible slate, the actual puddle mask and reflection coverage AFTER
// opaque depth testing and before blending the transparent goggles or steam.
// This page reads HDR pixels synchronously. Never use its cadence for FPS.
import {dev,launch,output,errorsOn,live,station,traceSession,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output();
const browser=await launch();
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 await traceSession(page,{fixed:true});
 const errors=errorsOn(page);
 async function edit(path,...pairs){
   await page.route('**/src/'+path+'.ts*',async r=>{
     const response=await r.fetch();
     let body=await response.text();
     for(let i=0;i<pairs.length;i+=2){
       assert(body.includes(pairs[i]),path+' missing '+pairs[i]);
       body=body.replace(pairs[i],pairs[i+1]);
     }
     await r.fulfill({response,body});
   });
 }
 await edit('workshop/terrace','float coverage=0.;','float coverage=0.,centreTag=0.;',
   'vec3 reflected=waterColour((uv+tile)*.5,blur);',
   'vec3 reflected=waterColour((uv+tile)*.5,blur); centreTag=texelFetch(waterMap,ivec2((uv+tile)*.5*vec2(textureSize(waterMap,0))),0).r;',
   'gl_FragColor.a=1.-(.062*damp+.79*puddle)*(1.-coverage);',
   'gl_FragColor=vec4(-1.-dot(step(waterHeight.yzw-vec3(.28),vec3(floorPoint.y)),vec3(1.)),puddle,coverage,centreTag);');
 await edit('workshop/drag','function hitAt(x, y) {','window.intersect=hitAt; function hitAt(x, y) {');
 await edit('render/water','renderer.render(room, mirror);',
   'window.markMirror?.(mirror); try{renderer.render(room, mirror);}finally{window.unmarkMirror?.()} window.pass?.(renderer,c,mirror,crops);');
 await live(page,dev);
 const rows=await page.evaluate(async()=>{
   const {scene,output,camera,pose,drag}=lab;
   lab.locked=true;
   const {Frustum,Matrix4,MeshBasicMaterial,DataUtils}=await import('/node_modules/.vite/deps/three.js');
   const {driveLine}=await import('/tools/model-qa.ts');
   const frustum=new Frustum(),matrix=new Matrix4();
   const pixels=new Uint16Array(1920*1080*4),half=DataUtils.fromHalfFloat;
   let row,read=false,time=2.92;
   const history=[0,1,2,3].map(()=>new Map());
   // Depth-resolved object IDs in the mirror's half-float red channel.
   // Preserve geometry, clipping, side and batching. Only the central
   // texel is counted, not the additional taps on the rough fringe.
   const changedIDs=history.map(()=>new Set()),allIDs=new Map(),materials=new Map(),swaps=[];
   const lastPass=history.map(()=>null);
   let frame=0;
   window.markMirror=mirror=>{
     scene.traverseVisible(n=>{
       if(!n.isMesh||!n.layers.test(mirror.layers)||Array.isArray(n.material))return;
       const old=n.material;
       if(!old.visible||old.transparent)return;
       if(!allIDs.has(n.id))allIDs.set(n.id,16+allIDs.size);
       const label=allIDs.get(n.id);
       if(label>2048)throw Error('Half float tag limit');
       if(!materials.has(label)){
         const m=new MeshBasicMaterial({side:old.side,toneMapped:false,fog:false,
           depthWrite:old.depthWrite,depthTest:old.depthTest,depthFunc:old.depthFunc});
         m.color.setRGB(label,0,0);materials.set(label,m);
       }
       swaps.push([n,old]);n.material=materials.get(label);
     });
   };
   window.unmarkMirror=()=>{for(const [n,m] of swaps)n.material=m;swaps.length=0};
   window.pass=(renderer,c,mirror,crops)=>{
     if(!row)return;
     const fr=frustum.setFromProjectionMatrix(matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse));
     let total=0,changed=0;
     const seen=new Map(),old=history[c.i];
     const changes=changedIDs[c.i];changes.clear();
     scene.traverseVisible(n=>{
       if(!n.isMesh||!n.layers.test(mirror.layers)||(n.frustumCulled&&!n.intersectsFrustum(fr)))return;
       // Keep batches distinct. Their own per-member clipping is performed by Three.
       const g=n.geometry;
       const hash=[g.id,g.index?.version,g.attributes.position.version,g.drawRange.start,g.drawRange.count,
         n._matricesTexture?.version,n.userData.shadowStamp,n.material.version,n.material.color?.getHex(),n.material.emissive?.getHex(),
         n.material.emissiveIntensity,...n.matrixWorld.elements].join('/');
       const id=allIDs.get(n.id);
       if(!id) return;
       total++;seen.set(id,hash);
       if(old.get(id)!==hash){changed++;changes.add(id)}
     });
     const left=[...old.keys()].filter(id=>!seen.has(id)).length;
     row.passes.push({tier:c.i,rays:c.hits,groups:total,changed:old.size?changed:null,left,
       calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
       crops:crops.map(({hits,minX,minY,maxX,maxY})=>[hits,minX,minY,maxX,maxY])});
     history[c.i]=seen;
     lastPass[c.i]={frame,groups:total,changed:old.size?changed:null};
   };
   // The first transparent draw is the end of the opaque pass. The old
   // experiment read after the glass, which could tint the identifying tag.
   let captured=false;
   scene.traverse(n=>{
     if(!n.material?.transparent)return;
     const original=n.onBeforeRender;
     n.onBeforeRender=function(renderer,room,view,...args){
       if(read&&view===camera&&!captured){
         captured=true;window.slate(renderer,renderer.getRenderTarget());
       }
       original.call(this,renderer,room,view,...args);
     };
   });
   window.slate=(renderer,hdr)=>{
     if(!read)return;
     const w=hdr.width,h=hdr.height;
     renderer.readRenderTargetPixels(hdr,0,0,w,h,pixels);
     const levels=Array.from({length:4},()=>({slate:0,wet:0,sampled:0,sum:0,bounds:[w,h,0,0],
       taggedPixels:0,changedPixels:0,contributors:new Set(),moving:new Set()}));
     for(let j=0;j<w*h;j++){
       const i=j*4;
       if(pixels[i]<0xbc00)continue;
       const k=-half(pixels[i])-1;
       if(k<0||k>3||k%1)continue;
       const s=levels[k];s.slate++;
       if(half(pixels[i+1])>.007)s.wet++;
       const coverage=half(pixels[i+2]);
       if(coverage<=.001)continue;
       s.sum+=coverage;s.sampled++;
       const id=half(pixels[i+3]);
       if(history[k].has(id)){
         s.taggedPixels++;s.contributors.add(id);
         if(changedIDs[k].has(id)){s.changedPixels++;s.moving.add(id)}
       }
       const x=j%w,y=h-1-Math.floor(j/w),b=s.bounds;
       b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);
     }
     for(const [k,s] of levels.entries()){
       s.sum=Math.round(s.sum);if(!s.sampled)s.bounds=null;
       s.contributors=s.contributors.size;s.moving=s.moving.size;
       const p=lastPass[k];
       if(s.sampled&&p)Object.assign(s,{age:frame-p.frame,groups:p.groups,changed:p.changed});
     }
     row.levels=levels;
   };
   const result=[];
   const line=driveLine(scene);
   function sample(name,p,speed=0){
     row={name,p,passes:[]};
     for(let i=0;i<12;i++){
       const t=p+speed*(i-11);
       pose(t,1,time+=1/60,false);
       drag.tick(1/60,true);captured=false;read=i===11;frame++;output.draw(scene,camera);read=false;
     }
     result.push(row);
   }
   for(const [name,p,step] of [['about',0],['slow',.46,.003],['fast',.68,.039],['back',.46,-.023],
     ['stack',3],['work',5],['security',6],['team',7],['metrics',8],['contact',9]])sample(name,p,step);
   const press=scene.getObjectByName('station-8');
   line.brake(press);
   for(let i=0;i<75;i++){pose(7,1,time+=1/60);drag.tick(1/60,true)}
   sample('stop',7);line.start(0);sample('repair',7);
   for(const [i,y] of [0,.61,1.24,1.92].entries()){
     const r=[3.59,5.73,7.92,10.69][i];
     row={name:'terrace-'+i,passes:[]};
     for(let j=0;j<12;j++){
       pose(4.5,1,time+=1/60);
       camera.position.set(.7,y+1.62,r-4+.42);
       camera.lookAt(-.47,y,r-4-.4);camera.updateMatrixWorld();
       captured=false;read=j===11;frame++;output.draw(scene,camera);read=false;
     }
     result.push(row);
   }
   window.sampleHere=(label,p)=>{
     sample(label,p);lab.timeOverride=time;
     return {...row,loose:lab.canvas.dataset.loose,jams:lab.canvas.dataset.jams};
   };
   lab.timeOverride=time;
   return result;
 });
 await json(out+'/water.json',rows);
 await station(page,'work');
 const hand=await page.evaluate(()=>{
   const {scene,camera,pose,time}=lab;
   pose(5,1,time);scene.updateMatrixWorld(true);
   const root=scene.getObjectByName('station-6'),node=root.getObjectByName('Prototype · sidereal movement').getObjectByName('Gear · 28');
   const p=node.getWorldPosition(camera.position.clone()).project(camera);
   for(let i=0;i<16;i++)for(const r of [12,26,40,54,69,85]){
     const x=Math.round(innerWidth*(1+p.x)/2+r*Math.cos(.39*i)),y=Math.round(innerHeight*(1-p.y)/2+r*Math.sin(.39*i));
     const hit=intersect(x,y);
     if(hit?.root===root&&hit.link?.node.name.startsWith('Gear · ')&&!document.elementFromPoint(x,y)?.closest('button,a,.scene-copy,.work-sign,.top-tools'))
       return {x,y,name:hit.link.node.name};
   }
 });
 assert(hand,'No visible movement to lift');
 const sample=label=>page.evaluate(label=>sampleHere(label,5),label);
 rows.push(await sample('before-throw'));
 await page.mouse.move(hand.x,hand.y);await page.keyboard.down('Shift');await page.mouse.down();
 assert.equal(await page.locator('#screen canvas').getAttribute('data-drag'),'move');
 await page.mouse.move(hand.x+160,hand.y-93,{steps:8});await page.mouse.up();await page.keyboard.up('Shift');
 const thrown=await sample('throw');rows.push({...thrown,hand});
 assert(+thrown.loose>=1);
 await page.keyboard.press('r');await page.evaluate(()=>{for(let i=0;i<70;i++)lab.drag.tick(1/60,true)});
 const restored=await sample('after-throw-repair');rows.push(restored);assert.equal(restored.loose,'0');
 assert(rows.every(r=>r.levels?.length===4));
 await json(out+'/water.json',rows);
 console.table(rows.map(r=>({view:r.name,wet:r.levels.map(x=>x.wet).join('/'),pixels:r.levels.map(x=>x.sampled).join('/'),
   tiles:r.passes.length,seen:r.levels.map(l=>l.contributors).join('/'),changed:r.levels.map(l=>l.moving).join('/')})));
 assert(rows.some(r=>r.levels.some(l=>l.sampled>100)));
 assert(rows.some(r=>r.levels.some(l=>l.taggedPixels>100&&l.moving>0)));
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
