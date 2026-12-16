// Use the inward faces of the actual merged panes as the independent
// optical bench. Sample the shadow texture at their UVs, then follow each
// ray down into the room and across the physical landing under the wheel.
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
   const {makeWorkshop}=await import('/tools/model-qa.ts');
   const {daylight}=await import('/src/workshop/daylight.ts');
   const {towerCenter}=await import('/src/workshop/views.ts');
   const camera=new PerspectiveCamera(52,16/9,.035,45);
   const {scene,pose}=makeWorkshop(camera,false,{stills:true});
   pose(0,1,2.92);scene.updateMatrixWorld(true);
   const spots=[],hits=[],warm=[],banks=[];
   scene.traverse(n=>{
     if(n.isDirectionalLight&&n.intensity>0)throw Error('Secondary directional source '+n.name);
     if(n.isSpotLight&&n.map)spots.push(n);
     if(n.name.startsWith('Leaded glass ·'))banks.push(n);
     if(n.name.startsWith('Crown lantern '))warm.push(n);
   });
   const light=spots[0];
   if(spots.length!==1||!light.shadow.camera.isOrthographicCamera)throw Error('Map count or projection');
   light.shadow.updateMatrices(light);
   const matrix=light.shadow.matrix,sun=light.getWorldPosition(new Vector3()).sub(light.target.getWorldPosition(new Vector3())).normalize();
   const atlas=light.map.image,aw=atlas.width,ah=atlas.height;
   const map=atlas.getContext('2d').getImageData(0,0,aw,ah).data;
   const source=banks[0].material.map.image,w=source.width,h=source.height;
   const paint=source.getContext('2d').getImageData(0,0,w,h).data;
   const lum=(data,i)=>.27*data[i]+.61*data[i+1]+.12*data[i+2];
   const mapped=q=>lum(map,(Math.floor((1-q.y)*ah)*aw+Math.floor(q.x*aw))*4);
   const ray=p=>p.clone().applyMatrix4(matrix);
   let drift=0,panes=0,blank=0,transmitting=0;
   for(const mesh of banks){
     const {position,uv}=mesh.geometry.attributes;
     // Each pane comes from BoxGeometry. Its four -Z vertices survive
     // the merge, including the correction to the handedness of U.
     for(let j=20;j<position.count;j+=24){
       panes++;
       const pc=[];
       for(let k=j;k<j+4;k++){
         const u=uv.getX(k),v=uv.getY(k);
         pc[u+2*(1-v)]=mesh.localToWorld(new Vector3().fromBufferAttribute(position,k));
       }
       const p=pc[0].clone().lerp(pc[3],.5),normal=p.clone().sub(towerCenter).setY(0).normalize();
       const incident=normal.dot(sun);
       if(incident<=0)continue;
       let n=0,y1=0,x1=0,x2=0,y2=0,xy=0,wall=0,peak=0;
       for(let row=1;row<40;row++)for(let col=1;col<36;col++){
         const u=col/36,v=row/40;
         const here=pc[0].clone().lerp(pc[1],u).lerp(pc[2].clone().lerp(pc[3],u),v);
         const q=ray(here),s=mapped(q);
         const centre=ray(here.clone().addScaledVector(sun,-1.44));
         const floor=ray(here.clone().addScaledVector(sun,-here.y/sun.y));
         drift=Math.max(drift,Math.hypot((q.x-floor.x)*aw,(q.y-floor.y)*ah),Math.hypot((q.x-centre.x)*aw,(q.y-centre.y)*ah));
         // Estimate the colour at the scale of the physical diffuser from
         // the original glass. No dependence on projected atlas coordinates.
         let ref=0;
         const x=Math.floor(w*u),y=Math.floor(h*v);
         for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)
           ref+=Math.max(0,lum(paint,4*((y+a*3)*w+x+b*3))-23)/9;
         x1+=ref;y1+=s;xy+=ref*s;x2+=ref*ref;y2+=s*s;n++;
         if(v<.15&&(u<.17||u>.83)){blank++;wall=Math.max(wall,s);}
         if(s>30)transmitting++;
         peak=Math.max(peak,s);
       }
       const correlation=(xy-x1*y1/n)/Math.sqrt((x2-x1*x1/n)*(y2-y1*y1/n));
       hits.push({bearing:Math.atan2(normal.x,normal.z)*180/Math.PI,cosine:incident,wall,peak,correlation,samples:n});
     }
   }
   const sky=scene.getObjectByName('Sky · clearing after rain');
   const material=sky.material,uniforms=material.uniforms;
   const t1=uniforms.clock.value,original=sky.matrixWorld.clone();
   pose(6,1,27.92);scene.updateMatrixWorld(true);
   const opening=ray(towerCenter.clone().setY(daylight.roof));
   const footprint=towerCenter.clone().setY(daylight.roof).addScaledVector(sun,-daylight.roof/sun.y);
   return {panes,lit:hits.length,spots:spots.length,lanterns:warm.length,atlas:[aw,ah],direction:sun.toArray(),
     bearing:(Math.atan2(sun.x,sun.z)*180/Math.PI+360)%360,elevation:Math.asin(sun.y)*180/Math.PI,
     driftPx:drift,wallSamples:blank,brightSamples:transmitting,hits,
     same:uniforms.sun.value.distanceTo(sun),fixed:original.equals(sky.matrixWorld),wind:uniforms.wind.value.toArray(),
     interval:uniforms.clock.value-t1,roof:mapped(opening),footprint:footprint.toArray(),roofRun:footprint.distanceTo(towerCenter)};
 });
 if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2));
 const {hits,...summary}=report;console.log(summary);
 for(const row of hits)console.log(row.bearing.toFixed(1),row.cosine.toFixed(3),row.peak.toFixed(2),row.wall.toFixed(2),row.correlation.toFixed(3));
 assert.equal(report.panes,28);assert.equal(report.lit,14);assert.equal(report.lanterns,3);
 assert(report.same<1e-7&&report.fixed&&Math.abs(report.interval-25)<1e-6&&report.driftPx<1e-5);
 assert(report.roof>240&&report.roofRun>12.6&&report.brightSamples>4000);
 assert(hits.every(row=>row.wall<4&&row.peak>10&&row.correlation>.62));
}finally{await browser.close()}
