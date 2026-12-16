// Build clearance tables in each station's rotating frame. Red cells mean
// an actual triangle within the requested pipe envelope, not an AABB hit.
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
 const page=await browser.newPage();
 await page.routeWebSocket('**/*',()=>{});
 await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 const table=await page.evaluate(async()=>{
   const {Vector3,PerspectiveCamera,Sphere}=await import('/node_modules/.vite/deps/three.js');
   const {MeshBVH}=await import('/node_modules/three-mesh-bvh/build/index.module.js');
   const {makeWorkshop,onLine}=await import('/tools/model-qa.ts');
   const {scene,pose}=makeWorkshop(new PerspectiveCamera(47,1.6,.035,45),false,{stills:true});
   pose(7,1,2.92);scene.updateMatrixWorld(true);
   const objects=[],sphere=new Sphere();
   for(const root of scene.children){
     if(root.isCamera||root.name.startsWith('placard'))continue;
     root.traverseVisible(n=>{
       if(!n.isMesh||n.isInstancedMesh||!n.geometry.attributes.normal||!n.geometry.drawRange.count||n.material.opacity<.1)return;
       if(n.name.startsWith('Line · ')||n.parent?.name.startsWith('Line · '))return;
       const g=n.geometry;
       if(!g.boundingBox)g.computeBoundingBox();
       const box=g.boundingBox.clone().applyMatrix4(n.matrixWorld);
       let label=n.name;
       for(let q=n.parent;q&&q!==scene;q=q.parent)if(q.name)label=q.name+'/'+label;
       objects.push({label,box,n,g,inv:n.matrixWorld.clone().invert(),tree:null});
     });
   }
   const check=(c,r,filter)=>{
     const near=[];
     for(const e of objects){
       if(e.box.distanceToPoint(c)>r||filter?.(e))continue;
       sphere.center.copy(c);sphere.radius=r;sphere.applyMatrix4(e.inv);
       e.tree??=new MeshBVH(e.g,{indirect:true});
       if(e.tree.intersectsSphere(sphere))near.push(e.label);
     }
     return [...new Set(near)];
   };
   const result={};
   for(const root of scene.children.filter(onLine)){
     if(!root.name.startsWith('station-'))continue;
     const wheel=root.getObjectByName('Flywheel')??root.getObjectByName('Drive · crank');
     const local=root.worldToLocal(wheel.getWorldPosition(new Vector3()));
     const x=local.x,y=local.y;
     const idx=Number(root.name.slice(8));
     const report=result[root.name]={axis:local.toArray(),world:wheel.getWorldPosition(new Vector3()).toArray()};
     const centre=(dx,dy,z)=>root.localToWorld(new Vector3(x+dx,y+dy,z));
     const point=centre(0,0,-.56);
     report.bearing=Math.atan2(point.x,point.z+4)*180/Math.PI;
     report.radius=Math.hypot(point.x,point.z+4);
     const tests=[];
     for(const z of [-.495,-.52,-.54,-.56,-.58,-.60,-.62,-.65,-.68,-.72]){
       const c=centre(0,0,z);
       const crank=check(c,.063);
       const cylinder=[-.346,-.28,-.21].flatMap(offset=>check(centre(0,offset,z),.072));
       const taps=[];
       for(const side of [-1,1]){
         const obstacles=[];
         for(let dy=-.345;dy>.13-y;dy-=.032)obstacles.push(...check(centre(side*.116,dy,z),.035));
         taps.push([...new Set(obstacles)]);
       }
       tests.push({z,crank,cyl:[...new Set(cylinder)],taps});
     }
     report.tests=tests;
   }
   const ring=[];
   for(let i=0;i<360;i++){
     const a=i*Math.PI/180;
     const probe=(r,y)=>new Vector3(r*Math.sin(a),y,r*Math.cos(a)-4);
     const runs=[new Set(),new Set(),new Set()];
     for(let j=0;j<3;j++){
       const [y,from,to]=[[.46,2.16,3.94],[.756,3.97,6.18],[.156,2.25,3.94]][j];
       for(let r=from;r<to;r+=.061)for(const hit of check(probe(r,y),.047))runs[j].add(hit);
     }
     ring.push({bearing:i,hoop:check(probe(2.087,.46),.046),paths:runs.map(s=>[...s])});
   }
   return {result,ring};
 });
 await writeFile(process.argv[2]??'/tmp/workshop-clearances.json',JSON.stringify(table,null,2));
 for(const [k,q] of Object.entries(table.result))console.log(k,q.axis,q.bearing.toFixed(2),q.radius.toFixed(2),
  q.tests.map(s=>s.z+':'+[s.crank,s.cyl,...s.taps].map(g=>g.length?'x':'.').join('')).join(' '));
 for(const kind of [-1,0,1,2]){
    const ranges=[];let run;
    for(const r of table.ring){
      const hit=(kind===-1?r.hoop:r.paths[kind]).length;
      if(!hit&&!run){run=[r.bearing,r.bearing];ranges.push(run)}
      if(!hit)run[1]=r.bearing;else run=null;
    }
    console.log('Free',kind,ranges);
 }
}finally{await browser.close()}
