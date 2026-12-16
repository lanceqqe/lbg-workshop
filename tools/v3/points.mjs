// Discover candidates from the actual pose and nearest unmasked surface in dev.
// Release checks repeat these locations on both unmodified production bundles.
import {dev,launch,output,errorsOn,live,station,traceSession,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 const errors=errorsOn(page);
 await traceSession(page,{fixed:true});
 await page.route('**/src/workshop/drag.ts*',async r=>{
   const response=await r.fetch(),source=await response.text();
   const key='function hitAt(x, y) {';
   assert(source.includes(key));
   await r.fulfill({response,body:source.replace(key,'window.pick={hitAt,projection}; '+key)});
 });
 await live(page,dev);
 const points={};
 for(const name of ['about','security','team']){
   await station(page,name);
   points[name]=await page.evaluate(async name=>{
     const {camera,scene}=lab;
     const {gripOf}=await import('/tools/model-qa.ts');
     const {Vector3}=await import('/node_modules/.vite/deps/three.js');
     const root=scene.getObjectByName({about:'central-engine',security:'station-7',team:'station-8'}[name]);
     const screen=p=>{p.project(camera);return [(1+p.x)*innerWidth/2,(1-p.y)*innerHeight/2]};
     const locations=[];
     root.traverseVisible(n=>{
       if(name==='team'){
         if(n.name!=='Printer · web out')return;
         const a=n.geometry.attributes.position;
         for(const i of [18,19,17,15,21,23]){
           for(const t of [.5,.35,.65,.2,.8]){
             const j=i-i%2,p=new Vector3().fromBufferAttribute(a,j).lerp(new Vector3().fromBufferAttribute(a,j+1),t);
             const [x,y]=screen(n.localToWorld(p));
             locations.push({x,y,score:Math.abs(x-196)+Math.abs(y-540)});
           }
         }
         return;
       }
       const link=gripOf(n);
       if(!link||link.node!==n||!link.hub.direction||!(name==='about'?n.name.startsWith('Gear · '):n.name==='Test pump · flywheel'))return;
       const [cx,cy]=screen(n.getWorldPosition(new Vector3()));
       if(cx<0||cx>=innerWidth||cy<312||cy>749)return;
       for(const d of [24,31,19,14,38,47])for(let j=0;j<12;j++){
         const a=j*Math.PI/6,x=cx+d*Math.sin(a),y=cy-d*Math.cos(a);
         locations.push({x,y,cx,cy,score:Math.hypot(cx-160,cy-551)+.36*Math.abs(d-29)+2*j});
       }
     });
     const picks=[];
     for(const candidate of locations.sort((a,b)=>a.score-b.score)){
       const {cx,cy}=candidate,x=Math.round(candidate.x),y=Math.round(candidate.y);
       if(x<9||x>381||y<300||y>749||document.elementFromPoint(x,y)?.closest('button,a,.scene-copy,.work-sign,.top-tools'))continue;
       const hit=pick.hitAt(x,y);
       if(!hit?.link||hit.root!==root)continue;
       const link=hit.link,part=link.node.name;
       if(name==='team'?!hit.web:name==='about'?!part.startsWith('Gear · '):part!=='Test pump · flywheel')continue;
       const arrow=pick.projection(link,hit,x,y).arrow;
       const [px,py]=screen(link.node.getWorldPosition(new Vector3()));
       if(picks.some(p=>Math.hypot(p.x-x,p.y-y)<5))continue;
       picks.push({x,y,cx:px,cy:py,part:hit.web?hit.mesh.name:part,arrow,root:root.name});
       if(picks.length>=6)break;
     }
     return picks;
   },name);
   console.log(name,points[name][0]);
   await json(out+'/points.json',points);
   assert.ok(points[name].length,'No visible candidate at '+name);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
