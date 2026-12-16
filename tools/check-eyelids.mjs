// Rasterize the actual deformed sockets and corneal patches in head space.
// The frame must close through the full width of both eyes, including the
// corners. The central line of sight alone can miss an exposed sliver.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const report=await page.evaluate(async()=>{
    const {Vector3,PerspectiveCamera,Matrix4}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {eyesClosed}=await import('/tools/pose-session.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const scale=5000,width=180,height=100;
    const depth=new Float32Array(width*height),surface=new Uint8Array(width*height);
    const coord=new Matrix4(),a=new Vector3(),b=new Vector3(),c=new Vector3();
    function draw(mesh,reference,channel){
      coord.copy(reference).multiply(mesh.matrixWorld);
      const {attributes,index}=mesh.geometry;
      const corners=index.array;
      const p=attributes.position;
      function project(i,tmp){
        mesh.getVertexPosition(i,tmp);
        tmp.applyMatrix4(coord);
        tmp.x=tmp.x*scale+width/2;
        tmp.y=tmp.y*scale+height/2;
      }
      for(let f=0;f<corners.length;f+=3){
        const k=corners[f];
        if(!channel&&(p.getY(k)<1.63||p.getY(k)>1.69||p.getZ(k)<.09))continue;
        project(k,a);project(corners[f+1],b);project(corners[f+2],c);
        const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),x1=Math.min(width-1,Math.floor(Math.max(a.x,b.x,c.x)));
        const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y))),y1=Math.min(height-1,Math.floor(Math.max(a.y,b.y,c.y)));
        if(x0>x1||y0>y1)continue;
        b.sub(a);c.sub(a);
        const area=b.x*c.y-b.y*c.x;
        if(area<1e-8)continue;
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const dx=x-a.x,dy=y-a.y;
          const s=(dx*c.y-dy*c.x)/area,t=(dy*b.x-dx*b.y)/area;
          if(s<0||t<0||s+t>1)continue;
          const z=a.z+b.z*s+c.z*t,i=y*width+x;
          if(z>depth[i]){depth[i]=z;surface[i]=channel}
        }
      }
    }
    const inverse=new Matrix4(),reference=new Matrix4();
    return [1,2,4,5,7,9].map(id=>{
      const bay=scene.getObjectByName('station-'+(id+1));
      const rig=bay.getObjectByName('rigged-mechanic'),head=rig.getObjectByName('head');
      const eyes=['Right eye','Left eye'].map(name=>head.getObjectByName(name));
      let face;
      rig.traverse(m=>{if(m.isSkinnedMesh&&m.material.name==='Skin')face=m});
      let shut=0;
      while(shut<6&&eyesClosed(id,shut)<.999)shut+=1/240;
      if(shut>=6)throw Error('Missing blink for '+id);
      const coverage=[];
      for(const dt of [-.135,-.045,-.02,0,.014,.06,.12,.19,.245]){
        pose(id,1,shut+dt);
        bay.updateMatrixWorld(true);
        inverse.copy(head.matrixWorld).invert();
        coverage.push(eyes.map(eye=>{
          depth.fill(-Infinity);surface.fill(0);
          reference.makeTranslation(-eye.position.x,-eye.position.y,-eye.position.z).multiply(inverse);
          draw(face,reference,0);
          eye.children.forEach((m,i)=>draw(m,reference,i+1));
          return surface.reduce((n,value)=>n+(value>0),0);
        }));
      }
      return {id,shut,coverage};
    });
  });
  console.log(JSON.stringify(report));
  for(const {id,coverage} of report)for(let eye=0;eye<2;eye++){
    const counts=coverage.map(row=>row[eye]);
    assert(counts[0]>1000&&counts.at(-1)>1000,'Eye failed to reopen on '+id);
    assert(counts[3]===0&&counts[4]===0,'Eye still visible on '+id);
  }
}finally{await browser.close()}
