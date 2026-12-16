// DEV_URL points to Vite. Run the real solver and render its recordings
// through the production master graph with a sample-accurate test clock.
// --all runs every removable unit, grouped assembly and dependent payload.
// IMPACT_LOG / INVENTORY_LOG optionally save JSON. IMPACT_PCM is 44.1 kHz s16le mono.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
async function run(from,limit,all){
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
  try{
    const page=await browser.newPage();
    await page.routeWebSocket('**/*',()=>{});
    await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
    page.on('console',msg=>{if(msg.text().startsWith('Inventory'))console.log(msg.text())});
    const results=await page.evaluate(async ({listen,all,from,limit})=>{
      const {Vector3,PerspectiveCamera,Group,Mesh,CylinderGeometry}=await import('/node_modules/.vite/deps/three.js');
      const {makeWorkshop,pieces,liftPart,makeThrowWorld}=await import('/tools/model-qa.ts');
      const {createRecordingPlayer}=await import('/src/site/recording-player.ts');
      const {makeHandlingSound}=await import('/src/site/handling-sound.ts');
      const {impactStrength}=await import('/src/workshop/sound-events.ts');
      const {default:clips}=await import('/src/site/sounds/clips.json');
      const camera=new PerspectiveCamera();
      const {scene,pose}=makeWorkshop(camera,false,{stills:true});
      scene.updateMatrixWorld(true);
      const meshes=[],parts={};
      scene.traverse(m=>{if(m.isMesh&&m.geometry.attributes.normal)meshes.push(m)});
      for(const m of meshes)for(const span of pieces(m)){
        const role=span.tool??span.acoustic;
        if(!['wrench','book','screw'].includes(role)||parts[role])continue;
        let root=m;
        while(root.parent!==scene)root=root.parent;
        parts[role]=liftPart(scene,root,meshes,m,span);
      }
      const object=new Group();object.name='Gear · test rim';
      object.add(new Mesh(new CylinderGeometry(.37,.37,.08,36)));
      parts.rim={object,half:new Vector3(.37,.04,.37),restore(){}};
      const tower=scene.getObjectByName('central-engine');
      const gear=tower.getObjectByName('Gear · 14')??tower.getObjectByName('Gear · 19');
      const tooth=gear.getObjectByProperty('isMesh',true);
      parts.wheel=liftPart(scene,tower,meshes,tooth,pieces(tooth)[0],gear);
      const rate=44100;let ctx=new OfflineAudioContext(2,rate*45,rate);
      let now=0,loaded=0;
      const decode=ctx.decodeAudioData.bind(ctx),decoded=new Map(),urls=new WeakMap();
      // Reuse decoded files across bounded offline renders.
      const request=window.fetch,cache=new Map();
      window.fetch=async(url,opts)=>{
        if(!String(url).includes('/sounds/'))return request(url,opts);
        const key=new URL(url,location.href).pathname;
        if(cache.has(key))return {ok:true,arrayBuffer:async()=>cache.get(key)};
        return request(url,opts);
      };
      const read=Response.prototype.arrayBuffer;
      Response.prototype.arrayBuffer=async function(){
        const bytes=await read.call(this);urls.set(bytes,this.url);cache.set(new URL(this.url).pathname,bytes);return bytes;
      };
      // Same player, buffers, filter envelopes, stereo panner and limiter.
      window.AudioContext=class{
        constructor(){return new Proxy(ctx,{get(target,key){
          if(key==='currentTime')return now;
          if(key==='state')return 'running';
          if(key==='resume'||key==='close')return async()=>{};
          if(key==='decodeAudioData')return async bytes=>{const k=urls.get(bytes);if(!decoded.has(k))decoded.set(k,await decode(bytes));loaded++;return decoded.get(k)};
          if(key==='createBufferSource')return ()=>{
            const node=ctx.createBufferSource(),start=node.start.bind(node);
            node.start=(_,offset,duration)=>start(now,offset,duration);
            return node;
          };
          const value=target[key];
          return typeof value==='function'?value.bind(target):value;
        }})}
      };
      const player=createRecordingPlayer(()=>{});
      player.available(true);player.volume(1);await player.toggle();
      const files=new Set(Object.values(clips).map(c=>c[0]));
      for(let i=0;i<500&&loaded<files.size;i++)await new Promise(r=>setTimeout(r,20));
      if(loaded!==files.size)throw Error('Recordings missing '+loaded);
      let row;
      const sound=makeHandlingSound({...player,play:(key,...args)=>{
        row.clips.push(key);return player.play(key,...args);
      }},(...keys)=>keys[0],()=>0,()=>2,()=>false);
      const shelf={link:{detached:true},position:new Vector3(-2.6,.94,-4),half:new Vector3(.58,.06,.58),angle:0};
      const physics=makeThrowWorld([],()=>{},()=>{},()=>[shelf],(part,surface,v,pt,hit)=>{
        row.contacts.push({surface,v,h:hit.height,slip:hit.slip,edge:hit.edge,impulse:hit.impulse,
          strength:impactStrength(v,hit),t:now-row.start});
        sound.contact(part,surface,v,pt,hit);
      });
      const rows=[];
      function drop(id,h,role='wrench',surface='stone',velocity=new Vector3(),spin=new Vector3()){
        row={id,h,role,start:.25+rows.length*2.5,clips:[],contacts:[]};rows.push(row);
        const part=parts[role],{object,half}=part;
        const metal=surface==='metal',wood=surface==='wood';
        shelf.link.detached=!wood;
        const thin=Math.min(...half.toArray());
        object.quaternion.identity();
        if(half.z===thin)object.rotation.x=Math.PI/2;
        else if(half.x===thin)object.rotation.z=Math.PI/2;
        if(id==='many'&&half.z>half.x)object.rotateOnWorldAxis(new Vector3(0,1,0),Math.PI/2);
        if(id==='edge'||id==='roll')object.rotateOnWorldAxis(new Vector3(1,0,0),Math.PI/2);
        const n=new Vector3(0,1,0).applyQuaternion(object.quaternion.clone().invert());
        const extent=half.dot(new Vector3(...n.toArray().map(Math.abs)));
        object.position.set(metal?0:-2.6,(metal?5.88:wood?1:0)+h+extent,-4);
        // Overlap two adjacent terrace slabs along their shared radius.
        if(id==='seam')object.position.set(0,.61+h+extent,1);
        const batch=[part];
        if(id==='many')for(let i=0;i<6;i++){
          const extra={...part,object:object.clone()};
          extra.object.position.z+=(i%2?1:-1)*(.18+.18*Math.floor(i/2));batch.push(extra);
        }
        for(const p of batch)physics.toss(p,velocity,spin);
        for(let k=0;k<205;k++){
          now=row.start+k/90;
          if(id==='shelf'&&k===90)shelf.link.detached=true;
          physics.tick(1/90);sound.tick(1/90);
        }
        for(const p of batch)physics.stop(p);
      }
      if(!all||!from){
        drop('cold',.3);
        for(let i=0;i<300&&!physics.ready();i++)await new Promise(r=>setTimeout(r,15));
        if(!physics.ready())throw Error('Rapier not loaded');
        for(const h of [.05,.3,1,3])drop('flat '+h,h);
        drop('wood',.05,'wrench','wood');drop('metal',1,'wrench','metal');
        drop('book',1,'book');drop('screw',1,'screw');drop('wheel',1,'wheel');
        drop('edge',1);drop('oblique',.3,'wrench','stone',new Vector3(0,0,3));
        drop('down',.3,'wrench','stone',new Vector3(0,-5,0));
        drop('roll',.008,'rim','stone',new Vector3(1,0,0),new Vector3(0,0,-2.7));
        drop('shelf',.05,'wrench','wood');drop('many',3);drop('seam',.3);
      }
      physics.dispose();
      const mix=rows.length?await ctx.startRendering():null;
      for(const r of rows){
        let peak=0;
        for(let c=0;c<2;c++){
          const data=mix.getChannelData(c);
          for(let i=Math.floor(r.start*rate);i<(r.start+2.45)*rate;i++)peak=Math.max(peak,Math.abs(data[i]));
        }
        r.peak=peak;r.db=peak?20*Math.log10(peak):null;
      }
      // Restore all masked parts from the listening test so their cutouts
      // cannot affect the inventory. Include Shift+Alt subparts and entire hubs.
      const inventory=[];let total=0;
      if(all){
        const {makeDrag,removable,removalUnit,captiveFeed}=await import('/src/workshop/drag.ts');
        const {isMachine,mountings}=await import('/tools/model-qa.ts');
        const room=scene;
        for(const part of Object.values(parts))part.restore();
        pose(0,1,1);room.updateMatrixWorld(true);
        const drag=makeDrag(room,camera,document.createElement('canvas'),false);
        const roots=room.children.filter(r=>isMachine(r)||['Pattern stores and steam manifold','Optics stand'].includes(r.name));
        const hardware=mountings(room,roots);
        const cases=[],seen=new Set();
        for(const root of roots){
          const objects=[];
          root.traverseVisible(mesh=>{
            const m=mesh.material;
            if(!mesh.isMesh||!mesh.geometry.attributes.normal||mesh.userData.fluidParticle)return;
            if(!Array.isArray(m)&&(!m.visible||m.opacity<.045||m.isSpriteMaterial||m.transparent&&m.isMeshBasicMaterial&&!m.depthWrite))return;
            objects.push(mesh);
          });
          for(const mesh of objects){
            if(captiveFeed(mesh))continue;
            for(const piece of pieces(mesh)){
              if(!removable(root,mesh,piece))continue;
              const unit=removalUnit(mesh);
              for(const assembly of unit?[unit,null]:[null]){
                const key=assembly??piece.unit??piece;
                if(seen.has(key))continue;
                seen.add(key);
                cases.push({root,objects,mesh,piece,assembly});
              }
            }
          }
        }
        total=cases.length;console.log('Inventory candidates',total);
        const heights=[.05,.3,1,3],played=new Map();
        // Cache identical rendered first hits, never physics measurements.
        let sample;
        const sounds=makeHandlingSound({audible:()=>true,time:()=>0,play:(...args)=>sample.push(args)},
          (...keys)=>keys[0],()=>0,()=>2,()=>false);
        const world=makeThrowWorld([],()=>{},()=>{},()=>[],(part,surface,v,pt,hit)=>{
          if(row.v)return;
          Object.assign(row,{surface,v,height:hit.height,strength:impactStrength(v,hit),impulse:hit.impulse});
          sounds.contact(part,surface,v,pt,hit);
        },'floor');
        world.warm();
        for(let i=0;i<500&&!world.ready();i++)await new Promise(r=>setTimeout(r,10));
        if(!world.ready())throw Error('Rapier unavailable for inventory');
        const dependents=new Set();
        function test(part,source){
          const {object,half}=part;
          const axis=half.toArray().indexOf(Math.min(...half.toArray()));
          object.quaternion.identity();
          if(axis===0)object.rotation.z=Math.PI/2;
          if(axis===2)object.rotation.x=Math.PI/2;
          const base=half.getComponent(axis);
          const clearance=base>.002?base:Math.max(.006,base);
          const orientation=object.quaternion.clone();
          const id=inventory.length/4+1;
          for(const h of heights){
            row={id,root:part.root.name,name:object.name,role:part.acoustic??part.kind,source,h};
            // The previous solve may have turned the part on its first contact.
            object.quaternion.copy(orientation);
            object.position.set(-2.65,clearance+h,-4);
            sample=[];
            world.toss(part,new Vector3(),new Vector3());
            for(let i=0;i<133&&!row.v;i++)world.tick(1/90);
            world.stop(part);
            sounds.tick(1/60);sounds.clear();
            row.clips=sample.map(a=>a[0]);
            const key=JSON.stringify(sample);
            if(!played.has(key))played.set(key,{sample,rows:[]});
            played.get(key).rows.push(row);
            inventory.push(row);
          }
        }
        for(const [index,{root,objects,mesh,piece,assembly}] of cases.entries()){
          if(index<from||index>=from+limit)continue;
          if(index%100===0){
            console.log('Inventory progress',index);
            await new Promise(r=>setTimeout(r,1));
          }
          const part=liftPart(room,root,objects,mesh,piece,assembly);
          if(!part)continue;
          if(root.name==='central-engine'||part.half.length()<1.56){
            const free=hardware.detach(part);
            test(part,assembly?'hub':'piece');
            for(const item of free){
              const key=item.mounts.values().next().value;
              if(!dependents.has(key)){test(item,'support loss');dependents.add(key)}
              item.restore();
            }
          }
          part.restore();
        }
        world.dispose();drag.dispose();
        console.log('Inventory results',inventory.length,'unique audio renders',played.size);
        const renders=[...played.values()];
        for(let i=0;i<renders.length;i+=64){
          const batch=renders.slice(i,i+64),period=1.6;
          now=0;loaded=0;
          ctx=new OfflineAudioContext(2,Math.ceil(rate*(period*batch.length+.25)),rate);
          const mixer=createRecordingPlayer(()=>{});
          mixer.available(true);mixer.volume(1);await mixer.toggle();
          for(let tries=0;tries<500&&loaded<files.size;tries++)await new Promise(r=>setTimeout(r,10));
          if(loaded!==files.size)throw Error("Inventory buffers missing");
          for(const [j,entry] of batch.entries()){
            now=.2+j*period;
            for(const args of entry.sample)mixer.play(...args);
          }
          const data=await ctx.startRendering();
          for(const [j,entry] of batch.entries()){
            let peak=0;
            const start=Math.round((.2+j*period)*rate);
            for(let c=0;c<2;c++){
              const a=data.getChannelData(c);
              for(let k=start;k<start+period*rate;k++)peak=Math.max(peak,Math.abs(a[k]));
            }
            for(const r of entry.rows)r.db=peak?20*Math.log10(peak):null;
          }
          mixer.dispose();
        }
      }
      return {rows,inventory,total,pcm:listen?Array.from(mix.getChannelData(0).slice(0,rate*rows.length*2.5),x=>Math.round(x*32767)):null};
    },{listen:!!process.env.IMPACT_PCM&&from===0,all,from,limit});
    return results;
  }finally{await browser.close()}
}
const all=process.argv.includes('--all'),limit=Number(process.env.COUNT??240);
const from=Number(process.env.FROM??0);
const {rows,pcm,inventory,total}=await run(from,limit,all);
if(all&&!process.env.COUNT)for(let i=from+limit;i<total;i+=limit){
  const next=await run(i,limit,true);
  assert.equal(next.total,total);
  const offset=inventory.length/4;
  for(const row of next.inventory)inventory.push({...row,id:row.id+offset});
}
if(inventory.length){
  if(process.env.INVENTORY_LOG)await writeFile(process.env.INVENTORY_LOG,JSON.stringify(inventory));
  const bad=inventory.filter((r,i)=>!r.v||Math.abs(r.height-r.h)>.04||r.surface!=='stone'||r.role!=='silent'&&!r.clips.length||
    i%4&&r.strength<=inventory[i-1].strength||r.role!=='silent'&&(!Number.isFinite(r.db)||r.db>=0));
  console.log('Inventory',inventory.length/4,'objects, failures',bad.length,bad.slice(0,3));
  assert.equal(bad.length,0);
}
if(pcm)await writeFile(process.env.IMPACT_PCM,Buffer.from(Int16Array.from(pcm).buffer));
if(process.env.IMPACT_LOG)await writeFile(process.env.IMPACT_LOG,JSON.stringify(rows,null,2));
for(const r of rows)console.log(r.id,r.contacts.map(c=>[c.surface,...[c.h,c.v,c.strength,c.edge,c.slip].map(x=>x.toFixed(2))].join('/')).join(' '),r.clips.join(','),r.db?.toFixed(1),'dBFS');
if(rows.length){
  const flat=rows.slice(1,5);
  for(const [i,r] of flat.entries()){
    const c=r.contacts[0];
    assert.equal(c.surface,'stone');
    assert(Math.abs(c.h-r.h)<.04);
    assert(Math.abs(c.v-Math.sqrt(19.62*r.h))<.59);
    assert(c.strength<1&&r.peak>0);
    if(i)assert(c.strength>flat[i-1].contacts[0].strength&&r.db>flat[i-1].db);
  }
  const get=id=>rows.find(r=>r.id===id);
  assert(get('cold').peak>0&&get('flat 3').contacts.length>1);
  assert.equal(get('wood').contacts[0].surface,'wood');
  assert.equal(get('metal').contacts[0].surface,'metal');
  assert(get('down').contacts[0].v>5&&get('oblique').contacts[0].slip>2);
  const seam=get('seam').contacts;
  assert(seam[0]?.surface==='stone'&&seam.filter(c=>c.t-seam[0].t<.035).length===1);
  assert(get('roll').contacts.length<=2);
  assert(get('shelf').contacts.some(c=>c.surface==='stone'&&Math.abs(c.h-1)<.05));
  assert(get('many').contacts.length>=7&&rows.every(r=>r.peak<.97));
}
