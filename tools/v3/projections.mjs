// Log overflow on both editions and the actual occluders at the historical
// desktop attachment points. The audit coordinates remain untouched.
import {dev,guest,preview,launch,traceSession,live,station,output,json} from './lab.mjs';
const out=await output(),browser=await launch();
try{
 const report=[];
 for(const [edition,origin] of [['guest',guest],['main',preview],['dev',dev]]){
   const page=await browser.newPage({viewport:{width:390,height:844}});
   if(origin===dev){
     await traceSession(page,{fixed:true});
     await page.route('**/src/workshop/drag.ts*',async r=>{
       const res=await r.fetch();
       await r.fulfill({response:res,body:(await res.text()).replace('function hitAt(x, y) {','window.hit=hitAt;function hitAt(x,y){')});
     });
   }
   await live(page,origin,'en');
   for(const [width,height] of [[390,844],[320,568],[1440,900]]){
     await page.setViewportSize({width,height});await page.waitForTimeout(280);
     const data=await page.evaluate(()=>{
       const n=document.querySelector('#about .scene-copy');
       const read=n=>{const {x,y,width,height}=n.getBoundingClientRect();
         return [n.className,n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight,...[x,y,width,height].map(Math.round)]};
       return [read(n),...[...n.querySelectorAll('*')].map(read)];
     });
     report.push({edition,width,height,data});console.log(edition,width,data[0],data.find(a=>a[0]==='actions'));
     if(width===390)await page.screenshot({path:out+'/'+edition+'.jpg',quality:96});
   }
   if(edition==='dev'){
     for(const [id,coords] of [['security',[[1237,555],[994,543],[938,622]]],['work',[[560,571]]],['about',[[968,420]]]]){
       await station(page,id);
       const data=await page.evaluate(coords=>{
         const probe=(x,y)=>{
           const p=hit(x,y);
           return [x,y,p?.root.name,p?.mesh?.name,p?.link?.node.name,p?.part?.kind,p?.part?.mount?.name,document.elementFromPoint(x,y)?.className];
         };
         return coords.map(([x,y])=>{
           const center=probe(x,y),valid=[];
           for(const d of [8,15,24,36,50,70,90,120,150]){
             for(let i=0;i<8;i++){
               const q=probe(x+Math.round(d*Math.cos(i*Math.PI/4)),y+Math.round(d*Math.sin(i*Math.PI/4)));
               if(q[4]||q[5]==='tool')valid.push(q);
             }
             if(valid.length>=14)break;
           }
           return {center,valid};
         });
       },coords);
       console.log(id,JSON.stringify(data.map(d=>d.center)));
       report.push({edition,id,data});
     }
   }
   await json(out+'/report.json',report);await page.close();
 }
}finally{await browser.close()}
