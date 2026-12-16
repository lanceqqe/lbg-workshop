// Exercise every cap on the full tower. Include stationary-to-stationary
// contacts that are outside the scope of the moving linkage study.
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const results=await page.evaluate(async()=>{
    const {Scene,Vector3,Matrix4,Line3}=await import('/node_modules/.vite/deps/three.js');
    const {surface,intersection}=await import('/tools/mesh-contact.js');
    const {makeCentralMachine,buildCastings,pieces,liftPart}=await import('/tools/model-qa.ts');
    const holder=new Scene();
    const step=buildCastings(true,()=>makeCentralMachine(holder,false)),tower=holder.children[0];
    const groups=[],all=[],mounts={},unwanted=[],paths=[];
    const root='Regulator · reservoirs';
    const label=o=>{for(let n=o;n&&n!==tower;n=n.parent)if(n.name)return n.name;return o.geometry.type};
    tower.traverseVisible(o=>{
      if(o.name===root)groups.push(o);
      if(o.isMesh&&!o.material.transparent)all.push(surface(o,tower));
    });
    const pairs=groups.map((group,index)=>{
      const bank=group.parent.parent;
      if(bank.name!=='Tower · bank '+(index+1))throw Error(bank.name);
      const own=all.filter(src=>src.mesh.parent===group);
      const neighbors=all.filter(src=>src.mesh.parent!==group);
      return {group,index,bank,own,neighbors};
    });
    const mat=new Matrix4(),inv=new Matrix4(),line=new Line3(),v=new Vector3();
    const mm=p=>p.toArray().map(n=>Math.round(n*10000)/10);
    const frames=120;
    let tests=0,extractionTests=0;
    for(let k=0;k<=frames;k++){
      if(k%30===0)await new Promise(resolve=>setTimeout(resolve,0));
      step(k*2*Math.PI/(.49*frames));holder.updateMatrixWorld(true);
      for(const src of all)src.update();
      for(const {index,own,neighbors,bank} of pairs){
        inv.copy(bank.matrixWorld).invert();
        for(const a of own)for(const b of neighbors){
          if(!a.bounds.intersectsBox(b.bounds))continue;
          const id=label(b.mesh),objects=pieces(a.mesh);
          const opposite='Tower · bank '+((index+2)%3+1);
          const upright='Tower · twin manifold '+(index+1);
          mat.copy(a.inverse).multiply(b.mesh.matrixWorld);
          tests++;
          a.tree().bvhcast(b.tree(),mat,{intersectsTriangles:(ta,tb,ia,ib)=>{
            if(!ta.intersectsTriangle(tb,line,true))return false;
            line.getCenter(v).applyMatrix4(a.mesh.matrixWorld).applyMatrix4(inv);
            const kind=objects.find(p=>p.start<=ia*3&&p.start+p.count>ia*3)?.kind;
            const shoe=kind==='support'&&id===upright&&v.x>1&&v.x<1.114&&v.z>.666&&v.z<.766&&Math.abs(v.y-2.254)<.065;
            const port=kind==='support'&&id===opposite&&Math.abs(v.x+1.029)<.023&&v.z>.773&&v.z<.822&&Math.abs(v.y-2.254)<.023;
            if(shoe||port){
              const key=(index+1)+(shoe?' upright':' pipe');
              mounts[key]=(mounts[key]??0)+1;
              return false;
            }
            if(unwanted.length<32)unwanted.push({index,k,id,kind,point:mm(v)});
            return true;
          }});
        }
      }
    }
    const nodes=all.map(a=>a.mesh),units=new Set();
    for(const {index,own,bank,neighbors} of pairs){
      for(const {mesh} of own)for(const part of pieces(mesh)){
        if(part.kind!=='screw'||part.count<1000||units.has(part.unit))continue;
        units.add(part.unit);
        const lifted=liftPart(holder,tower,nodes,mesh,part);
        const origin=bank.worldToLocal(lifted.object.position.clone());
        const result={index,start:mm(origin),pieces:lifted.object.children.length,hits:[]};
        const minus=Math.sign(origin.x);
        const probes=lifted.object.children.map(o=>surface(o,tower));
        const others=own.map(a=>surface(a.mesh,tower));
        for(const b of others)b.update();
        // Withdraw past the full engagement of the shoulder, then turn
        // outboard with enough clearance to inspect the blind socket.
        for(let i=0;i<=34;i++){
          const q=origin.clone();
          q.y-=Math.min(i,12)*.00375;
          q.x+=minus*Math.max(0,i-12)*.007;
          lifted.object.position.copy(bank.localToWorld(q));
          lifted.object.updateMatrixWorld(true);
          for(const a of probes){
            a.update();
            for(const b of [...others,...neighbors]){
              if(!a.bounds.intersectsBox(b.bounds))continue;
              extractionTests++;
              const contact=intersection(a,b);
              if(contact&&result.hits.length<6)result.hits.push({i,id:label(b.mesh),point:mm(bank.worldToLocal(contact.clone()))});
            }
          }
        }
        lifted.restore();
        for(const src of own)if(src.g!==src.mesh.geometry)throw Error('Index not restored');
        paths.push(result);
      }
    }
    return {frames:frames+1,groups:groups.length,tests,extractionTests,mounts,unwanted,paths};
  });
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(results,null,2)+'\n');
  console.log(JSON.stringify(results,null,2));
  assert.equal(results.groups,3);
  assert.equal(results.paths.length,6);
  assert.equal(Object.keys(results.mounts).length,6);
  assert(results.tests>0&&results.extractionTests>0);
  assert.deepEqual(results.unwanted,[]);
  for(const path of results.paths){
    assert.equal(path.pieces,2);
    assert.deepEqual(path.hits,[]);
  }
}finally{await browser.close()}
