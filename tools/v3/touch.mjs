import {launch,output,live,station,preview,guest,json,errorsOn} from './lab.mjs';
import {readFile,rename} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out=await output(),points=JSON.parse(await readFile(out+'/points.json','utf8'));
const browser=await launch(),rows=[];
const record=process.env.RECORD==='1';
try{
 for(const [version,url] of [['main',preview],['guest',guest]]){
  const viewport={width:390,height:844};
  const page=await browser.newPage({viewport,hasTouch:true,isMobile:true,deviceScaleFactor:1,
    recordVideo:record?{dir:out,size:viewport}:undefined});
  const errors=errorsOn(page);
  // The optional ring is a witness to the real pointer stream. It is
  // confined to this recording and is never hit-tested or shipped.
  if(record&&process.env.MARKER==='1')await page.addInitScript(()=>{
    let dot,fade;
    for(const kind of ['pointerdown','pointermove','pointerup','pointercancel']){
      addEventListener(kind,e=>{
        if(!e.isTrusted||e.pointerType!=='touch'||!e.isPrimary)return;
        if(!dot){
          dot=document.createElement('div');
          dot.setAttribute('aria-hidden','true');
          dot.style.cssText='pointer-events:none!important;position:fixed;top:-14px;left:-14px;width:28px;height:28px;border-radius:50%;border:2px solid #fcf5cd;background:#fcd58144;box-shadow:0 0 0 2px #2011089c;z-index:2147483647';
          document.body.append(dot);
        }
        if(kind==='pointercancel'||kind==='pointerup'){
          dot.style.transition='opacity .18s';dot.style.opacity='0';clearTimeout(fade);
        }else{
          dot.style.transition='none';dot.style.opacity='1';
          dot.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)';
          clearTimeout(fade);fade=setTimeout(()=>dot.style.opacity='0',4400);
        }
      },{capture:true,passive:true});
    }
  });
  await page.addInitScript(()=>{
    window.events=[];
    for(const type of ['pointerdown','gotpointercapture','pointercancel','lostpointercapture','pointerup']){
      addEventListener(type,e=>events.push({type,id:e.pointerId,source:e.pointerType,tag:e.target?.tagName,at:performance.now()}),true);
    }
  });
  const cdp=await page.context().newCDPSession(page);
  const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y,id:1}]});
  const wait=ms=>page.waitForTimeout(ms);
  const read=()=>page.evaluate(()=>{
    const canvas=document.querySelector('#screen canvas'),hint=document.querySelector('.machine-hint:not([hidden])');
    return {...canvas.dataset,y:scrollY,action:getComputedStyle(document.querySelector('.workshop')).touchAction,
      armed:document.documentElement.dataset.stationHand??null,hint:hint?.textContent??'',captured:events.some(e=>e.type==='gotpointercapture')};
  });
  const log=async (scenario,details)=>{
    rows.push({version,scenario,...details});console.log(version,scenario);
    await json(out+'/gestures.json',{browser:browser.version(),rows,errors});
  };
  const tap=selector=>page.locator(selector).tap({timeout:6000});
  const shot=name=>page.screenshot({path:out+'/'+version+'-'+name+'.jpg',quality:96});
  async function swipe(name,point,label){
    await station(page,name);await wait(150);
    const before=await read();assert(!before.armed&&!before.drag&&before.action!=='none');
    const x=point.x,y=point.y;
    await send('touchStart',x,y);await wait(50);const down=await read();
    for(let i=1;i<=10;i++){await send('touchMove',x,y-i*18);await wait(22)}
    await send('touchEnd');await wait(360);
    const after=await read();await log(name+'-'+label,{before,down,after});
    assert.equal(down.drag,undefined);assert(!after.drag&&!after.armed);
    assert(after.y-before.y>90,'Native pan did not scroll');
    assert.equal(after.jams,'0');
    await station(page,name);await wait(300);
  }
  async function grab(name,mode='turn'){
    await station(page,name);await wait(130);
    for(const p of points[name]){
      await tap('.station-turn');
      if(mode==='move')await tap('.station-remove');
      await wait(45);
      const armed=await read();
      assert.equal(armed.armed,mode);assert.equal(armed.action,'none');
      if(mode==='turn')assert.match(armed.hint,/Отпустите|Release/);
      await page.evaluate(()=>{events.length=0});
      await send('touchStart',p.x,p.y);await wait(94);
      const down=await read();
      if(mode==='move'?down.drag==='move':down.drag==='drive'&&
          (name==='about'?down.drivePart?.startsWith('Gear · '):down.drivePart===p.part)){
        assert.doesNotMatch(down.hint,/Shift|\bR\b/);
        return {p,down,armed};
      }
      await send('touchCancel');await wait(75);
      if((await read()).armed)await tap('.station-turn');
    }
    throw Error('No unoccluded '+name+' '+mode+' grip on '+version);
  }
  const drag=async({p,down},scale=1)=>{
    const arrow=down.hint.match(/[↻↺→↘↓↙←↖↑↗]/u)?.[0]??p.arrow;
    for(let i=1;i<=12;i++){
      const k=scale*i/12,dx=p.x-p.cx,dy=p.y-p.cy;
      let x,y;
      if(/[↻↺]/.test(arrow)){
        const a=(arrow==='↻'?1:-1)*.92*k;
        x=p.cx+dx*Math.cos(a)-dy*Math.sin(a);y=p.cy+dx*Math.sin(a)+dy*Math.cos(a);
      }else{
        const a='→↘↓↙←↖↑↗'.indexOf(arrow)*Math.PI/4;
        x=p.x+83*k*Math.cos(a);y=p.y+83*k*Math.sin(a);
      }
      await send('touchMove',x,y);await wait(22);
    }
    await wait(100);
  };
  try{
    await live(page,url);
    for(const name of ['about','security','team']){
      await swipe(name,points[name][0],'initial');
      const grip=await grab(name);await shot(name+'-down');
      await drag(grip);
      const moved=await read();await shot(name+'-moved');
      await send('touchEnd');await wait(150);
      const released=await read();
      const delta=Number(moved.shaftAngle)-Number(grip.down.shaftAngle);
      const feed=name==='team'?Number(moved.paperFeed)-Number(grip.down.paperFeed):undefined;
      const events=await page.evaluate(()=>window.events);
      await log(name+'-drive',{...grip,moved,released,delta,feed,events});
      assert(Math.abs(delta)>.04,'Shaft did not turn: '+JSON.stringify({moved,grip}));
      if(name==='team'){assert(Math.abs(feed)>.005,'Ink did not advance');assert.match(grip.down.hint,/бумаг|paper/i)}
      assert.equal(moved.y,grip.down.y);assert(moved.captured);
      assert(!released.drag&&!released.armed&&released.action!=='none');
      assert.equal(released.jams,'0');assert.equal(released.loose,'0');
      await swipe(name,grip.p,'next');
    }
    for(const kind of ['cancel','blur','capture','orientation','section']){
      const grip=await grab('team');
      await drag(grip,-.62);
      if(kind==='cancel')await send('touchCancel');
      if(kind==='blur')await page.evaluate(()=>dispatchEvent(new Event('blur')));
      if(kind==='capture')await page.evaluate(()=>{
        const id=events.find(e=>e.type==='gotpointercapture').id;
        const target=[...document.querySelectorAll('*')].find(n=>n.hasPointerCapture(id));
        if(!target)throw Error('Expected captured pointer');
        target.releasePointerCapture(id);
      });
      if(kind==='orientation')await page.setViewportSize({width:844,height:390});
      if(kind==='section')await page.evaluate(()=>location.hash='security');
      if(kind!=='cancel'){await wait(90);await send('touchMove',grip.p.x,grip.p.y);await send('touchEnd')}
      await wait(kind==='cancel'?2850:450);const end=await read();
      await log('abort-'+kind,{end,events:await page.evaluate(()=>window.events)});
      assert(!end.drag&&!end.armed&&end.action!=='none');assert.equal(end.jams,'0');
      if(kind==='orientation'){await page.setViewportSize(viewport);await wait(300)}
      await station(page,'team');
    }
    await tap('.station-turn');await tap('.station-turn');
    assert(!(await read()).armed);
    const hold=await grab('team');
    await wait(1450);const warning=await read();
    await page.waitForFunction(()=>document.querySelector('#screen canvas').dataset.jams==='1',null,{timeout:4400});
    await send('touchEnd');await wait(1040);
    const stopped=await read();await shot('press-stopped');
    assert.equal(stopped.line,'running');assert.equal(stopped.jams,'1');
    assert.match(stopped.hint,/Печатный станок|Letterpress/);
    assert.doesNotMatch(stopped.hint,/Shift|\bR\b/);
    assert.match(stopped.hint,/Восстановить|Restore/);
    await tap('.restore-workshop');await wait(1400);
    const repaired=await read();await shot('repaired');
    assert.equal(repaired.jams,'0');assert.equal(repaired.line,'running');
    await log('hold-repair',{hold,warning,stopped,repaired});
    await station(page,'security');
    const removal=await grab('security','move');
    for(let i=1;i<14;i++){await send('touchMove',removal.p.x+i*5,removal.p.y-i*5);await wait(26)}
    await send('touchEnd');await wait(180);
    const removed=await read();await shot('removed');
    assert(+removed.loose>0);assert.equal(removed.jams,'0');
    await tap('.restore-workshop');await wait(800);
    assert.equal((await read()).loose,'0');
    await log('remove-repair',{removed,restored:await read()});
    await tap('.language [lang=en]');await wait(130);
    const en=await grab('team');await send('touchEnd');
    assert.match(en.down.hint,/Pull paper.*Release/);
    await log('english',{en});
    assert.deepEqual(errors,[]);
  }finally{
    await page.close();
    if(record)await rename(await page.video().path(),out+'/'+version+'-touch.webm');
  }
 }
}finally{await browser.close()}
