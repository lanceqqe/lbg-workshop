// Vertex-deformed surfaces in their rendered pose. Test only independent
// parts. The yoke, upper sleeves and waistband share intentional joins.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const env=process.env,browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const results=await page.evaluate(async({fps,ids,length,seed,start})=>{
    const {Box3,BufferGeometry,Float32BufferAttribute,Line3,Matrix4,Vector3,PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {MeshBVH}=await import('/node_modules/three-mesh-bvh/build/index.module.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {startShift}=await import('/tools/pose-session.ts');
    startShift(seed);
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const v=new Vector3(),line=new Line3(),matrix=new Matrix4(),collisions={};
    const mm=p=>p.toArray().map(x=>Math.round(x*1000));
    let tests=0;
    function surface(mesh,label,subset){
      const shape=mesh.geometry;
      let g=shape;
      const moving=mesh.isSkinnedMesh||mesh.morphTargetInfluences!==undefined||subset;
      const live=moving||mesh.name==='Suspended apron panel'||mesh.parent?.name==='Suspended apron panel';
      const box=new Box3();
      let indices;
      if(moving){
        g=new BufferGeometry();
        indices=subset?[...new Set(subset)]:Array.from({length:shape.attributes.position.count},(_,i)=>i);
        const map=new Map(indices.map((k,i)=>[k,i]));
        g.setIndex(subset?Array.from(subset,k=>map.get(k)):shape.index.clone());
        g.setAttribute('position',new Float32BufferAttribute(new Float32Array(indices.length*3),3));
      }
      let updated=false;
      return {box,mesh,label,update(){
        if(moving){
          const p=g.attributes.position;
          for(let i=0;i<indices.length;i++){
            mesh.getVertexPosition(indices[i],v);
            p.setXYZ(i,v.x,v.y,v.z);
          }
        }
        if(live||!g.boundingBox)g.computeBoundingBox();
        box.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
        updated=false;
      },tree(){
        if(!g.boundsTree)g.boundsTree=new MeshBVH(g,{indirect:true});
        else if(live&&!updated)g.boundsTree.refit();
        updated=true;
        return g.boundsTree;
      }};
    }
    const rows=ids.map(id=>{
      const bay=scene.getObjectByName('station-'+(id+1));
      const worker=bay.getObjectByName('rigged-mechanic'),parts=[],pairs=[];
      const chest=worker.getObjectByName('chest');
      const pouch=[],apron=[],jacket=[],belt=[],boots=[[],[]],arms=[[],[]],legs=[[],[]];
      const harness=[],tails=[],hips=[];
      worker.traverse(mesh=>{
        if(!mesh.isMesh)return;
        if(mesh.isSkinnedMesh&&Array.isArray(mesh.material)){
          // Identify the four trouser panels by connectivity, not material.
          // The back seam and the coat share a material group at the waist.
          const g=mesh.geometry,p=g.attributes.position,indices=[],lower=[[],[]],hem=[],top=[];
          const roots=Array.from({length:p.count},(_,i)=>i);
          const root=i=>{while(i!==roots[i])i=roots[i];return i};
          for(let index=0;index<g.index.count;index+=3){
            const a=root(g.index.getX(index));
            roots[root(g.index.getX(index+1))]=a;
            roots[root(g.index.getX(index+2))]=a;
          }
          const trouser=new Set();
          for(let i=0;i<p.count;i++)if(p.getY(i)<.44)trouser.add(root(i));
          for(let index=0;index<g.index.count;index+=3){
            const a=g.index.getX(index),b=g.index.getX(index+1),c=g.index.getX(index+2);
            const hi=Math.max(p.getY(a),p.getY(b),p.getY(c)),lo=Math.min(p.getY(a),p.getY(b),p.getY(c));
            if(hi>.58)indices.push(a,b,c);
            if(trouser.has(root(a))){
              if(hi>.66)top.push(a,b,c);
              // Stop below the shared rise, where the inseams meet.
              if(hi<.789)lower[p.getX(a)>0?0:1].push(a,b,c);
            }else if(lo<1.17&&index>=g.groups[1].start)hem.push(a,b,c);
          }
          for(const [side,list] of lower.entries()){
            if(!list.length||!hem.length||!top.length)throw Error('Missing layer on '+id);
            legs[side].push(surface(mesh,side?'R leg':'L leg',list));
          }
          tails.push(surface(mesh,'tails',hem));
          hips.push(surface(mesh,'seat',top));
          jacket.push(surface(mesh,'coat',indices));
          return;
        }
        if(mesh.name==='Fitted harness')harness.push(surface(mesh,'harness '+mesh.material.name));
        if(mesh.name==='Waist strap')belt.push(surface(mesh,'belt'));
        let side=0;
        for(let n=mesh;n!==worker;n=n.parent){
          if(n.name==='Belt pouch'){pouch.push(surface(mesh,'pouch'));break}
          if(n.name==='Suspended apron panel'){apron.push(surface(mesh,'apron'));break}
          if(n.name==='Welted boot'&&['Vamp','Outsole'].includes(mesh.name)){
            side=n.parent.name.startsWith('r')?1:0;
            boots[side].push(surface(mesh,side?'R boot':'L boot'));break;
          }
          if(n.name==='l_upper_arm'||n.name==='r_upper_arm'){
            side=n.name[0]==='l'?0:1;
            const which=side?'R':'L';
            if(mesh.name==='Tailored sleeve'){
              const indices=mesh.geometry.index.array;
              // From just above the elbow through the gauntlet.
              arms[side].push(surface(mesh,which+' sleeve',indices.slice(Math.floor(indices.length*.417/6)*6)));
            }else if(mesh.name==='Sleeve welts and reinforcement'){
              // As for the sleeve above, exclude the cap where it is
              // sewn into the jacket. The trim consists of disjoint grids,
              // so select the same axial interval by its pattern UV.
              const keep=[],{index,attributes:{uv}}=mesh.geometry;
              for(let i=0;i<index.count;i+=3){
                const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
                if(Math.min(uv.getY(a),uv.getY(b),uv.getY(c))<=1-.417)keep.push(a,b,c);
              }
              if(!keep.length)throw Error('Missing sleeve trim on '+id);
              arms[side].push(surface(mesh,which+' sleeve trim',keep));
            }else if(mesh.name!=='Wool nap'){
              arms[side].push(surface(mesh,which+(mesh.parent===n?' cuff button':' glove')));
            }
            break;
          }
        }
      });
      const join=(x,y)=>{for(const a of x)for(const b of y)pairs.push([a,b])};
      join(boots[0],boots[1]);join(arms[0],arms[1]);
      join(legs[0],legs[1]);join(tails,hips);
      for(let side=0;side<2;side++)join(boots[side],legs[1-side]);
      join(harness,jacket);
      join(harness,arms.flat());
      join(arms.flat(),[...jacket,...pouch,...apron,...belt]);
      join(belt,[...jacket,...apron]);
      join([...apron,...pouch],jacket);
      for(const row of new Set(pairs.flat()))parts.push(row);
      return {id,bay,chest,parts,pairs,counts:[jacket.length,apron.length,pouch.length,...boots.map(i=>i.length),...arms.map(i=>i.length),belt.length]};
    });
    for(let k=0;k<=fps*length;k++){
      if(k%30===0)await new Promise(r=>setTimeout(r,0));
      const t=start+k/fps;
      pose(5,1,t);
      for(const {bay,chest,parts,pairs,id} of rows){
        // SkinnedMesh updates bindMatrixInverse in updateMatrixWorld.
        // updateWorldMatrix alone would test an old bind transform.
        bay.updateMatrixWorld(true);
        for(const part of parts)part.update();
        const seen=new Set();
        for(const [a,b] of pairs){
          if(!a.box.intersectsBox(b.box))continue;
          const name=id+' '+a.label+' / '+b.label;
          if(seen.has(name))continue;
          matrix.copy(a.mesh.matrixWorld).invert().multiply(b.mesh.matrixWorld);
          tests++;
          if(a.tree().bvhcast(b.tree(),matrix,{intersectsTriangles:(a,b)=>a.intersectsTriangle(b,line,true)})){
            seen.add(name);
            const entry=collisions[name]??={first:+t.toFixed(3),last:0,count:0,atMM:mm(chest.worldToLocal(a.mesh.localToWorld(line.getCenter(v))))};
            entry.count++;entry.last=+t.toFixed(3);
          }
        }
      }
    }
    return {seed,tests,fps,length,counts:rows.map(r=>[r.id,...r.counts]),collisions};
  },{fps:+(env.FPS??6),ids:(env.ROLES??'1,2,4,5,7,9').split(',').map(Number),length:+(env.LENGTH??58),seed:+(env.SHIFT??0),start:+(env.AT??0)});
  console.log(JSON.stringify(results,null,2));
  if(!process.argv.includes('--report')){
    for(const [id,coat,bib,pouch,bl,br,l,r,belt] of results.counts){
      assert(coat&&bl===2&&br===2&&l&&r&&belt&&(![1,4,5].includes(id)||bib)&&(id===5||pouch));
    }
    assert.deepEqual(results.collisions,{});
  }
}finally{await browser.close()}
