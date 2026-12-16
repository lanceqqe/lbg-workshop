// Walk the release through real controls. Timing windows only contain
// navigation or ordinary input. No screenshots or readback inside a window.
import {output,launch,live,errorsOn,preview,guest,station,json} from './lab.mjs';
import {observeRendering} from '../observe-rendering.mjs';
import assert from 'node:assert/strict';
const out=await output(),browser=await launch();
const stats={browser:browser.version(),windows:[],sessions:[]};
const save=()=>json(out+'/tour.json',stats);
const round=v=>+v.toFixed(2);
try{
 for(const [edition,url] of [['main',preview],['guest',guest]]){
  if(process.env.EDITION&&edition!==process.env.EDITION)continue;
  for(const touch of [false,true]){
   const viewport=touch?{width:390,height:844}:{width:1920,height:1080};
   const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
   const errors=errorsOn(page),wait=ms=>page.waitForTimeout(ms);
   const read=()=>page.evaluate(()=>{
     const c=document.querySelector('#screen canvas'),h=document.documentElement;
     const top=el=>{
       const box=el.getBoundingClientRect(),x=box.x+box.width*.5,y=box.y+box.height*.5;
       return el.contains(document.elementFromPoint(x,y));
     };
     return {walk:h.dataset.walk,mode:h.dataset.stationHand,looking:h.dataset.looking,profile:h.dataset.profile,
       progress:document.querySelector('#screen').dataset.progress,canvas:[c.width,c.height],line:c.dataset.line,jams:c.dataset.jams,
       pan:scrollY,drag:c.dataset.drag,visited:c.dataset.visit,shade:!document.querySelector('.walk-return').hidden,
       hidden:[...document.querySelectorAll('.walk-controls button')].filter(el=>el.checkVisibility()&&!top(el)).map(e=>e.textContent)};
   });
   await page.addInitScript(observeRendering,{allowQueries:false});
   const key=edition+'-'+(touch?'phone':'desktop');
   const snapshot=label=>page.screenshot({path:out+'/'+key+'-'+label+'.jpg',quality:96});
   async function windowOf(label,action){
     const start=await page.evaluate(()=>{record.frames=[];record.sampling=true;return performance.now()});
     await action();
     const frames=await page.evaluate(()=>{record.sampling=false;return record.frames});
     const n=frames.length,d=frames.map(a=>a[0]).sort((a,b)=>b-a);
     assert(n>=8,'No animation '+label+' '+n);
     const summary={key,label,n,fps:round(1000*n/d.reduce((a,b)=>a+b,0)),p95:round(d[Math.floor(n*.05)]),
       worst:round(d[0]),over34:d.filter(t=>t>34).length,over50:d.filter(t=>t>50.5).length,
       links:frames.at(-1)[4]-frames[0][4],calls:Math.max(...frames.map(f=>f[2])),start};
     console.log(key,label,summary.fps,summary.p95,summary.worst,summary.over50,summary.links);
     stats.windows.push(summary);
     await json(out+'/'+key+'-'+label+'.json',frames);
     await save();
   }
   const lang=edition==='guest'?'en':'ru';
   await live(page,url,lang,touch?'contact':'work');await wait(1250);
   const session={key,viewport,lang,states:{},errors};
   stats.sessions.push(session);
   const checkpoint=async(label,walk=true)=>{
     const state=await read();
     session.states[label]=state;await save();
     assert.equal(!!state.walk,walk,key+' '+label);
     assert(!state.mode&&!state.drag&&!state.looking&&!state.shade,key+' '+label+' '+JSON.stringify(state));
     assert.equal(state.profile,'full');assert.equal(state.line,'running');assert.equal(state.jams,'0');
     assert.deepEqual(state.hidden,[]);
     await snapshot(label);await wait(220);
   };
   if(!touch){
     // Both approaches to the pump. The same scroll function drives the
     // scene here as under the wheel. No test-only camera writes.
     for(const [from,to] of [[5,6],[6,7],[7,6],[6,5],[5,6]]){
       const label='pass-'+from+'-'+to+(from===5&&stats.windows.some(w=>w.key===key)?'-again':'');
       await windowOf(label,()=>page.evaluate(({from,to})=>new Promise(done=>{
         const sections=document.querySelectorAll('main section.scene'),a=sections[from].offsetTop,b=sections[to].offsetTop;
         let first;
         function tick(t){
           first??=t;const u=Math.min(1,(t-first)/1950);
           scrollTo(0,a+(b-a)*(.5-.5*Math.cos(u*Math.PI)));
           if(u<1)requestAnimationFrame(tick);else setTimeout(done,970);
         }
         requestAnimationFrame(tick);
       }),{from,to}));
       assert(Math.abs(+(await read()).progress-to)<.01);
     }
     await windowOf('pump',()=>wait(5600));
     await station(page,'contact');await wait(1100);
   }
   const select=selector=>touch?page.locator(selector).tap():page.locator(selector).click();
   await select('.explore');await wait(950);await checkpoint('enter');
   const origin=(await read()).pan;
   if(!touch){
     const hold=async(code,ms)=>{await page.keyboard.down(code);await wait(ms);await page.keyboard.up(code)};
     await windowOf('walk',async()=>{
       await hold('KeyW',1520);await hold('KeyD',970);await hold('KeyS',720);await hold('KeyA',1100);
       await page.mouse.wheel(0,188);await wait(770);
     });
     await checkpoint('aisle');
     await windowOf('turn',async()=>{
       await hold('ArrowLeft',3590);await hold('ArrowRight',3530);
       await page.mouse.move(950,446);await page.mouse.down({button:'right'});
       await page.mouse.move(1180,618,{steps:20});await page.mouse.up({button:'right'});await wait(550);
     });
     await checkpoint('turn');
   }else{
     const cdp=await page.context().newCDPSession(page);
     const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y,id:1}]});
     await windowOf('walk',async()=>{
       for(const index of [0,3,1]){
         const b=await page.locator('.walk-pad button').nth(index).boundingBox();
         await send('touchStart',b.x+b.width/2,b.y+b.height/2);await wait(670);
         await send(index===3?'touchCancel':'touchEnd');await wait(310);
       }
       await send('touchStart',230,400);
       for(let i=0;i<13;i++){await send('touchMove',230-i*10,400+i*5);await wait(22)}
       await send('touchCancel');await wait(410);
     });
     await checkpoint('aisle');
     await page.setViewportSize({width:844,height:390});await wait(650);await checkpoint('rotation');
     for(const i of [1,2,0]){
       await page.locator('.walk-hand button').nth(i).tap();
       assert.equal(await page.locator('.walk-hand button').nth(i).getAttribute('aria-pressed'),'true');
     }
     await page.setViewportSize(viewport);await wait(650);
   }
   assert.equal((await read()).pan,origin);
   await select('.visit-panel');await wait(1000);await checkpoint('panel');
   if(touch)await select('.leave-walk');else await page.keyboard.press('Escape');
   await wait(980);await checkpoint('return',false);
   await select('.explore');await wait(750);await select('.leave-walk');await wait(970);
   await checkpoint('return2',false);
   await station(page,'work');await wait(380);
   await select('.inspect-bench');await wait(1840);await snapshot('inspect');
   await select('.return-bench');await wait(1750);
   assert(await page.locator('.work-sign[data-projected]').isVisible());
   await checkpoint('bench',false);
   const gl=await page.evaluate(()=>{
      const g=document.querySelector('#screen canvas').getContext('webgl2');
      return [g.isContextLost(),g.getError()];
   });
   assert.deepEqual(gl,[false,0]);assert.deepEqual(errors,[]);
   session.complete=true;await save();await page.close();
  }
 }
}finally{await save();await browser.close()}
