// Run two keyboard jobs at fixed frame intervals. The replacement must
// happen below the window and its support must never pass through it.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const page=await browser.newPage({viewport:{width:960,height:660}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const result=await page.evaluate(async()=>{
    const {makeWorkshop}=await import('/tools/model-qa.ts');
    const {makeLatheJob}=await import('/src/workshop/lathe-job.ts');
    const {makeDrag}=await import('/src/workshop/drag.ts');
    const {PerspectiveCamera,Box3}=await import('/node_modules/.vite/deps/three.js');
    const camera=new PerspectiveCamera(44,innerWidth/innerHeight,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true});
    const canvas=document.createElement('canvas'),actions=document.createElement('div');
    document.body.replaceChildren(canvas,actions);
    const drag=makeDrag(scene,camera,canvas);
    const job=makeLatheJob(scene,camera,canvas,actions,drag);
    const find=s=>scene.getObjectByName('Return · '+s);
    const carrier=find('delivered stock'),socket=find('lifting collar');
    const bounds=new Box3(),foot=new Box3();
    const stage=()=>document.querySelector('.craft-controls').dataset.step;
    let t=0,previous,oldHeight,changes=0,frames=0;
    function run(n){
      for(let i=0;i<n;i++){
        t+=1/30;job.update(1/30,true);pose(9,1,t);job.apply();drag.tick(1/30,true);
        if(carrier.children.length>1)throw Error('Duplicate delivered stock');
        const piece=carrier.children[0];
        if(!piece||stage()!=='send')continue;
        bounds.setFromObject(piece,true);foot.setFromObject(socket,true);
        if(foot.max.y>bounds.min.y+.0001||bounds.min.y-foot.max.y>.008)
          throw Error('Lift out of position at '+[t,bounds.min.y,foot.max.y,carrier.position.y,socket.position.y]);
        if(piece!==previous){
          if(bounds.max.y>1.7)throw Error('Visible exchange inside glass');
          changes++;previous=piece;
        }
        if(Math.abs(oldHeight-carrier.position.y)>.07)throw Error('Abrupt delivery jump');
        oldHeight=carrier.position.y;frames++;
      }
    }
    const key=(type,code='Enter')=>canvas.dispatchEvent(new KeyboardEvent(type,{code,key:code,bubbles:true}));
    const next=()=>{key('keydown');key('keyup');};
    run(4);document.querySelector('.make-part').click();run(25);
    for(let n=0;n<2;n++){
      if(n){next();run(48);}
      next();run(36);next();run(21);key('keydown','Space');run(150);key('keyup','Space');
      next();run(36);
      if(stage()!=='ready')throw Error('Missing preparation step');
      next();run(155);
      if(stage()!=='done'||carrier.position.y!==0)throw Error('Missing final seat');
    }
    job.dispose();drag.dispose();
    return {changes,frames};
  });
  console.log('Deliveries',result);
  assert.equal(result.changes,2);assert(result.frames>225);assert.deepEqual(errors,[]);
}finally{await browser.close();}
