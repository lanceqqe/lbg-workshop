// Full-room sweep on the final rigid batches. Uses the originals before
// raster indirection, including the curved glass, changing wire, overhead
// structure, railings, every adjacent station and the tower's scaled banks.
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.routeWebSocket('**/*',()=>{});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 const result=await page.evaluate(async frames=>{
   const {Box3,Line3,Matrix4,Vector3,PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
   const {MeshBVH}=await import('/node_modules/three-mesh-bvh/build/index.module.js');
   const {makeWorkshop,gripOf,onLine,lineInput,transmits,driveLine}=await import('/tools/model-qa.ts');
   // Two full reel lays, then a real disengagement, a runaway check on
   // each side of the trip and a cold restart at the retained phase.
   const duration=2*Math.PI/.49;
   const {scene,pose}=makeWorkshop(new PerspectiveCamera(47,1.6,.035,45),false,{stills:true,clock:(_i,time)=>2*time/duration});
   pose(7,1,0);scene.updateMatrixWorld(true);
   const line=driveLine(scene);
   if(!line||line.branches.length!==6)throw Error('Missing steam main');
   const hubs=new Set(),roots=new Set(),report=[];
   for(const {run,frame,pipes} of line.branches.map(b=>({...b,frame:b.motor.frame}))){
     const {station,id,feed,axle,tap}=run;
     const hub=lineInput(station);
     if(!hub||hubs.has(hub)||roots.has(station)||!transmits(station,gripOf(axle))||!pipes.parent||!frame.parent)
       throw Error('Incorrect inlet '+id);
     hubs.add(hub);roots.add(station);
     const world=axle.getWorldPosition(new Vector3()),axis=new Vector3(0,0,1).transformDirection(axle.matrixWorld);
     const centre=frame.getWorldPosition(new Vector3());
     if(centre.clone().sub(world).cross(axis).length()>1e-6)throw Error('Skew shaft '+id);
     const start=feed[0],end=feed.at(-1);
     if(Math.abs(Math.hypot(start.x,start.z+4)-2.087)>1e-6||Math.abs(start.y-.46)>1e-6)throw Error('Header gap '+id);
     if(Math.abs(end.distanceTo(centre)-Math.hypot(.051,.304))>1e-6)throw Error('Admission gap '+id);
     report.push({station:station.name,bearing:tap*180/Math.PI,axle:axle.name,world:world.toArray(),axis:axis.toArray(),
       motor:centre.toArray(),supply:feed.map(p=>p.toArray()),return:run.returnRun.map(p=>p.toArray())});
   }
   if(scene.children.filter(onLine).some(n=>n.name!=='central-engine'&&!roots.has(n)))throw Error('Unserved station');
   const added=/^(Line · |Admission · )/;
   const items=[],members=[];
   const v=new Vector3(),segment=new Line3(),matrix=new Matrix4(),local=new Vector3();
   const mm=p=>p.toArray().map(x=>Math.round(1000*x));
   let triangles=0,newFaces=0;
   for(const root of scene.children){
     if(root.isCamera||root.name.startsWith('Sky · ')||root.name==='City skyline')continue;
     root.traverse(n=>{
       if(!n.isMesh||n.isInstancedMesh||!n.geometry.attributes.normal||n.material.opacity===0)return;
       let name='',part='',anc=[];
       for(let q=n;q&&q!==scene;q=q.parent){
         anc.push(q);
         if(!part&&added.test(q.name))part=q.name;
         if(q.name)name=q.name+(name?'/'+name:'');
       }
       const g=n.geometry;
       const entry={n,g,part,name,root,anc,tree:null,box:new Box3(),old:new Matrix4(),dirty:true,version:-1,changed:true};
       const count=(g.index?.count??g.attributes.position.count)/3;
       triangles+=count;
       items.push(entry);
       if(part){members.push(entry);newFaces+=count;}
     });
   }
   const bvh=e=>{
     if(!e.tree){
       const {start,count}=e.g.drawRange;
       e.g.setDrawRange(0,Infinity);
       e.tree=new MeshBVH(e.g,{indirect:true});
       e.g.setDrawRange(start,count);
     }else if(e.dirty)e.tree.refit();
     e.dirty=false;
     return e.tree;
   };
   const hits={},seats={},snapshots=[];
   let tests=0;
   // Only contacts at a named physical joint may be seated. No exclusions
   // by station, material, global distance or wheel angle.
   function seated(a,b,p){
     if(a.part==='Line · distributor'&&b.root.name==='central-engine'&&!b.part){
       const r=Math.hypot(p.x,p.z+4);
       if(r>2.005&&r<2.028&&Math.abs(p.y-.46)<.059)return 'plinth sockets';
     }
     if(a.part.startsWith('Line · supply')&&b.part==='Line · distributor'&&
        Math.abs(Math.hypot(p.x,p.z+4)-2.087)<.051&&Math.abs(p.y-.46)<.046)return 'branch tee';
     if(a.part.startsWith('Line · governor')&&b.part==='Line · distributor'&&Math.abs(p.y-.46)<.078)return 'gauge port';
     if(a.root===b.root){
       const same=a.part===b.part;
       if(same)return 'rigid assembly';
       const id=Number(a.root.name.slice(8)),branch=line.branches.find(b=>b.run.id===id);
       if(branch){
         const pos=branch.motor.frame.worldToLocal(local.copy(p));
         const inlet=branch.run;
         if(a.part.startsWith('Line · supply')&&b.part&&
            (p.distanceTo(inlet.feed.at(-1))<.048||p.distanceTo(inlet.returnRun[0])<.038))return 'cylinder spigots';
         if(a.part.startsWith('Line · cylinder')&&/Machine bed|duplex pump/.test(b.name)&&
           Math.abs(pos.y-(1.086-inlet.axis.y))<.021&&Math.abs(pos.x)<.054)return 'bed saddle';
         if(a.part.startsWith('Line · trip case')&&!b.part&&Math.abs(pos.y-(1.105-inlet.axis.y))<.06)return 'pilot bracket';
       }
     }
     return '';
   }
   const press=scene.getObjectByName('station-8');
   const phases=[],states=[],pressBranch=line.branches.find(b=>b.run.station===press);
   const total=2*frames+1;
   let maximumJointError=0;
   const extended=[.016,.05,.13,.28,.47,.73,.91,1.08,1.7,2.4,2.416,2.48,2.62,2.97,3.58,4.94,5.76];
   for(let f=0;f<total+extended.length;f++){
     if(f%12===0)await new Promise(ok=>setTimeout(ok,0));
     if(f===total)line.brake(press);
     if(f===total+10)line.start(0);
     const time=f<total?duration*f/(frames*2):duration+extended[f-total];
     pose(7,1,time);scene.updateMatrixWorld(true);
     if(f<total)phases.push(line.branches.find(b=>b.run.id===3).run.axle.rotation.z);
     if(f>=total)states.push({time,stage:line.state(),p:scene.userData.linePressure,phase:pressBranch.run.axle.rotation.z,
       flag:pressBranch.motor.flag.rotation.z,clutch:pressBranch.motor.collar.position.z,
       pressure:press.userData.admission,speeds:line.branches.map(b=>b.speed)});
     for(const {run,motor} of line.branches){
       if(Math.abs(run.axle.rotation.z-motor.crank.rotation.z)>1e-8)throw Error('Crank lag '+run.id);
       const a=motor.rod.localToWorld(new Vector3(0,.066,0));
       const b=motor.crank.localToWorld(new Vector3(.034,0,0));
       const c=motor.rod.localToWorld(new Vector3(0,-.066,0));
       maximumJointError=Math.max(maximumJointError,a.distanceTo(b),c.distanceTo(motor.stem.getWorldPosition(v)));
       if(a.distanceTo(b)>1e-6||c.distanceTo(motor.stem.getWorldPosition(v))>1e-6)throw Error('Conrod '+run.id);
     }
     for(const e of items){
       const {n,g}=e;
       if(!g.drawRange.count||e.anc.some(o=>!o.visible)){e.box.makeEmpty();continue;}
       const changed=e.version!==g.attributes.position.version;
       if(changed){g.computeBoundingBox();e.dirty=true;e.version=g.attributes.position.version;}
       e.changed=changed||e.box.isEmpty()||!e.old.equals(n.matrixWorld);
       if(!e.changed)continue;
       e.old.copy(n.matrixWorld);e.box.copy(g.boundingBox).applyMatrix4(n.matrixWorld);
     }
     const seen=new Set();
     for(const a of members)for(const b of items){
        if(a===b||a.part===b.part||!a.changed&&!b.changed||!a.box.intersectsBox(b.box))continue;
        if(b.part&&a.n.id>b.n.id)continue;
        const key=a.name+' vs '+b.name;
        if(seen.has(key))continue;
        matrix.copy(a.n.matrixWorld).invert().multiply(b.n.matrixWorld);tests++;
        const touch=bvh(a).bvhcast(bvh(b),matrix,{intersectsTriangles:(t1,t2,i,j)=>{
          if(i*3<a.g.drawRange.start||j*3<b.g.drawRange.start||
            i*3>=a.g.drawRange.start+a.g.drawRange.count||j*3>=b.g.drawRange.start+b.g.drawRange.count)return false;
          if(!t1.intersectsTriangle(t2,segment,true))return false;
          segment.getCenter(v).applyMatrix4(a.n.matrixWorld);
          const seat=seated(a,b,v)||seated(b,a,v);
          if(seat){seats[seat]=(seats[seat]??0)+1;return false;}
          return true;
        }});
        if(!touch)continue;
        seen.add(key);
        const c=hits[key]??={first:f,last:f,count:0,world:mm(v),local:mm(a.root.worldToLocal(v.clone()))};
        c.count++;c.last=f;
     }
     if(f%frames===0)snapshots.push({f,tests});
   }
   const turns=(phases.at(-1)-phases[0])/(2*Math.PI);
   if(Math.abs(turns-2)>1e-6)throw Error('Expected two complete lays '+turns);
   if(states[0].stage!=='braking'||states[8].stage!=='stopped'||states[10].stage!=='starting'||
     states.at(-1).stage!=='running'||states[8].pressure>.01||Math.abs(states[8].flag)>.01||
     states[9].speeds.some(s=>s!==0)||states.at(-1).p<.97||Math.abs(states[10].phase-states[0].phase)>.0001)
     throw Error('Inconsistent clutch/restart '+JSON.stringify([states[0],states[10]]));
   return {report,turns,states,maximumJointError,frames:total+extended.length,triangles,newFaces,meshes:items.length,newMeshes:members.length,tests,hits,seats,snapshots};
 },Number(process.env.FRAMES??120));
 if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(result,null,2));
 const {report,hits,states,...summary}=result;
 console.log(summary);for(const [k,v] of Object.entries(hits))console.log(k,v.first,v.last,v.local.join(','));
 assert.deepEqual(errors,[]);
 assert.deepEqual(report.map(o=>o.station).sort(),['station-1','station-10','station-2','station-3','station-5','station-8']);
 assert(result.tests>0&&result.triangles>4e6);
 assert.deepEqual(hits,{});
}finally{await browser.close()}
