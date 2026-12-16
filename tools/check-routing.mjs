// Flood-fill at the maximum allowed walk substep from the actual #contact
// camera. Drop one of the real, extracted tools onto each new branch and
// then onto a driven rim and a non-driving casting in the same Rapier world.
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const report=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,pipeSpans,pipeClearance,walkingFloor,driveLine,makeThrowWorld,
      isMachine,pieces,liftPart,mountings}=await import('/tools/model-qa.ts');
    const camera=new PerspectiveCamera(49,16/9,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true});
    pose(9,1,2.92);scene.updateMatrixWorld(true);
    const clear=pipeClearance(scene),line=driveLine(scene);
    const roots=scene.children.filter(n=>isMachine(n)||n.name==='Pattern stores and steam manifold'||n.name==='Optics stand');
    const units=roots.filter(n=>n.name.startsWith('station-'));
    const d=.042,n=575,half=(n-1)/2;
    const free=new Float32Array(n*n).fill(NaN),prev=new Int32Array(n*n).fill(-2),q=new Int32Array(n*n);
    let blocked=0,available=0;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=d*(i-half),z=d*(j-half),y=walkingFloor(x,z);
      if(!Number.isFinite(y))continue;
      if(!clear(x,y,z-4)){blocked++;continue;}
      available++;free[i+j*n]=y;
    }
    const at=(x,z)=>Math.round(x/d)+half+n*(Math.round((z+4)/d)+half);
    const seed=at(camera.position.x,camera.position.z);
    if(!Number.isFinite(free[seed]))throw Error('No walking entry '+camera.position.toArray());
    let start=0,end=1;q[0]=seed;prev[seed]=-1;
    while(start<end){
      const s=q[start++];
      for(const t of [s+1,s-1,s+n,s-n]){
        if(prev[t]!==-2||!Number.isFinite(free[t])||Math.abs(free[s]-free[t])>.24)continue;
        q[end++]=t;prev[t]=s;
      }
    }
    function from(i){return new Vector3(d*(i%n-half),free[i],d*(Math.floor(i/n)-half)-4)}
    function nearest(p){
      let best=1e6,index=0;
      for(let j=0;j<end;j++){
        const i=q[j],dx=d*(i%n-half)-p.x,dz=d*(Math.floor(i/n)-half)-4-p.z;
        const distance=dx*dx+dz*dz;
        if(distance<best){best=distance;index=i;}
      }
      const point=from(index),walk=[];
      let last=0;
      while(index!==-1){
        const k=prev[index],delta=k-index;
        if(!last||last!==delta||k<0)walk.push(from(index).toArray().map(v=>+v.toFixed(4)));
        last=delta;index=k;
      }
      return {gap:+Math.sqrt(best).toFixed(3),point:point.toArray(),walk};
    }
    const access=units.map(unit=>{
      const b=line.branches.find(b=>b.run.station===unit),front=nearest(unit.localToWorld(new Vector3(0,1,1.18)));
      const rear=b?nearest(b.motor.crank.getWorldPosition(new Vector3())):null;
      return {name:unit.name,front,rear};
    });
    const heights=new Set(Array.from(q.subarray(0,end)).map(i=>+free[i].toFixed(2)));
    const contacts=[],jams=[];
    const physics=makeThrowWorld(roots,(station,p)=>jams.push([station.name,...p.toArray()]),()=>{},
      mountings(scene,roots).shelves,(part,surface,speed,p)=>contacts.push({surface,speed,p:p.toArray()}));
    physics.warm();
    for(let i=0;i<200&&!physics.ready();i++)await new Promise(resolve=>setTimeout(resolve,20));
    if(!physics.ready())throw Error('Rapier not ready');
    const meshes=[];
    let candidate;
    for(const root of roots)root.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.geometry.attributes.normal)return;
      meshes.push(mesh);
      const span=pieces(mesh).find(p=>p.tool==='wrench');
      if(!candidate&&span)candidate={root,mesh,span};
    });
    const {root,mesh,span}=candidate;
    const spanner=liftPart(scene,root,meshes,mesh,span);
    const tool=spanner.object;
    const captured=[];
    function drop(point,label,along){
      tool.position.copy(point);tool.position.y+=.68;
      tool.quaternion.identity();
      // The longest dimension must be horizontal, as if released flat.
      const h=spanner.half;
      if(h.y>h.x&&h.y>h.z)tool.rotation.z=Math.PI/2;
      if(along){
        const angle=Math.atan2(along.x,along.z)+(h.z>h.x&&h.z>h.y?Math.PI/2:0);
        tool.rotateOnWorldAxis(new Vector3(0,1,0),angle);
      }
      physics.toss(spanner,new Vector3(0,-2.1,0),new Vector3());
      contacts.length=0;jams.length=0;
      for(let i=0;i<37;i++)physics.tick(1/90);
      captured.push({label,point:point.toArray(),first:contacts[0],jams:[...jams],final:tool.position.toArray()});
      physics.stop(spanner);
    }
    const spacings=[];
    for(const {run} of line.branches){
      const spans=pipeSpans(run.station);
      const pipe=spans.filter(s=>s.r>.02&&Math.abs(s.a.y-s.b.y)<.0001&&s.a.distanceTo(s.b)>.145)
        .sort((l,r)=>l.a.y-r.a.y||r.a.distanceTo(r.b)-l.a.distanceTo(l.b))[0];
      if(!pipe)throw Error('Missing horizontal '+run.id);
      drop(pipe.a.clone().lerp(pipe.b,.5),'pipe-'+run.id,pipe.b.clone().sub(pipe.a));
      let maxGap=0;
      for(let i=1;i<spans.length;i++)if(spans[i].r===spans[i-1].r)
        maxGap=Math.max(maxGap,spans[i].a.distanceTo(spans[i-1].b));
      spacings.push({station:run.id,segments:spans.length,maxGap});
    }
    const press=scene.getObjectByName('station-8'),fly=press.getObjectByName('Flywheel');
    drop(fly.getWorldPosition(new Vector3()).add(new Vector3(0,.225,0)),'press-rim');
    drop(press.localToWorld(new Vector3(.551,1.55,-.153)),'press-bed');
    drop(scene.getObjectByName('station-7').localToWorld(new Vector3(-.53,1.56,-.117)),'security');
    physics.dispose();spanner.restore();
    return {entry:camera.position.toArray(),step:d,available,blocked,reachable:end,heights:[...heights],access,spacings,captured};
  });
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2));
  console.log('From #contact',report.entry,'grid',report.reachable,'/',report.available,'blocked by pipe',report.blocked);
  for(const u of report.access)console.log(u.name,u.front.gap,u.rear?.gap);
  for(const cut of report.captured)console.log(cut.label,cut.first?.surface,cut.first?.speed,cut.jams.map(j=>j[0]));
  assert(report.blocked>0&&[0,.61,1.24,1.92].every(y=>report.heights.includes(y)));
  assert(report.access.every(v=>v.front.gap<.78&&(!v.rear||v.rear.gap<1.28)));
  assert(report.spacings.length===6&&report.spacings.every(v=>v.maxGap<1e-6));
  for(const row of report.captured){
    if(row.label==='press-rim')assert.deepEqual(row.jams.map(j=>j[0]),['station-8']);
    else assert.equal(row.jams.length,0);
    if(row.label.startsWith('pipe-'))assert(row.first?.surface==='metal'&&row.first.speed>1);
  }
}finally{await browser.close();}
