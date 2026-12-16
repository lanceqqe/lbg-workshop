// Compare clearances of the rear service aisle with a detached copy of
// the walk footprints. The pose, scene and released bundles are untouched.
import {dev,launch,output,json} from './lab.mjs';
const out=await output(),browser=await launch();
try{
 const page=await browser.newPage();await page.routeWebSocket('**/*',()=>{});
 await page.route('**/src/workshop/walk.ts*',async route=>{
   const response=await route.fetch();const code=await response.text();
   await route.fulfill({response,body:code.replace('const obstacles = views.map','const obstacles = window.shopBeds = views.map')});
 });
 await page.goto(dev+'?graphics=off');
 const report=await page.evaluate(async()=>{
   const {PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,walkingFloor,pipeClearance}=await import('/tools/model-qa.ts');
   const {scene,pose}=makeWorkshop(new PerspectiveCamera(49,16/9,.035,45),false,{stills:true});
   pose(9,1,2.92);scene.updateMatrixWorld(true);const clear=pipeClearance(scene);
   const grid=.042,h=102,n=2*h+1,ids=new Int32Array(n*n),allowed=new Int8Array(n*n);
   const id=(x,z)=>Math.round(x/grid)+h+n*(Math.round(z/grid)+h);
   const mask=new Uint8Array(n*n);
   for(let k=0;k<n*n;k++){
     const x=(k%n-h)*grid,z=(Math.floor(k/n)-h)*grid;
     if(Math.hypot(x,z)<3.98&&clear(x,0,z-4))mask[k]=1;
   }
   const orig=structuredClone(shopBeds);
   function run(index,margin,extra){
     for(let i=0;i<orig.length;i++)Object.assign(shopBeds[i],orig[i]);
     for(const i of index){
       const delta=.174-margin;
       shopBeds[i].z+=delta/2;shopBeds[i].d-=delta/2;
     }
     for(let i=11;i<20;i++)if(i%3!==2){
       shopBeds[i].w=extra;shopBeds[i].d=extra;shopBeds[i].r=2.49;
     }
     let used=0,free=0;
     for(let k=0;k<n*n;k++){
       allowed[k]=mask[k]&&walkingFloor((k%n-h)*grid,(Math.floor(k/n)-h)*grid)===0?1:0;
       free+=allowed[k];
     }
     ids[0]=id(-1.2,-2.45);let begin=0,end=1;
     while(begin<end){const k=ids[begin++];for(const a of [k+1,k-1,k+n,k-n])if(allowed[a]){allowed[a]=0;ids[end++]=a}}
     const reachable=i=>ids.subarray(0,end).includes(id(...i));
     return {index,margin,extra,free,connected:end,lathe:reachable([2.6,-.08]),press:reachable([.73,-2.49]),seed:reachable([-1.2,-2.45])};
   }
   const options=[];
   for(const index of [[7],[0],[7,8],[0,7,8,9]])for(const extra of [.246,.226])for(const margin of [.145,.115,.085,.05,0]){
     const result=run(index,margin,extra);options.push(result);if(result.lathe)break;
   }
   return options;
 });
 await json(out+'/options.json',report);console.table(report);
}finally{await browser.close()}
