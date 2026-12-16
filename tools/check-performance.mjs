// Fixed-time review of solved poses. Compare local joint motion, world foot locks and repeated seeks.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:'+(process.env.PORT??5173)+'/?graphics=off');
  const results=await page.evaluate(async({fps,seconds})=>{
    const {Vector3,PerspectiveCamera,Quaternion}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {serviceWalk}=await import('/src/workshop/service-walk.ts');
    const {itinerary}=await import('/src/workshop/rounds.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const roles=[1,2,4,5,7,9].map(id=>{
      const station=scene.getObjectByName('station-'+(id+1)),worker=station.getObjectByName('rigged-mechanic');
      const nodes=Object.fromEntries(['pelvis','head','chest',...['l','r'].flatMap(s=>['foot','shin','hand','forearm','upper_arm','thigh'].map(k=>s+'_'+k))].map(k=>[k,worker.getObjectByName(k)]));
      const {out,back}=itinerary(id);
      const stats={},when={},traces=[],locks={},frames=[];
      function measure(key,v,t){
        if(!Number.isFinite(v))throw Error(key+' '+id+' '+t);
        if(stats[key]===undefined||v>stats[key]){stats[key]=v;when[key]=+t.toFixed(3)}
      }
      function sample(){
        station.updateWorldMatrix(true,true);
        const row={};
        for(const [key,n] of Object.entries(nodes)){
          row[key]=worker.worldToLocal(n.getWorldPosition(new Vector3()));
          // Non-uniform scaling of the model shears the world matrix.
          // Measure the rotation chain without decomposing that matrix.
          const rotation=new Quaternion();
          for(let joint=n;joint;joint=joint.parent)rotation.premultiply(joint.quaternion);
          row[key+'Q']=rotation.normalize();
          if(key.endsWith('_foot'))row[key+'W']=n.getWorldPosition(new Vector3());
        }
        row.world=nodes.pelvis.getWorldPosition(new Vector3());
        return row;
      }
      let last,speed;
      return {id,sample,frames,measure,collect(t,k){
        const w=serviceWalk(id,t);
        const r=sample();
        if(k%53===0)frames.push([t,r]);
        if(w.walking>.8)traces.push(r);
        const velocity=r.world.clone();
        if(last){
          velocity.sub(last.world).multiplyScalar(fps);
          if(speed)measure('accel',velocity.distanceTo(speed)*fps,t);
          speed=velocity;
          for(const j of ['head','pelvis','chest'])measure(j,last[j+'Q'].angleTo(r[j+'Q'])*180/Math.PI*fps,t);
        }
        for(const [s,f] of [['l',w.left],['r',w.right]]){
          const foot=r[s+'_footW'];
          if(w.release===1&&f.lift<1e-8&&Math.abs(f.pitch)<1e-8){
            locks[s]??=foot;
            measure('slide',1000*locks[s].distanceTo(foot),t);
          }else locks[s]=null;
          const arm=r[s+'_hand'],elbow=r[s+'_forearm'];
          if(w.release===1)measure('tuck',-sides(s)*arm.x*1000,t);
          if(last){
            for(const [j,label] of [['hand','wrist'],['shin','knee'],['forearm','elbow'],['foot','ankle']]){
              const name=s+'_'+j;
              measure(label,r[name].distanceTo(last[name])*fps,t);
              measure(label+'D',last[name+'Q'].angleTo(r[name+'Q'])*fps*180/Math.PI,t);
            }
          }
        }
        last=r;
      },report(){
        function correlation(fn,gn){
          const center=f=>{const a=traces.map(f),mean=a.reduce((s,v)=>s+v,0)/a.length;return a.map(v=>v-mean)};
          const x=center(fn),y=center(gn);
          return x.reduce((s,v,i)=>s+v*y[i],0)/(Math.hypot(...x)*Math.hypot(...y));
        }
        const round=v=>+v.toFixed(3);
        return {id,route:[out,back].map(a=>[a.a,a.b,a.count,round(a.length),round(a.beats[a.a]),round(a.beats[a.count-a.b])]),
          arms:round(correlation(r=>r.l_hand.z,r=>r.r_hand.z)),legs:['l','r'].map(s=>round(correlation(r=>r[s+'_hand'].z,r=>r[s+'_foot'].z))),
          stats:Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,round(v)])),when};
      }};
    });
    function sides(s){return s==='l'?1:-1}
    for(let i=0;i<seconds*fps;i++){
      pose(5,1,i/fps);
      for(const row of roles)row.collect(i/fps,i);
    }
    for(let i=roles[0].frames.length-1;i>=0;i--){
      const t=roles[0].frames[i][0];pose(5,1,t);
      for(const row of roles){
        const prev=row.frames[i][1],now=row.sample();
        for(const key in now)if(!key.endsWith('Q'))row.measure('seek',1000*prev[key].distanceTo(now[key]),t);
      }
    }
    return roles.map(r=>r.report());
  },{fps:+(process.env.FPS??48),seconds:+(process.env.SECONDS_TO_TEST??58)});
  if(process.argv.includes('--json'))console.log(JSON.stringify(results));
  else{
    console.table(results.map(({id,arms,legs,stats})=>({id,arms,l:legs[0],r:legs[1],...stats})));
    console.table(results.map(({id,when})=>({id,...when})));
    for(const r of results)console.log(r.id,JSON.stringify(r.route));
  }
  if(!process.argv.includes('--baseline'))for(const {id,arms,legs,stats:s} of results){
    assert(s.slide<1 && s.seek<.1,'Contacts or seek '+id);
    assert(arms<-.55 && legs.every(v=>v<-.39),'Arm swing '+id);
  }
}finally{await browser.close()}
