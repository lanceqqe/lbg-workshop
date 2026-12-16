import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const report=await page.evaluate(async()=>{
    const {PerspectiveCamera,Vector3}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {scene,pose}=makeWorkshop(new PerspectiveCamera(),false,await loadWorkerAsset());
    const {serviceWalk}=await import('/src/workshop/service-walk.ts');
    const point=o=>o.getWorldPosition(new Vector3());
    return [[1,8],[2,36.6],[4,19.2],[5,15],[7,22],[9,15.8]].map(([id,start])=>{
      const worker=scene.getObjectByName('station-'+(id+1)).getObjectByName('rigged-mechanic');
      const bone=name=>worker.getObjectByName(name);
      const stance=[],pass=[],width=[],kneeWidth=[],hip=[],swing=[];
      let prev;
      for(let frame=0;frame<240;frame++){
        const t=start+frame/24,w=serviceWalk(id,t);
        const speed=prev?24*Math.hypot(w.x-prev.x,w.z-prev.z):0;
        prev=w;
        if(speed<.45)continue;
        pose(id,1,t);
        worker.updateWorldMatrix(true,true);
        const local=name=>worker.worldToLocal(point(bone(name)));
        const support=w.left.lift>w.right.lift?'r':'l';
        const flex=s=>{
          const joint=point(bone(s+'_shin'));
          return 180-point(bone(s+'_thigh')).sub(joint).angleTo(point(bone(s+'_foot')).sub(joint))*180/Math.PI;
        };
        const raised=Math.max(w.left.lift,w.right.lift);
        if(raised>.004)stance.push(flex(support));
        if(raised>.022){
          pass.push(flex(support));
          swing.push(flex(support==='l'?'r':'l'));
        }
        hip.push(local('pelvis').y*1000);
        if(raised<.001){
          width.push((local('l_foot').x-local('r_foot').x)*worker.scale.x*1000);
          kneeWidth.push((local('l_shin').x-local('r_shin').x)*worker.scale.x*1000);
        }
      }
      const mean=a=>Math.round(a.reduce((s,v)=>s+v,0)/a.length);
      return {id,stance:mean(stance),pass:mean(pass),swing:mean(swing),width:mean(width),knees:mean(kneeWidth),hip:mean(hip),bounce:Math.round(Math.max(...hip)-Math.min(...hip))};
    });
  });
  console.table(report);
  for(const row of report){
    assert(row.pass>4&&row.pass<16&&row.swing>35, "Support and swing knee flexion "+row.id);
    assert(row.width<195&&row.knees<245&&row.bounce<55, "Stance and hip travel "+row.id);
  }
}finally{await browser.close()}
