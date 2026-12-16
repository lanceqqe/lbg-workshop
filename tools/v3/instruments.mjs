// The same high resolution meshes, mounts, manual drives and ink map as the room.
import {dev,launch,output,errorsOn,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
try{
 const page=await browser.newPage({viewport:{width:1080,height:720}});
 const errors=errorsOn(page);
 await page.routeWebSocket('**/*',()=>{});
 await page.goto(dev+'?graphics=off');
 const report=await page.evaluate(async()=>{
   const {PerspectiveCamera,Vector3,Group,Quaternion,Line3,Matrix4}=await import('/node_modules/.vite/deps/three.js');
   const {MeshBVH}=await import('/node_modules/three-mesh-bvh/build/index.module.js');
   const {surface}=await import('/tools/mesh-contact.js');
   const {makeWorkshop,gripOf,governorMotion,GovernorMotion,InkRoll,chartWidth,driveLine,makeDrag}=await import('/tools/model-qa.ts');
   const camera=new PerspectiveCamera(48,1.5,.035,45);
   const {scene,pose}=makeWorkshop(camera,false,{stills:true});
   const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:5';
   document.body.replaceChildren(canvas);
   const drag=makeDrag(scene,camera,canvas);
   const station=scene.getObjectByName('station-9'),s=n=>station.getObjectByName(n);
   const rotor=s('Governor · rotating weights'),collar=s('Governor · sliding collar'),follower=s('Governor · recorder follower');
   const drum=s('Recorder · paper'),nib=s('Recorder · nib'),m=governorMotion(station),hub=gripOf(rotor).hub;
   const paper=drum.children.find(n=>n.material?.map?.name==='Recorder · measured ink');
   const texture=paper.material.map,bytes=texture.image.data.byteLength;
   const chart=texture.image.data;
   const paperTree=new MeshBVH(paper.geometry,{indirect:true}),line=driveLine(scene);
   const point=new Vector3(),tip=new Vector3();
   let min=Infinity;
   for(const node of nib.children){
     if(!node.geometry)continue;
     const attr=node.geometry.attributes.position;
     for(let k=0;k<attr.count;k++){
       point.fromBufferAttribute(attr,k).applyMatrix4(node.matrix);
       const d=point.distanceTo(new Vector3(0,0,.116));
       if(d<min){min=d;tip.copy(point)}
     }
   }
   const errors=[],samples=[],contacts=[],phases=[];
   function check(ok,why){if(!ok&&errors.length<30)errors.push(why)}
   let now=0,input=0,maxRatio=0,maxDistance=0,maxInk=0,maxRod=0,maxWrist=0,triangles=0,draws=0;
   const pointIn=(obj,x,y,z=0)=>obj.localToWorld(new Vector3(x,y,z));
   const parts=[rotor,follower,drum,nib];
   const meshes=[];
   for(const root of parts)root.traverseVisible(n=>{
     if(!n.isMesh)return;
     draws++;triangles+=(n.geometry.index?.count??n.geometry.attributes.position.count)/3;
     meshes.push(surface(n,root));
   });
   const nameOf=n=>{for(;n;n=n.parent)if(n.name)return n.name};
   function evaluatePose(label,retain=false){
     station.updateWorldMatrix(true,true);
     const lengths=[],radii=[];
     maxRatio=Math.max(maxRatio,Math.abs(rotor.rotation.y-5*drum.rotation.y));
     for(const side of [-1,1]){
       const bob=s('Governor · bob '+side);
       radii.push(Math.hypot(bob.position.x,bob.position.z));
       for(const upper of [true,false]){
         const arm=s('Governor · '+(upper?'upper ':'lower ')+side);
         const pin=pointIn(upper?rotor:collar,.060*side,upper?.006:0);
         const eye=pointIn(bob,-side*.095,upper?.05:-.05);
         const length=pin.distanceTo(eye);lengths.push(length);
         maxRod=Math.max(maxRod,Math.abs(length-.139));
         const joint=pointIn(arm,0,(upper?1:-1)*.139/2);
         maxWrist=Math.max(maxWrist,joint.distanceTo(pin),pointIn(arm,0,(upper?-1:1)*.139/2).distanceTo(eye));
       }
     }
     const tipPaper=paper.worldToLocal(nib.localToWorld(tip.clone()));
     const distance=paperTree.closestPointToPoint(tipPaper).distance;
     maxDistance=Math.max(maxDistance,distance);
     const u=Math.atan2(tipPaper.x,tipPaper.z)/(2*Math.PI),v=tipPaper.y/.266+.5;
     const index=(Math.floor(u*chartWidth)+chartWidth)%chartWidth;
     let inkError=1;
     // At a seam both adjacent triangles legitimately report the endpoint.
     for(const k of [index,(index+chartWidth-1)%chartWidth,(index+1)%chartWidth]){
       inkError=Math.min(inkError,Math.max(0,chart[2*k]-v,v-chart[2*k+1])*.266);
     }
     maxInk=Math.max(maxInk,inkError);
     check(paper.material.map===texture&&chart===texture.image.data,'Texture reallocated');
     const record={label,now,speed:m.speed,shaft:rotor.rotation.y,paper:drum.rotation.y,radii,lengths,collar:collar.position.y,
       nib:nib.position.y,distance,inkError,index,loose:canvas.dataset.loose,line:line.state()};
     if(retain)samples.push(record);
     return record;
   }
   function inspect(label){
     for(const o of meshes)o.update();
     const relative=new Matrix4(),l=new Line3(),v=new Vector3();
     const hits=[];
     let casts=0,mating=0;
     for(let i=0;i<meshes.length;i++)for(let j=i+1;j<meshes.length;j++){
       const a=meshes[i],b=meshes[j];
       if(!a.bounds.intersectsBox(b.bounds))continue;
       const na=nameOf(a.mesh),nb=nameOf(b.mesh);
       if(na===nb)continue;
       relative.copy(a.inverse).multiply(b.mesh.matrixWorld);casts++;
       const hit=a.tree().bvhcast(b.tree(),relative,{intersectsTriangles:(x,y)=>{
         if(!x.intersectsTriangle(y,l,true))return false;
         l.getCenter(v).applyMatrix4(a.mesh.matrixWorld);
         // Only a through-pin, thrust face, nib or the guide's coupling
         // can make contact. Test actual triangles outside their seats.
         const local=rotor.worldToLocal(v.clone());
         const arm=[na,nb].find(n=>/upper |lower /.test(n));
         if(arm){
           const at=s(arm).worldToLocal(v.clone());
           if(Math.hypot(at.x,Math.abs(at.y)-.0695)<.015){mating++;return false}
         }
         if([na,nb].includes('Recorder · nib')&&[na,nb].includes('Recorder · paper')&&
           v.distanceTo(nib.localToWorld(tip.clone()))<.001){mating++;return false}
         if([na,nb].includes('Governor · recorder follower')&&[na,nb].includes('Recorder · nib')&&
           v.distanceTo(pointIn(nib,.136,0,.127))<.034){mating++;return false}
         if(Math.abs(local.y-collar.position.y)<.032&&Math.hypot(local.x,local.z)<.065&&
           [na,nb].includes('Governor · sliding collar')&&[na,nb].includes('Governor · recorder follower')){mating++;return false;}
         return true;
       }});
       if(hit&&hits.length<16)hits.push({na,nb,world:v.toArray()});
     }
     contacts.push({label,casts,mating,hits});
   }
   function step(dt=1/60){
     pose(8,1,now+=dt);drag.tick(dt,true);
   }
   pose(8,1,0);drag.tick(0,true);
   evaluatePose('rest',true);inspect('rest');
   hub.grab();
   const advance=(rate,n,label)=>{
     for(let i=1;i<=n;i++){
       hub.turn(input+=rate/60);step();
       const record=evaluatePose(label,i%6===0);
       if(i===n)phases.push(record);
     }
   };
   advance(.85,120,'slow');advance(2.2,120,'cruise');advance(7.9,420,'fast');inspect('fast');
   for(let i=60;i>0;i--)advance(7.9*(i-1)/60,1,'braking');
   const frozen=drum.rotation.y,copy=chart.slice();
   advance(0,120,'held');check(drum.rotation.y===frozen,'Paper crept');
   const changedHold=chart.reduce((n,v,i)=>n+Number(v!==copy[i]),0);
   check(changedHold<=2,'Stationary ink crossed a column');
   const end=evaluatePose('stopped',true);inspect('held');
   hub.release();step();evaluatePose('release',true);
   for(let i=0;i<90;i++)step();
   const released=evaluatePose('automatic',true);
   const press=scene.getObjectByName('station-8');line.brake(press);
   for(let i=0;i<72;i++)step();
   const independent=evaluatePose('line stopped',true);
   check(independent.shaft>released.shaft+2&&independent.line==='stopped','Stopped by common line');
   line.start(0);for(let i=0;i<90;i++)step();
   const beforePause=m.radius;step(7.5);
   check(m.speed===0&&m.radius===beforePause,'Clock gap created a speed spike');
   step();evaluatePose('resumed',true);
   const rolls=[];
   for(const rates of [[.95,4.85],[4.85,.95]]){
     const model=new GovernorMotion(),roll=new InkRoll();
     let t=0,a=0;model.sample(0,0);roll.record(model);
     for(const rate of rates)for(let i=0;i<240;i++){model.sample(a+=rate/60,t+=1/60);roll.record(model)}
     rolls.push({angle:a/5,data:Array.from(roll.ink)});roll.texture.dispose();
   }
   const different=rolls[0].data.reduce((n,v,i)=>n+Number(Math.abs(v-rolls[1].data[i])>.02),0);
   const history={sameAngleError:Math.abs(rolls[0].angle-rolls[1].angle),different,rolls};
   check(history.sameAngleError<1e-9&&different>500,'Profiles not distinguished');
   check(phases[0].radii[0]<phases[1].radii[0]&&phases[1].radii[0]<phases[2].radii[0],'Radius monotonicity');
   check(end.paper>4*Math.PI&&end.radii[0]<.19,'Two full turns and hold');
   check(maxRatio<1e-9&&maxRod<1e-8&&maxWrist<1e-8,'Rigid linkage or ratio');
   check(min<1e-6&&maxDistance<.00008&&maxInk<.00001,'Nib contact');
   // Hammer many seam crossings at varying dt, including a long stopped
   // interval. The measured ink must remain in the one allocated RG strip.
   const long=new GovernorMotion(),strip=new InkRoll(),map=strip.texture,store=strip.ink;
   let angle=0,elapsed=0,overruns=0;long.sample(0,0);strip.record(long);
   for(let i=0;i<90000;i++){
     const dt=1/[30,60,90,120][i%4];
     angle+=dt*(i%601<50?0:4.7+2.5*Math.sin(i*.0043));
     long.sample(angle,elapsed+=dt);strip.record(long);
     const id=(Math.floor(-angle*chartWidth/(Math.PI*10))&(chartWidth-1))*2;
     const y=.5+(long.nib-.25)/.266;
     if(y<store[id]-.000001||y>store[id+1]+.000001||strip.texture!==map||
        strip.ink!==store||map.image.data!==store)overruns++;
   }
   const endurance={seconds:elapsed,turns:angle/(Math.PI*10),steps:90000,overruns,bytes:store.byteLength,
     nonFinite:store.reduce((n,x)=>n+Number(!Number.isFinite(x)),0)};
   map.dispose();
   check(!overruns&&!endurance.nonFinite&&endurance.turns>150&&endurance.bytes===8192,'Ink storage or seam');
   // Place a real pointer over the nearest counterweight, outside the axle.
   function focus(){
     station.updateWorldMatrix(true,true);
     const bob=s('Governor · bob 1'),centre=bob.getWorldPosition(new Vector3());
     camera.position.copy(centre).add(new Vector3(0,.12,.62).applyQuaternion(rotor.getWorldQuaternion(new Quaternion())));
     camera.lookAt(centre);camera.updateMatrixWorld(true);
   }
   focus();
   window.manual=n=>{
     for(let i=0;i<n;i++){step();focus()}
     return {...evaluatePose('handling'),part:canvas.dataset.drag,jams:canvas.dataset.jams};
   };
   return {errors,samples,contacts,endurance,phases:phases.filter(r=>r.label!=='braking'),history,changedHold,
     independent,released,maxRatio,maxRod,maxWrist,maxDistance,maxInk,tipOffset:min,triangles,draws,bytes};
 });
 const tick=n=>page.evaluate(n=>manual(n),n);
 await page.mouse.move(540,360);await page.keyboard.down('Shift');await page.mouse.down();
 const down=await tick(1);
 await page.mouse.move(674,270,{steps:8});await page.waitForTimeout(210);
 await page.mouse.up();await page.keyboard.up('Shift');const removed=await tick(95);
 await page.keyboard.press('r');const repaired=await tick(100);
 report.handling={down,removed,repaired};
 await json(out+'/governor.json',report);
 console.log('errors',report.errors,'contact',report.maxDistance,report.maxInk,'length',report.maxRod,'wrists',report.maxWrist);
 console.log('triangles',report.triangles,'calls',report.draws,'history',report.history.different);
 console.log('intersections',JSON.stringify(report.contacts).slice(0,2000));
 console.log('taking',down.part,'loose',removed.loose,removed.speed,'R',repaired.loose,repaired.speed);
 assert.deepEqual(errors,[]);assert.deepEqual(report.errors,[]);
 assert.equal(down.part,'move');assert.equal(removed.loose,'1');assert.equal(removed.speed,0);
 assert.equal(repaired.loose,'0');assert(repaired.speed>2&&repaired.jams==='0');
 assert(report.contacts.every(c=>c.casts>0&&!c.hits.length),'Unseated triangle intersections');
}finally{await browser.close()}
