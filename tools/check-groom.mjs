// Isolate the hair solver from the rest of the pose. A turn accelerates
// clockwise, brakes, then holds still. Inspect offsets in the moving head.
import {createServer} from 'vite';
import {Group,Vector3,MathUtils} from 'three';
import assert from 'node:assert/strict';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}});
try{
  const {lockMotion}=await vite.ssrLoadModule('/src/workshop/groom-motion.ts');
  const report=[];
  for(const fps of [24,30,60,120]){
    const head=new Group();
    const locks=[1,0].map(hold=>({hold,root:new Vector3(),middle:new Vector3(0,0,.043),tip:new Vector3(0,0,.086)}));
    const {texture,update}=lockMotion(head,locks);
    const offsets=texture.image.data;
    let min=0,max=0,middle=0;
    for(let i=0;i<=fps*2;i++){
      const t=i/fps;
      head.rotation.y=.46*MathUtils.smoothstep(t,.12,.56);
      update(t);
      assert(offsets.every(Number.isFinite));
      assert(offsets.subarray(8).every(v=>v===0),'Pinned guide moved');
      if(t<.36)min=Math.min(min,offsets[4]);
      if(t>.46)max=Math.max(max,offsets[4]);
      middle=Math.max(middle,Math.abs(offsets[0]));
      assert(Math.abs(offsets[4])<=.016001);
    }
    const settled=Math.abs(offsets[4]);
    assert(min<-.002&&max>.002&&middle<-min&&settled<.00014,'Inertia or settling at '+fps);
    report.push({fps,lagMM:min*1e3,reboundMM:max*1e3,settledMM:settled*1e3});
    update(.39);
    assert(offsets.every(v=>v===0),'Stale motion after a seek');
    texture.dispose();
  }
  console.table(report);
  for(const key of ['lagMM','reboundMM']){
    const samples=report.map(r=>r[key]);
    assert(Math.max(...samples)-Math.min(...samples)<1.5,'Display-rate dependent '+key);
  }
}finally{await vite.close()}
