// Exercise the dependency graph after the real room has been batched.
// No renderer is needed to check triangle masks and retained supports.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const result=await page.evaluate(async()=>{
    const {makeWorkshop,pieces}=await import('/tools/model-qa.ts');
    const {PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {mountings}=await import('/src/workshop/mountings.ts');
    const {liftPart}=await import('/src/workshop/picked-part.ts');
    const {isMachine}=await import('/src/workshop/line-shaft.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(47,1.6,.035,45),false,{stills:true});
    pose(7,1,2.92);scene.updateMatrixWorld(true);
    const roots=scene.children.filter(o=>isMachine(o)||o.name==='Pattern stores and steam manifold');
    const registry=mountings(scene,roots),mounts=new Map(),originals=new Map();
    for(const root of roots)root.traverse(n=>{
      if(!n.isMesh||!n.geometry.attributes.normal)return;
      for(const piece of pieces(n)){
        if(!piece.mount)continue;
        const link=piece.mount;
        if(!mounts.has(link))mounts.set(link,{root,n,piece,nodes:new Set()});
        const entry=mounts.get(link);
        if(entry.root!==root)throw Error('Crossed assemblies '+link.name);
        entry.nodes.add(n);originals.set(n,n.geometry);
      }
    });
    function validate(link,ancestors=new Set()){
      if(ancestors.has(link))throw Error('Mounting cycle '+link.name);
      if(!mounts.has(link))throw Error('Missing batch for '+link.name);
      const known=new Set(ancestors).add(link);
      for(const p of link.parents)validate(p,known);
    }
    const boards=registry.shelves();
    if(!boards.length||boards.some(s=>s.half.y<.005||s.half.x<.45||s.half.z>.6))throw Error('Shelf shape');
    const types={},hangers=[],count=scene.children.length;
    let loose=0,checked=0;
    for(const [link,entry] of mounts){
      validate(link);
      const type=link.name.split(' · ')[0];
      types[type]=(types[type]??0)+1;
      if(!link.children.length)continue;
      const {root,n,nodes,piece}=entry;
      const part=liftPart(scene,root,[...nodes],n,piece);
      if(!part||!part.mounts.has(link))throw Error('No pick '+link.name);
      const dropped=registry.detach(part);
      for(const child of link.children){
        const mustFall=child.requiresAll||child.parents.every(parent=>parent.detached);
        if(mustFall!==child.detached)throw Error('Invalid support '+child.name);
      }
      if(link.name.startsWith('Condenser · vessel '))hangers.push(dropped.length);
      for(const body of dropped){
        if(!Number.isFinite(body.half.length())||body.half.length()===0)throw Error('Invalid body');
        for(const gone of body.mounts)if(!gone.detached)throw Error('Orphan '+gone.name);
        body.restore();
      }
      part.restore();
      if(scene.children.length!==count||[...mounts.keys()].some(q=>q.detached))throw Error('Incomplete restoration '+link.name);
      for(const [obj,geo] of originals)if(obj.geometry!==geo)throw Error('Masked geometry retained '+link.name);
      loose+=dropped.length;checked++;
    }
    return {mounts:mounts.size,meshes:originals.size,shelves:boards.length,checked,loose,hangers,types};
  });
  console.log(result);
  assert(result.checked>100);
  assert(result.hangers.length>12&&result.hangers.every(n=>n===6));
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(result,null,2));
}finally{await browser.close()}
