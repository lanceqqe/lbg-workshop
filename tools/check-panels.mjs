// Recover representative triangles from final batches, not source names
// on groups that may have been flattened. Then pass pointer events through
// the real capture, hover, sound and splash handlers.
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
try{
  const page=await browser.newPage({viewport:{width:1080,height:720},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.routeWebSocket('**/*',()=>{});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const report=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3,Vector2,Triangle,Raycaster}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop,pieces,makeDrag,pickSurface,pieceAt,makeInteraction}=await import('/tools/model-qa.ts');
    const {radial,towerRadius}=await import('/src/workshop/views.ts');
    const camera=new PerspectiveCamera(45,1.5,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,{stills:true});
    const canvas=document.createElement('canvas');
    document.body.replaceChildren(canvas);
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:2';
    pose(7,1,2.92);scene.updateMatrixWorld(true);
    const events=[];
    const drag=makeDrag(scene,camera,canvas,false,{
      grab:(root,p,item)=>events.push('grab '+(item.part?.object.name??item.drive?.node.name)),
      impact:()=>events.push('impact'),contact:()=>events.push('contact'),
      move:()=>events.push('move'),release:()=>events.push('release'),reset:()=>{}
    });
    const hover=makeInteraction(scene);
    scene.userData.rippleRay=()=>events.push('splash');
    scene.userData.touchMode='move';
    const names=['Gallery · cabinet front','Chart · drawer','Sliding parts drawer'];
    const fixed=/^(Gallery · (stop wheel|riser|pipe sleeve|trim)|Cabinet · |Chart · |Switchboard · |Vitrine · (lamp|frame|crown|back)|Maker plate · )/;
    const panel=new Map(),other=new Set(),items=[],carry=new Map(),facets={};
    let n=0;
    for(const root of scene.children){
      if(!/^(station-|central-engine|Pattern stores|Gallery drive |Hall · |Terrace flight )/.test(root.name))continue;
      root.traverseVisible(mesh=>{
        if(!mesh.isMesh||mesh.userData.fluidParticle||!mesh.geometry.attributes.normal)return;
        const g=mesh.geometry;
        items.push(mesh);
        let offset=0;
        for(const part of pieces(mesh)){
          if(part.start!==offset||part.count%3)throw Error('Broken range '+mesh.name);
          offset+=part.count;n++;
          const id=part.mount;
          if(!id)continue;
          if(fixed.test(id.name)){
            if(id.handling!=='fixed')throw Error('Unfixed '+id.name);
            other.add(id);
          }
          if(id.handling==='carry')carry.set(id,id.name);
          if(!names.includes(id.name))continue;
          if(id.handling!=='fixed')throw Error('Movable panel '+id.name);
          facets[id.name]=(facets[id.name]??0)+part.count/3;
          // Last two triangles span the recessed centre of the profiled board.
          if(part.count===102){
            const tri=new Triangle();
            const set=(v,i)=>v.fromBufferAttribute(g.attributes.position,
              g.index?g.index.getX(i):i).applyMatrix4(mesh.matrixWorld);
            const a=part.start+part.count-6;
            set(tri.a,a);set(tri.b,a+1);set(tri.c,a+2);
            const point=tri.getMidpoint(new Vector3()),normal=tri.getNormal(new Vector3());
            panel.set(id,{point,normal,root});
          }
        }
        if(offset!==(g.index?.count??g.attributes.position.count))throw Error('Lost range '+mesh.name);
      });
    }
    const summary=()=>({drag:canvas.dataset.drag,grip:document.documentElement.dataset.grip,
      hint:!document.querySelector('.machine-hint').hidden,events:events.splice(0),loose:+canvas.dataset.loose});
    const tick=(n=1)=>{
      for(let i=0;i<n;i++)drag.tick(1/60,true);
      scene.updateMatrixWorld(true);
      return summary();
    };
    const ray=new Raycaster();
    const counts={},samples={};
    const aim=(point,eye)=>{
      camera.position.copy(eye);camera.lookAt(point);camera.updateMatrixWorld(true);
    };
    window.face=key=>{
      const {point,normal}=samples[key];
      aim(point,point.clone().addScaledVector(normal,.18));
      tick();
    };
    window.tick=tick;
    window.place=([i,x,y,z])=>{
      const angle=(i+.5)*Math.PI/14;
      const world=(x,y,z)=>new Vector3(x,y,z).applyAxisAngle(new Vector3(0,1,0),angle+Math.PI)
        .add(radial(angle,towerRadius-.37,1.92));
      aim(world(x,y,z),world(x,y+.01,1.15));tick();
    };
    tick();
    for(const [id,{point,normal,root}] of panel){
      aim(point,point.clone().addScaledVector(normal,.155));
      ray.setFromCamera(new Vector2(),camera);
      const hit=pickSurface(ray,items);
      if(!hit||pieceAt(hit.object,hit.faceIndex)?.mount!==id)
        throw Error('Panel covered '+id.name+' '+JSON.stringify(point)+' by '+(hit&&pieceAt(hit.object,hit.faceIndex)?.mount?.name));
      counts[id.name]=(counts[id.name]??0)+1;
      samples[id.name]={point,normal};
      const i=root.name.startsWith('station-')?Number(root.name.slice(8))-1:0;
      const reaction=hover.step(camera,i,1/30,0,0);
      if(reaction)throw Error('Hover through '+id.name+' to '+reaction);
      for(const props of [{},{shiftKey:true},{altKey:true},{pointerType:'touch'}]){
        canvas.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,buttons:1,pointerId:97,
          clientX:540,clientY:360,pointerType:'mouse',...props}));
        if(drag.active()||events.length)throw Error('False response '+id.name+' '+events);
      }
    }
    const carryCounts={};
    for(const key of carry.values())carryCounts[key]=(carryCounts[key]??0)+1;
    window.cleanup=()=>drag.dispose();
    return {counts,facets,other:other.size,carryCounts,ranges:n,meshes:items.length};
  });
  assert.deepEqual(report.counts,{'Sliding parts drawer':24,'Gallery · cabinet front':48,'Chart · drawer':60});
  assert(report.other>=100&&report.carryCounts['Store · book']>0&&report.carryCounts['Vitrine · telescope']>0);
  const {mouse,keyboard,touchscreen}=page;
  const tick=n=>page.evaluate(n=>window.tick(n),n);
  for(const name of Object.keys(report.counts)){
    await page.evaluate(name=>window.face(name),name);
    await mouse.move(541,360);await page.waitForTimeout(118);
    const empty=state=>assert(!state.grip&&!state.drag&&!state.hint&&!state.loose&&!state.events.length,JSON.stringify(state));
    empty(await tick(1));
    for(const mode of ['','Shift','Alt','touch']){
      if(mode==='touch')await touchscreen.tap(540,360);
      else {
        if(mode)await keyboard.down(mode);
        await mouse.down();empty(await tick(1));await mouse.up();
        if(mode)await keyboard.up(mode);
      }
      empty(await tick(1));
    }
  }
  const positive=[];
  for(const [key,target,match] of [
    ['Escape',[7,-.28,1.038,.27],/Store · book/],['resize',[7,-.28,.596,.33],/Store · case/],
    ['R',[7,-.28,.596,.33],/Store · case/],['touch',[7,-.28,1.038,.27],/Store · book/],
    // Same wall bay, each independent carrying joint and its shelf.
    ['Escape',[8, .807,.145+.031+.267,.165],/Vitrine · telescope/],
    ['R',[8,.269,.145+.031+.278,.165],/Vitrine · armillary/],
    ['Escape',[8,-.269-.101,.145+.031+.243,.165],/Vitrine · jars/],
    ['Escape',[8,-.807+.102,.145+.031+.227,.165],/Vitrine · coil/],
    ['Escape',[8,-.807,.145+.644+.031+.293,.165],/Vitrine · gauge/],
    ['Escape',[10,-.79-.161*1.67,.734+.217*1.67,-.262+.047*1.67],/wrench/],
    ['Escape',[10,-.79+.061*1.67,.734+.197*1.67,-.262+.053*1.67],/driver/],
  ]){
    await page.evaluate(p=>window.place(p),target);
    if(key==='touch'){
      const cdp=await page.context().newCDPSession(page);
      const send=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:360}]:[]});
      await send('touchStart',540);
      const current=await tick(1);assert.equal(current.drag,'move');
      assert.match(current.events[0],match);
      positive.push([key,current.events[0]]);
      await send('touchMove',640);await send('touchEnd');
      await cdp.detach();await tick(1);await keyboard.press('r');
    }else{
      await mouse.move(540,360);await mouse.down();
      const current=await tick(1);
      assert.equal(current.drag,'move');assert.match(current.events[0],match);
      positive.push([key,current.events[0]]);
      await mouse.move(676,315,{steps:5});
      if(key==='resize'){
        await page.setViewportSize({width:1078,height:720});
        await page.waitForFunction(()=>!document.querySelector('canvas').dataset.drag);
        await page.setViewportSize({width:1080,height:720});
      }else if(key==='Escape')await keyboard.press('Escape');
      else {await mouse.up();assert.equal((await tick(2)).loose,1);await keyboard.press('r');}
      await mouse.up();
    }
    const end=await tick(38);assert(!end.drag&&!end.loose);
  }
  await page.evaluate(()=>window.cleanup());
  assert.deepEqual(errors,[]);
  console.log({...report,positive});
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify({...report,positive,errors},null,2));
}finally{await browser.close()}
