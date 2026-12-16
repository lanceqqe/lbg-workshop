import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const result=await page.evaluate(async id=>{
    const {PerspectiveCamera,Vector3,Matrix4}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const station=scene.getObjectByName('station-'+(id+1));
    let face;
    station.traverse(o=>{if(o.isSkinnedMesh&&o.material.name==='Skin')face=o});
    const hair=station.getObjectByName('Moustache · lip anchors');
    const index=face.geometry.index.array,bind=face.geometry.attributes.position;
    const triangles=[],nodes=new Set(),coords=new Map();
    for(let k=0;k<index.length;k+=3){
      const i=index[k],j=index[k+1],l=index[k+2];
      if(bind.getZ(i)<.085||bind.getY(i)<1.50||bind.getY(i)>1.63)continue;
      triangles.push([i,j,l]);nodes.add(i);nodes.add(j);nodes.add(l);
    }
    for(const n of nodes)coords.set(n,new Vector3());
    const relative=new Matrix4(),v=new Vector3();
    let deepest=Infinity,furthest=0,root=0,total=0,inside=0,bad=[];
    const count=hair.geometry.attributes.position.count;
    for(let frame=0;frame<=48;frame++){
      pose(id===9?8:id,1,frame/6);
      scene.updateMatrixWorld(true);
      relative.copy(hair.matrixWorld).invert().multiply(face.matrixWorld);
      for(const n of nodes)face.getVertexPosition(n,coords.get(n)).applyMatrix4(relative);
      const bins=new Map(),bucket=(x,y)=>Math.floor(x*180)*1000+Math.floor(y*180);
      for(const [i,j,k] of triangles){
        const a=coords.get(i),b=coords.get(j),c=coords.get(k);
        for(let x=Math.floor(180*Math.min(a.x,b.x,c.x));x<=180*Math.max(a.x,b.x,c.x);x++)
          for(let y=Math.floor(180*Math.min(a.y,b.y,c.y));y<=180*Math.max(a.y,b.y,c.y);y++){
            const key=x*1000+y;
            if(!bins.has(key))bins.set(key,[]);
            bins.get(key).push([a,b,c]);
          }
      }
      for(let n=0;n<count;n++){
        hair.getVertexPosition(n,v);
        let z=-1;
        for(const [a,b,c] of bins.get(bucket(v.x,v.y))??[]){
          const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y;
          const det=dx*ey-dy*ex;
          if(Math.abs(det)<1.e-12)continue;
          const u=((v.x-a.x)*ey-(v.y-a.y)*ex)/det;
          const w=((v.y-a.y)*dx-(v.x-a.x)*dy)/det;
          if(u>=0&&w>=0&&u+w<=1)z=Math.max(z,(1-u-w)*a.z+u*b.z+w*c.z);
        }
        if(z<0)continue;
        const clearance=(v.z-z)*1000;
        deepest=Math.min(deepest,clearance);furthest=Math.max(furthest,clearance);
        if(hair.geometry.attributes.uv.getY(n)===0)root=Math.max(root,clearance);
        total++;
        if(clearance<-.01){
          if(bad.length<3)bad.push({frame,n,clearance,x:v.x,y:v.y});
          inside++;
        }
      }
    }
    return {id,total,inside,deepest,furthest,root,bad};
  },Number(process.argv[2]??5));
  console.log(JSON.stringify(result));
  assert(result.total>800000&&result.inside===0&&result.root<.25);
}finally{await browser.close()}
