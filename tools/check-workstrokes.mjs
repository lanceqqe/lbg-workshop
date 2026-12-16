// Exercise bench gestures independently of visibility, camera and the
// walking captured motion. The heavy collision test lives in check-interaction.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const {ROLES='1,2,4,5,7,9',SHIFTS='0,49,711',FPS='24',PORT='5173'}=process.env;
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:'+PORT+'/?graphics=off');
  const results=await page.evaluate(async({roles,seeds,fps})=>{
    const {Group,Vector3,Quaternion,Matrix4}=await import('/node_modules/.vite/deps/three.js');
    const {makeBenchMechanism}=await import('/tools/character-study.ts');
    const {loadWorkerAsset,makeRiggedWorkerFactory}=await import('/src/workshop/worker-rig.ts');
    const {itinerary}=await import('/src/workshop/rounds.ts');
    const {assignment,startShift}=await import('/tools/pose-session.ts');
    const factory=makeRiggedWorkerFactory(await loadWorkerAsset());
    const pos=o=>o.getWorldPosition(new Vector3());
    const deg=180/Math.PI;
    const records=[];
    for(const id of roles){
      const bench=new Group();
      const machine=id===5?undefined:makeBenchMechanism(bench,id,false);
      const {job,heading}=itinerary(id);
      const pose=factory(bench,...job.home,heading,id===5?3:id%3,machine);
      const worker=bench.getObjectByName('rigged-mechanic'),head=worker.getObjectByName('head');
      const hand=['r','l'].map(side=>worker.getObjectByName(side+'_hand'));
      const grip=hand.map(h=>h.children.find(g=>g.name.endsWith('grip')||g.name.endsWith('fitted glove')));
      const driver=bench.getObjectByName('Ratchet screwdriver'),stem=bench.getObjectByName('Ratchet · driven stem');
      const sleeves=hand.map(h=>h.parent.parent.getObjectByName('Tailored sleeve'));
      const v=new Vector3(),local=new Matrix4();
      const elbow=hand.map(h=>h.parent),eye=head.getObjectByName('Right eye');
      const peaks={},at={},prev=new Quaternion(),gaze=new Quaternion();
      const toolStart=new Vector3(),headStart=new Vector3();
      const q=new Quaternion();
      let count=0,reloads=0;
      for(const seed of seeds){
        startShift(seed);
        const length=assignment(id,0).visit.start;
        let angle=0,ratchet=0;
        for(let i=0;i<fps*length;i++){
          const t=i/fps;
          machine?.animate(t);
          pose(t);
          const peak=(key,x)=>{
            if(!Number.isFinite(x))throw Error('Nonfinite '+key+' for '+id);
            if(!(key in peaks)||peaks[key]<x){peaks[key]=x;at[key]=[seed,+t.toFixed(3)];}
          };
          head.getWorldQuaternion(q).normalize();
          if(i){
            peak('headStep',q.angleTo(prev)*deg*fps/24);
            peak('eyeSpeed',gaze.angleTo(eye.quaternion)*deg*fps);
          }
          prev.copy(q);gaze.copy(eye.quaternion);
          if(!i){toolStart.copy(pos(elbow[0]));headStart.copy(pos(head));}
          peak('elbowMM',pos(elbow[0]).distanceTo(toolStart)*1000);
          peak('headMM',pos(head).distanceTo(headStart)*1000);
          hand.forEach((h,k)=>{
            if(!grip[k].userData.held)return;
            const a=pos(elbow[k]),b=pos(h),c=pos(grip[k]);
            peak(k?'left':'right',b.clone().sub(a).angleTo(c.sub(b))*deg);
          });
          if(driver){
            const handle=driver.rotation.y;
            const step=stem.rotation.y-ratchet;
            peak('backDrive',-step);
            if(handle<angle-1e-5&&Math.abs(step)<1e-7)reloads++;
            peak('turn',Math.abs(handle)*deg);
            peak('toolStep',Math.abs(handle-angle)*deg*fps/24);
            hand.forEach((h,k)=>{
              const target=bench.getObjectByName((k?'l':'r')+' wrist target');
              peak('missMM',pos(h).distanceTo(pos(target))*1000);
              // The upper corner of the timber and the lower iron
              // overhang have different footprints in station space.
              const m=sleeves[k];
              m.updateWorldMatrix(true,false);local.copy(m.matrixWorld);
              const attr=m.geometry.attributes.position;
              let gap=1;
              for(let j=0;j<attr.count;j++){
                v.fromBufferAttribute(attr,j).applyMatrix4(local);
                gap=Math.min(gap,Math.max(-1.332-v.x,v.y-1.182),
                  Math.max(-1.347-v.x,v.y-1.134));
              }
              peak('benchIntrusionMM',-gap*1000);
            });
            angle=handle;ratchet=stem.rotation.y;
          }
          if(++count%257===0)await new Promise(r=>setTimeout(r,0));
        }
      }
      const round=Object.fromEntries(Object.entries(peaks).map(([k,v])=>[k,+v.toFixed(5)]));
      records.push({id,count,reloads,peaks:round,at});
    }
    return records;
  },{roles:ROLES.split(',').map(Number),seeds:SHIFTS.split(',').map(Number),fps:+FPS});
  console.log(JSON.stringify(results));
  for(const {id,count,reloads,peaks:p} of results){
    assert(count>0&&p.headMM>18,'No work on station '+id);
    assert(p.left<32&&p.right<32,'Wrist limit '+id);
    assert(p.headStep<5&&p.eyeSpeed<340,'Gaze limit '+id);
    if(id===5){
      assert(p.missMM<1&&p.backDrive<1e-6&&reloads>2,'Ratchet coupling');
      assert(p.benchIntrusionMM<0,'Fitter sleeve touching the bench');
      assert(p.turn>15&&p.elbowMM>28&&p.headStep<4,'Fitter range');
    }
  }
}finally{await browser.close()}
