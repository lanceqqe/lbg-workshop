// Reachability in the real walk coordinate system, then a triangle test at
// every reachable eye position. Do not infer solid spans from a décor box.
import {dev,output,launch,json,errorsOn} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch(),step=+(process.env.GRID??.042);
try{
 const page=await browser.newPage();const errors=errorsOn(page);
 await page.routeWebSocket('**/*',()=>{});
 await page.goto(dev+'?graphics=off');
 const report=await page.evaluate(async({step,time,bob})=>{
  const {Vector3,PerspectiveCamera,Triangle,Box3}=await import('/node_modules/.vite/deps/three.js');
  const {makeWorkshop,walkingFloor,pipeClearance,pipeSpans}=await import('/tools/model-qa.ts');
  const {walkEntrance,terraces}=await import('/src/workshop/views.ts');
  const camera=new PerspectiveCamera(49,16/9,.035,45);
  const {scene,pose}=makeWorkshop(camera,false,{stills:true});
  scene.userData.walking=true;scene.userData.walkLight=1;scene.userData.walkFocus=9;
  pose(9,1,time);scene.updateMatrixWorld(true);
  const clear=pipeClearance(scene),home=walkEntrance(camera.position.clone());
  const half=Math.ceil(12/step),n=half*2+1,N=n*n;
  const floors=new Float32Array(N).fill(NaN),cells=new Uint8Array(N),queue=new Int32Array(N);
  let count=0;
  const at=(x,z)=>Math.round(x/step)+half+n*(Math.round((z+4)/step)+half);
  const pos=i=>[(i%n-half)*step,floors[i]+1.621+bob,(Math.floor(i/n)-half)*step-4];
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i-half)*step,z=(j-half)*step,f=walkingFloor(x,z);
    if(Number.isFinite(f)&&clear(x,f,z-4)){floors[j*n+i]=f;count++}
  }
  queue[0]=at(home.x,home.z);cells[queue[0]]=1;
  let begin=0,end=1;
  while(begin<end){
    const q=queue[begin++];
    for(const id of [q+n,q-n,q-1,q+1]){
      if(cells[id]||!Number.isFinite(floors[id])||Math.abs(floors[id]-floors[q])>.24)continue;
      cells[id]=1;queue[end++]=id;
    }
  }
  const pipes=[];
  for(const station of scene.children){
    const runs=pipeSpans(station);
    if(!runs.length)continue;
    const lows=[],highs=[];
    for(const {a,b,r} of runs){
      if(r<.02)continue;
      const center=a.clone().lerp(b,.5),floor=walkingFloor(center.x,center.z+4);
      const dx=b.x-a.x,dz=b.z-a.z,run=Math.hypot(dx,dz);
      if(!Number.isFinite(floor))continue;
      const top=Math.max(a.y,b.y)+r-floor,base=Math.min(a.y,b.y)-r-floor;
      if(top>=.219&&base<=1.77){
        highs.push({center:center.toArray(),top,base,blocked:!clear(center.x,floor,center.z)});
      }
      if(top>=.219||top<0||run<.15||Math.abs(a.y-b.y)>.001)continue;
      for(const k of [.50,.25,.75,.125,.875]){
        const p=a.clone().lerp(b,k),cross=[];
        for(let t=-10;t<=10;t++){
          const x=p.x+.032*t*dz/run,z=p.z-.032*t*dx/run,y=walkingFloor(x,z+4);
          if(!Number.isFinite(y)||Math.abs(y-floor)>.05||!clear(x,y,z)||!cells[at(x,z)])break;
          cross.push([x,y,z]);
        }
        if(cross.length===21){lows.push({top,axis:center.y-floor,run,floor,r,cross});break}
      }
    }
    pipes.push({name:station.name,over:lows,high:highs.length,blocked:highs.filter(s=>s.blocked).length,example:highs[0]});
  }
  // 0.035 m clipping distance, plus a conservative allowance for the
  // corners of a landscape near plane and vertical stride.
  const limit=.082,limit2=limit*limit;
  const p=new Vector3(),v=new Vector3(),triangle=new Triangle(),bounds=new Box3();
  const contacts=[],min=new Float32Array(N).fill(1);
  let triangles=0,tests=0,meshes=0;
  for(const top of scene.children){
   if(top.isCamera)continue;
   top.traverseVisible(mesh=>{
    if(!mesh.isMesh||!mesh.layers.isEnabled(0)||!mesh.geometry?.attributes.position||!mesh.geometry.drawRange.count||
      mesh.material.visible===false||mesh.material.depthTest===false) return;
    const g=mesh.geometry,attr=g.attributes.position,index=g.index?.array;
    if(!g.boundingBox)g.computeBoundingBox();bounds.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
    if(bounds.max.y<1.621+bob-limit||bounds.min.y>3.541+bob+limit)return;
    const path=[];for(let node=mesh;node&&node!==scene;node=node.parent)path.unshift(node.name||('#'+node.id));
    const start=g.drawRange.start,stop=Math.min(start+g.drawRange.count,index?.length??attr.count);
    let worst=limit,eye,point;const hit=new Set();
    if(mesh.isInstancedMesh||mesh.isSkinnedMesh)return;
    meshes++;
    const a=triangle.a,b=triangle.b,c=triangle.c;
    const mat=mesh.matrixWorld;
    for(let k=start;k<stop-2;k+=3){
      triangles++;
      a.fromBufferAttribute(attr,index?index[k]:k).applyMatrix4(mat);
      b.fromBufferAttribute(attr,index?index[k+1]:k+1).applyMatrix4(mat);
      c.fromBufferAttribute(attr,index?index[k+2]:k+2).applyMatrix4(mat);
      const lo=Math.min(a.y,b.y,c.y)-limit,hi=Math.max(a.y,b.y,c.y)+limit;
      if(hi<1.621+bob||lo>3.5411+bob)continue;
      const x0=Math.max(0,Math.ceil((Math.min(a.x,b.x,c.x)-limit)/step)+half);
      const x1=Math.min(n-1,Math.floor((Math.max(a.x,b.x,c.x)+limit)/step)+half);
      const z0=Math.max(0,Math.ceil((Math.min(a.z,b.z,c.z)+4-limit)/step)+half);
      const z1=Math.min(n-1,Math.floor((Math.max(a.z,b.z,c.z)+4+limit)/step)+half);
      for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
        const id=i+n*j;if(!cells[id])continue;
        const y=floors[id]+1.621+bob;if(y<lo||y>hi)continue;
        p.set((i-half)*step,y,(j-half)*step-4);
        triangle.closestPointToPoint(p,v);tests++;
        const d=v.distanceToSquared(p);if(d>=limit2)continue;
        const dist=Math.sqrt(d);hit.add(id);min[id]=Math.min(min[id],dist);
        if(dist<worst){worst=dist;eye=p.toArray();point=v.toArray()}
      }
    }
    if(hit.size)contacts.push({path:path.join(' / '),transparent:!!mesh.material.transparent,
      depthWrite:mesh.material.depthWrite,material:mesh.material.name,near:hit.size,min:worst,eye,point,
      samples:[...hit].filter((_,i)=>i%Math.max(1,Math.floor(hit.size/32))===0).map(pos)});
   });
  }
  const thresholds=[.005,.035,.062,.082].map(max=>({max,points:min.reduce((s,d)=>s+(d<max),0)}));
  return {step,time,bob,limit,home:home.toArray(),free:count,reachable:end,triangles,tests,meshes,pipes,
    thresholds,contacts:contacts.sort((a,b)=>a.min-b.min)};
 },{step,time:+(process.env.TIME_SECONDS??2.92),bob:+(process.env.BOB??0)});
 await json(out+'/walk-clearance.json',report);
 console.log('tested',report.reachable,report.triangles,report.tests,report.thresholds);
 console.table(report.pipes.map(p=>({station:p.name,low:p.over.map(r=>r.top.toFixed(3)).join('/'),high:p.high,blocked:p.blocked})));
 console.table(report.contacts.slice(0,30).map(c=>({path:c.path.slice(0,80),near:c.near,mm:(1000*c.min).toFixed(1),glass:c.transparent})));
 assert.deepEqual(errors,[]);
 assert.equal(report.pipes.filter(r=>r.name.startsWith('station-')).length,6);
 assert(report.pipes.every(r=>r.high===r.blocked));
 for(const id of [2,3,5])assert(report.pipes.find(r=>r.name==='station-'+id)?.over.length,'Missing service crossing '+id);
 assert.equal(report.thresholds[3].points,0,'Reachable eye too close to a real surface');
}finally{await browser.close()}
