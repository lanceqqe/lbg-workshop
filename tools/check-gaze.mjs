// Measure gaze, convergence and the motion of the *posed* head and brow
// roots. Aim must survive worker scaling, neck compensation and QC stops.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const {FPS='30',LENGTH='61',SHIFT='0',PORT='5173'}=process.env;
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:'+PORT+'/?graphics=off');
  const results=await page.evaluate(async({fps,length,seed})=>{
    const {Vector3,PerspectiveCamera,MathUtils}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {startShift}=await import('/tools/pose-session.ts');
    startShift(seed);
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const rows=[1,2,4,5,7,9].map(id=>{
      const station=scene.getObjectByName('station-'+(id+1)),worker=station.getObjectByName('rigged-mechanic');
      const head=worker.getObjectByName('head'), eyes=['Left eye','Right eye'].map(n=>head.getObjectByName(n));
      const focus=station.getObjectByName(id===5?'Fitter fixation':'Operator fixation');
      const detail=head.getObjectByName('Brows and lashes');
      let skin;
      worker.traverse(o=>{if(o.isSkinnedMesh&&o.material.name==='Skin')skin=o});
      if(!detail||detail.morphTargetInfluences!==skin.morphTargetInfluences)throw Error('Detached lashes on '+id);
      return {id,head,eyes,focus,w:skin.morphTargetInfluences,last:new Float64Array(skin.morphTargetInfluences.length),
        prev:eyes.map(()=>new Vector3()),axes:[new Vector3(),new Vector3(),new Vector3()],peaks:{},at:{}};
    });
    const v=new Vector3(),a=new Vector3(),d=new Vector3();
    const deg=MathUtils.radToDeg;
    for(let n=0;n<=fps*length;n++){
      const t=n/fps;
      pose(5,1,t);
      for(const {head,eyes,focus,prev,w,last,axes,peaks,at} of rows){
        function add(k,value,min=false){
          if(!Number.isFinite(value))throw Error('Invalid '+k+' at '+t);
          if(!(k in peaks)||(min?peaks[k]>value:peaks[k]<value)){peaks[k]=value;at[k]=t;}
        }
        // Nonuniform stature followed by a turn makes the world matrix
        // slightly sheared. Measure the physical axes instead of extracting
        // a nonunit quaternion and mistaking its length for an angle.
        head.updateWorldMatrix(true,false);
        for(let i=0;i<3;i++){
          v.setFromMatrixColumn(head.matrixWorld,i).normalize();
          if(n)add('neckSpeed',deg(v.angleTo(axes[i]))*fps);
          axes[i].copy(v);
        }
        for(let i=0;i<2;i++){
          const e=eyes[i];
          v.set(0,0,1).applyQuaternion(e.quaternion);
          add('excursion',deg(Math.acos(MathUtils.clamp(v.z,-1,1))));
          if(n)add('eyeSpeed',deg(prev[i].angleTo(v))*fps);
          prev[i].copy(v);
          e.getWorldDirection(a);focus.getWorldPosition(d).sub(e.getWorldPosition(v));
          add('aimError',deg(a.angleTo(d)));
          add('distance',d.length(),true);
        }
        add('convergence',deg(prev[0].angleTo(prev[1])));
        for(let k=w.length-3;k<w.length;k++){
          add('strength'+(w.length-k),w[k]);
          if(n)add('reactionSpeed',Math.abs(w[k]-last[k])*fps);
          last[k]=w[k];
        }
      }
      if(n%128===0)await new Promise(r=>setTimeout(r,0));
    }
    const clean=data=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,+v.toFixed(5)]));
    return rows.map(({id,peaks,at})=>({id,peaks:clean(peaks),at:clean(at)}));
  },{fps:+FPS,length:+LENGTH,seed:+SHIFT});
  console.log(JSON.stringify(results));
  for(const {id,peaks:p} of results){
    assert(p.aimError<.001,'Off-target eye '+id);
    assert(p.excursion<34&&p.eyeSpeed<340,'Gaze limit '+id);
    assert(p.neckSpeed<220,'Head jump '+id);
    assert(p.reactionSpeed<14,'Expression jump '+id);
  }
}finally{await browser.close()}
