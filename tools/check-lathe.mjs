import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const report=await page.evaluate(async()=>{
    const {Group,Vector3,Box3,MeshStandardMaterial}=await import('/node_modules/.vite/deps/three.js');
    const {lathe}=await import('/src/workshop/production.ts');
    const rig=new Group(), pose=lathe(rig,new MeshStandardMaterial());
    const get=name=>rig.getObjectByName('Lathe · '+name);
    const incoming=get('incoming stock'),spindle=get('live stock'),part=get('finished stock');
    for(const [at,other] of [[0,incoming],[1,part]]){
      pose(at,2);
      if(other.material!==spindle.material)throw Error('Stock finish changes at the seam');
      for(const key of ['position','normal','uv']){
        const a=spindle.geometry.attributes[key].array,b=other.geometry.attributes[key].array;
        if(a.length!==b.length||!a.every((x,i)=>Math.abs(x-b[i])<.000002))
          throw Error('Stock '+key+' changes at phase '+at);
      }
    }
    // Compare incremental turning to a complete normal rebuild across
    // the cut, both end caps, a dwell, a new blank and a seek.
    const g=spindle.geometry,{position,normal}=g.attributes;
    const stride=g.parameters.segments+1;
    for(const t of [0,.072,.183,.251,.252,.739,.96,.001,.5,.331]){
      pose(t,2);
      const reference=g.clone();
      reference.computeVertexNormals();
      const n=reference.attributes.normal;
      for(let i=stride;i<n.count-stride;i+=stride){
        const j=i+stride-1;
        const avg=new Vector3().fromBufferAttribute(n,i).add(new Vector3().fromBufferAttribute(n,j)).normalize();
        n.setXYZ(i,...avg);n.setXYZ(j,...avg);
      }
      if(!normal.array.every((v,i)=>Math.abs(v-n.array[i])<.000002))throw Error('Stock normal mismatch at '+t);
      reference.dispose();
      const version=position.version;
      pose(t,2);
      if(position.version!==version)throw Error('Redundant upload during dwell');
      if(t===.252&&normal.updateRanges[0].count>=normal.array.length*.25)throw Error('Full stock upload on narrow cut');
      position.clearUpdateRanges();normal.clearUpdateRanges();
    }
    const post=get('cross slide'), boxes=[];
    post.traverse(o=>{if(o.isMesh)boxes.push([o,new Box3()])});
    const p=new Vector3();
    const metrics={post:1,feed:1,receiver:1};
    const shavings=rig.getObjectsByProperty('name','Lathe · brass shaving');
    const pan=get('swarf pan');
    if(shavings.length!==17)throw Error('Missing brass ribbons');
    for(const [index,chip] of shavings.entries()){
      const born=chip.userData.cutAt;
      let hit=false,bounced=false;
      for(let frame=0;frame<240;frame++){
        const u=born+(.275+frame/560)/5.6;
        pose(u,3);
        chip.updateMatrix();
        const points=chip.geometry.attributes.position;
        let floor=Infinity;
        for(let j=0;j<points.count;j++){
          p.fromBufferAttribute(points,j).applyMatrix4(chip.matrix);
          floor=Math.min(floor,p.y-pan.position.y);
          if(p.y<pan.position.y+.001 && (Math.abs(p.x)>.263||Math.abs(p.z-.094)>.062))
            throw Error('Shaving outside pan '+index);
        }
        if(floor<-.0001)throw Error('Shaving through pan '+index);
        if(floor<.003)hit=true;
        if(hit&&floor>.005)bounced=true;
        if(frame===239 && (!hit||!bounced||floor>.0001))throw Error('Contact '+index+' '+[hit,bounced,floor]);
      }
    }
    const starts=new Set();
    for(let cycle=0;cycle<16;cycle++){
      let started=false;
      for(let i=0;i<=210;i++){
        pose(.65+.35*i/210,cycle);
        if(!started&&spindle.position.z>.0001){starts.add(i);started=true}
        if(i===210 && (Math.abs(spindle.position.z-.42)>1e-6 || Math.abs(incoming.position.z)>1e-6))
          throw Error('Unsettled stock at wrap '+cycle);
        rig.updateMatrixWorld(true);
        metrics.feed=Math.min(metrics.feed,incoming.position.distanceTo(spindle.position)-.111-.105);
        if(part.visible && part.position.z>.74){
          // Closest point on the leading lower edge of the receiver lid.
          metrics.receiver=Math.min(metrics.receiver,Math.hypot(Math.max(0,.802-part.position.z),.138-part.position.y)-.105);
        }
        if(i<105)continue;
        for(const [mesh,box] of boxes){
          if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
          box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
        }
        for(let j=0;j<spindle.geometry.attributes.position.count;j++){
          spindle.getVertexPosition(j,p).applyMatrix4(spindle.matrixWorld);
          for(const [,box] of boxes)metrics.post=Math.min(metrics.post,box.distanceToPoint(p));
        }
      }
    }
    if(starts.size<3)throw Error("No variation in stock release");
    return Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,Math.round(v*10000)/10]));
  });
  console.log('Minimum clearance (mm)',report);
  for(const gap of Object.values(report))assert(gap>0);
}finally{await browser.close()}
