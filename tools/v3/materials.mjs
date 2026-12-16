// Check actual deformed triangles and the two opposed winding lays.
import {dev,launch,output,errorsOn,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
try{
 const page=await browser.newPage(),errors=errorsOn(page);
 await page.routeWebSocket('**/*',()=>{});
 await page.goto(dev+'?graphics=off');
 const report=await page.evaluate(async()=>{
   const {Group,Vector3}=await import('/node_modules/.vite/deps/three.js');
   const {makeBenchMechanism,buildCastings}=await import('/tools/model-qa.ts');
   const axes=[new Vector3(),new Vector3(),new Vector3()];
   const room=new Group(),mill=new Group(),mint=new Group(),wind=new Group(); room.add(mill,mint,wind);
   const [rollers,press,winder]=buildCastings(true,()=>[makeBenchMechanism(mill,4,false),
     makeBenchMechanism(mint,1,false),makeBenchMechanism(wind,2,false)]);
   const bars=mill.getObjectByName('Rolling mill').children.filter(c=>c.name==='Mill · heated billet');
   const ram=mint.getObjectByName('Mint · ram');
   const coins=mint.getObjectByName('Medallion press').children.filter(c=>c.name==='Mint · travelling blank');
   const guide=wind.getObjectByName('Winder · traverse');
   const feed=wind.getObjectByName('Winder · continuous lead');
   const result={minUvArea:Infinity,minAxial:Infinity,maxUnitError:0,faces:0,normalFaults:0,front:0,back:0,heat:[],mint:[],lay:[]};
   for(let frame=0;frame<=240;frame++){
     const u=frame/240;
     rollers.setPhase(u);
     for(const bar of bars){
       if(!bar.visible)continue;
       const {index,attributes:{position:p,normal:n,uv}}=bar.geometry;
       for(let i=0;i<index.count;i+=3){
         const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
         if(p.getX(a)!==p.getX(b)||p.getX(a)!==p.getX(c))continue;
         const [A,B,C]=axes;
         A.fromBufferAttribute(p,a);B.fromBufferAttribute(p,b);C.fromBufferAttribute(p,c);
         const face=B.sub(A).cross(C.sub(A)).normalize();
         const area=Math.abs((uv.getX(b)-uv.getX(a))*(uv.getY(c)-uv.getY(a))-
           (uv.getY(b)-uv.getY(a))*(uv.getX(c)-uv.getX(a)))/2;
         result.faces++;result[face.x>0?'front':'back']++;
         result.minUvArea=Math.min(area,result.minUvArea);
         for(const corner of [a,b,c]){
           const normal=A.fromBufferAttribute(n,corner);
           if(face.dot(normal)<.9999)result.normalFaults++;
           result.minAxial=Math.min(result.minAxial,Math.abs(normal.x));
           result.maxUnitError=Math.max(result.maxUnitError,Math.abs(normal.length()-1));
         }
       }
     }
     press.setPhase(u);
     if([0,120,121,172,205,238].includes(frame)){
       const blank=coins[2];
       result.mint.push({u,x:blank.position.x,gap:ram.position.y-.002-blank.position.y-.014,
         raised:blank.children.some(c=>c.isGroup&&c.visible),edge:blank.children.at(-1).visible});
     }
   }
   for(let frame=0;frame<=720;frame++){
     room.userData.airTime=frame/60;
     rollers.setPhase(frame<480?.45:.45+(frame-480)/168);
     if(frame%120===0)result.heat.push({t:frame/60,glow:bars[0].material.emissiveIntensity});
   }
   for(let i=0;i<=480;i++){
     const t=i/240; winder.setPhase(t);
     if(i%12===0)result.lay.push({phase:t,x:guide.position.x,lead:feed.parent.position.x});
   }
   return result;
 });
 await json(out+'/materials.json',report);console.log({...report,lay:report.lay.filter((_,i)=>!(i%5))});
 assert.deepEqual(errors,[]);
 assert(report.faces>5000&&report.front===report.back&&report.minUvArea>.00001&&report.minAxial>.99999&&
   report.maxUnitError<1e-5&&report.normalFaults===0);
 assert(Math.abs(report.mint[1].gap)<1e-6&&!report.mint[1].edge&&report.mint.at(-1).edge);
 assert(report.heat[4].glow<.15&&report.heat.at(-1).glow>.9);
 assert(report.lay.every(r=>Math.abs(r.x-r.lead)<1e-6));
 assert(report.lay[0].x<-.29&&report.lay[20].x>.29&&report.lay[40].x<-.29);
}finally{await browser.close()}
