// Verify a contiguous, visible 44 × 44 CSS square around the painted centre.
// The border of each button remains its true pointer boundary.
import assert from 'node:assert/strict';
import {preview,guest,launch,output,errorsOn,live,station,json} from './lab.mjs';
const out=await output(),browser=await launch();
const rows=[],issues=[],clicks=[];
try{
 for(const [edition,base] of [['main',preview],['guest',guest]])for(const language of ['ru','en']){
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
  const errors=errorsOn(page);
  // Verify real clicks. Prevent only outbound navigation. Nothing leaves localhost.
  await page.addInitScript(()=>{
    window.taps=[];
    addEventListener('click',e=>{
      const button=e.target.closest('a,button');
      if(!button)return;
      if(button.href?.startsWith('https:'))e.preventDefault();
      taps.push({cls:button.className,href:button.getAttribute('href'),trusted:e.isTrusted});
    },true);
  });
  await live(page,base,language);
  for(const [width,height] of [[320,568],[390,844],[844,390],[568,320],[768,1024],[475,820],[476,820],[650,820],[890,1100],[891,1100]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(170);
    for(const name of ['about','capabilities','work','contact']){
      await station(page,name);await page.waitForTimeout(105);
      const row=await page.evaluate(name=>{
        const q=s=>document.querySelector(s);
        const rect=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
        const items=[];
        const selector='#'+name+' .scene-copy :is(button,a),.station-controls button,.top-tools :is(a,button)';
        for(const b of document.querySelectorAll(selector)){
          if(!b.checkVisibility()||b.disabled)continue;
          const [x,y,w,h]=rect(b),cx=x+w/2,cy=y+h/2;
          let misses=0;
          for(let i=-21.5;i<22;i++)for(let j=-21.5;j<22;j++){
            if(!b.contains(document.elementFromPoint(cx+i,cy+j)))misses++;
          }
          b.focus({preventScroll:true});
          items.push({target:b.className||b.lang,box:[x,y,w,h],misses,focus:document.activeElement===b,
            clipped:x<-.1||y<-.1||x+w>innerWidth+.1||y+h>innerHeight+.1});
        }
        const text=q('#'+name+' .scene-copy :is(.scene-list,.intro)');
        const list=text&&[...text.querySelectorAll('li')].map(n=>{
          const range=document.createRange();range.selectNodeContents(n);
          const lines=[...range.getClientRects()];
          return {name:n.textContent,rect:rect(n),lines:lines.map(r=>[r.left,r.top,r.width,r.height]),
            overflow:n.scrollWidth>n.clientWidth+1||lines.some(r=>r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)};
        });
        const end=q('.end-actions:not([hidden])'),blast=q('.blast-controls');
        let gap=null;
        if(end&&blast?.checkVisibility()){
          const a=end.getBoundingClientRect(),b=blast.getBoundingClientRect();
          gap=Math.max(a.top-b.bottom,b.top-a.bottom,a.left-b.right,b.left-a.right);
        }
        return {items,gap,list,box:text&&rect(text),duplicates:document.querySelectorAll('#about .action,.inspect-bench,.audio-switch').length};
      },name);
      const key=[edition,language,width,height,name];
      rows.push({key,...row});
      for(const item of row.items)if(item.misses||!item.focus||item.clipped||item.box[2]<43.99||item.box[3]<43.99)issues.push({key,item});
      if(row.duplicates!==3||row.gap!=null&&row.gap<8||row.list?.some(x=>x.overflow))issues.push({key,gap:row.gap,list:row.list});
      if([320,390,844,568].includes(width)){
        await page.evaluate(()=>document.activeElement.blur());
        await page.screenshot({path:out+'/'+key.join('-')+'.jpg',quality:95});
        if(name==='work'){
          await page.locator('.inspect-bench').tap();
          await page.locator('.return-bench').waitFor();await page.waitForTimeout(1430);
          await page.locator('.return-bench').tap();await station(page,'work');await page.waitForTimeout(480);
        }
        if(name==='contact'&&edition==='main')await page.locator('#contact .action').tap();
        if(name==='about'){
          const button=page.locator('.audio-switch');
          assert.equal(await button.getAttribute('aria-pressed'),'false');
          await button.tap();await page.waitForFunction(()=>document.querySelector('.audio-switch').getAttribute('aria-pressed')==='true');
          await button.tap();await page.waitForFunction(()=>document.querySelector('.audio-switch').getAttribute('aria-pressed')==='false');
          await page.locator('#about .action').tap();await station(page,edition==='main'?'work':'contact');
        }
      }
    }
    await json(out+'/grid.json',{rows,issues,clicks,errors});
    console.log(edition,language,width,height,issues.length);
  }
  const tapped=await page.evaluate(()=>taps);
  assert(tapped.every(t=>t.trusted));
  if(edition==='main')assert(tapped.some(t=>t.href==='https://t.me/veter66'));
  if(edition==='guest')assert(!tapped.some(t=>t.href?.startsWith('https:')));
  clicks.push({edition,language,tapped});
  assert.deepEqual(errors,[]);await page.close();
 }
 await json(out+'/grid.json',{rows,issues,clicks});
 console.log('elements',rows.flatMap(r=>r.items).length,'minimum gap',Math.min(...rows.filter(r=>r.gap!==null).map(r=>r.gap)),'issues',issues.length);
 if(issues.length)console.log(JSON.stringify(issues.slice(0,8)));
 assert.equal(issues.length,0);
}finally{await browser.close()}
