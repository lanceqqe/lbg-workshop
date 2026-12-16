import {chromium} from 'playwright-core';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const rows=await page.evaluate(async()=>{
    const {BufferGeometry,Float32BufferAttribute,PerspectiveCamera,Vector3,Matrix4}=await import('/node_modules/.vite/deps/three.js');
    const {MeshBVH}=await import('/node_modules/three-mesh-bvh/build/index.module.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const station=scene.getObjectByName('station-6');
    // The thumb and four pads share one surface with the palm. Measure
    // distances between deformed triangles beyond the webs of the fingers.
    function patch(mesh,digit){
      const ids=[],remap=new Map(),g=new BufferGeometry(),faces=[];
      const {attributes,index}=mesh.geometry;
      for(let k=0;k<attributes.position.count;k++)if(attributes.digit.getX(k)===digit){
        remap.set(k,ids.length);
        ids.push(k);
      }
      for(let k=0;k<index.count;k+=3){
        const a=remap.get(index.getX(k)),b=remap.get(index.getX(k+1)),c=remap.get(index.getX(k+2));
        if(a!=null&&b!=null&&c!=null)faces.push(a,b,c);
      }
      if(!faces.length)throw Error('Missing glove patch '+digit);
      const points=new Float32BufferAttribute(new Float32Array(ids.length*3),3);
      g.setIndex(faces);g.setAttribute('position',points);
      return {ids,points,g,min:Infinity,max:-Infinity,space:Infinity,thumb:Infinity};
    }
    const hands=['r','l'].map(side=>{
      const mesh=station.getObjectByName(side+' fitted glove').getObjectByName('Fitted leather');
      const handle=station.getObjectByName(side==='r'?'Ratchet screwdriver':'Governor · clamp');
      const patches=[1,2,3,4,5].map(digit=>patch(mesh,digit));
      return {side,mesh,handle,patches};
    });
    const v=new Vector3(),local=new Matrix4(),identity=new Matrix4();
    function distance(a,b){
      // A separating slab bounds clearance even when the two palms
      // turn. Only overlapping boxes require a full triangle query.
      const aa=a.g.boundingBox,bb=b.g.boundingBox;
      const gap=Math.max(...['x','y','z'].map(k=>Math.max(aa.min[k]-bb.max[k],bb.min[k]-aa.max[k])));
      if(gap>0)return gap;
      return a.g.boundsTree.closestPointToGeometry(b.g,identity).distance;
    }
    for(let n=0;n<=240;n++){
      if(n%24===0)await new Promise(resolve=>setTimeout(resolve,0));
      pose(5,1,n/24);
      station.updateWorldMatrix(true,true);
      for(const {mesh,handle,patches} of hands){
        local.copy(handle.matrixWorld).invert().multiply(mesh.matrixWorld);
        for(const row of patches){
          let gap=Infinity;
          for(let k=0;k<row.ids.length;k++){
            mesh.getVertexPosition(row.ids[k],v).applyMatrix4(local);
            row.points.setXYZ(k,v.x,v.y,v.z);
            if(Math.abs(v.y)<.048)gap=Math.min(gap,Math.hypot(v.x,v.z)-.026);
          }
          row.min=Math.min(row.min,gap);row.max=Math.max(row.max,gap);
          row.g.computeBoundingBox();
          if(!row.g.boundsTree)row.g.boundsTree=new MeshBVH(row.g);
          else row.g.boundsTree.refit();
        }
        for(const [j,row] of patches.slice(0,4).entries()){
          if(j<3)row.space=Math.min(row.space,distance(row,patches[j+1]));
          row.thumb=Math.min(row.thumb,distance(row,patches[4]));
        }
      }
    }
    const mm=x=>Number.isFinite(x)?+(x*1000).toFixed(3):null;
    return hands.flatMap(({side,patches})=>patches.map(({min,max,space,thumb},i)=>({
      name:side+' '+['index','middle','ring','little','thumb'][i],
      thumbMM:mm(thumb),neighbourMM:mm(space),minMM:mm(min),maxMM:mm(max)
    })));
  });
  console.table(rows);
  if(rows.some(row=>(row.thumbMM!=null&&row.thumbMM<=0)||(row.neighbourMM!=null&&row.neighbourMM<=0)||
    row.minMM==null||row.minMM<0 || row.minMM>.5 || row.maxMM>8))throw Error("Finger outside grip tolerance");
} finally {await browser.close()}
