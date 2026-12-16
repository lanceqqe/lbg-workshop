import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const rows=await page.evaluate(async()=>{
    const {serviceWalk,manualDrive}=await import('/src/workshop/service-walk.ts');
    const {itinerary}=await import('/src/workshop/rounds.ts');
    const {breathing}=await import('/src/workshop/idle.ts');
    const {views}=await import('/src/workshop/views.ts');
    const {Vector3}=await import('/node_modules/.vite/deps/three.js');
    const occupied=new Set(),up=new Vector3(0,1,0);
    return [1,2,4,5,7,9].map(id=>{
      const clock=manualDrive(id),dt=1/60;
      const {job,heading}=itinerary(id);
      const desk=views[job.desk],home=views[id];
      const destination=new Vector3(job.stop[0],0,job.stop[1]).applyAxisAngle(up,desk.stationBearing).add(desk.platform);
      const target=new Vector3(job.look[0],0,job.look[1]).applyAxisAngle(up,desk.stationBearing).add(desk.platform);
      let last=0,open=false,visits=0,drift=0,change=0,inspected=false;
      const samples=[],pos=new Vector3(),durations=new Set();
      let turnLoad=0,earlyReach=false;
      let count=0,upFoot=false,depart=0,prev,forward=0,total=0;
      for(let i=0;i<=230*60;i++){
        const time=i*dt,t=clock(time),walk=serviceWalk(id,time);
        const released=walk.release>0;
        if(open&&released)drift=Math.max(drift,Math.abs(t-last));
        if(t<last-1e-9||t-last>dt+1e-9)throw Error('Discontinuous drive '+id);
        if(i%13===0)samples.push([time,t]);
        if(!open&&released){depart=i;count=0;inspected=false}
        if((id===1||id===2)&&released){
          if(occupied.has(i))throw Error('Outer aisle occupied twice');
          occupied.add(i);
        }
        if(walk.left.lift>.01&&walk.support>=0||walk.right.lift>.01&&walk.support<=0)
          throw Error('Weight on airborne foot '+id);
        if(walk.returning&&Math.min(...walk.hands)<.999&&walk.left.lift+walk.right.lift>.001)
          earlyReach=true;
        if(prev&&Math.abs(Math.sin(walk.yaw-prev.yaw))>.012)
          turnLoad=Math.max(turnLoad,Math.abs(walk.shift*walk.support*walk.style.load));
        const raised=walk.left.lift+walk.right.lift>.004;
        if(raised&&!upFoot)count++;
        upFoot=raised;
        pos.set(job.home[0]+walk.x,0,job.home[1]+walk.z).applyAxisAngle(up,home.stationBearing).add(home.platform);
        if(walk.gauge>.98){
          const dir=target.clone().sub(pos).normalize();
          if(pos.distanceTo(destination)>.001||dir.dot(new Vector3(0,0,1).applyAxisAngle(up,walk.yaw+heading+home.stationBearing))<.998)
            throw Error('Inspection misses station '+id);
          inspected=true;
        }
        if(prev){
          const dx=walk.x-prev.x,dz=walk.z-prev.z,d=Math.hypot(dx,dz);
          if(d>.007){
            total++;
            if((dx*Math.sin(heading+walk.yaw)+dz*Math.cos(heading+walk.yaw))/d>.90)forward++;
          }
        }
        if(open&&!released){
          if(!inspected||count<8||Math.hypot(walk.x,walk.z,walk.yaw)>.0001)throw Error('Incomplete visit '+id);
          visits++;durations.add(i-depart);
        }
        change=Math.max(change,breathing(id,time).lips);
        open=released;last=t;prev=walk;
      }
      const fresh=manualDrive(id);
      for(const [time,t] of samples.reverse())if(Math.abs(t-fresh(time))>1e-9)throw Error('Seek '+id);
      return {id,desk:job.desk,turnMM:Math.round(turnLoad*1000),earlyReach,visits,durations:durations.size,forward:forward/total,drift,change};
    });
  });
  console.table(rows);
  for(const row of rows)assert(row.turnMM>28&&row.earlyReach&&row.visits>=3&&row.desk!==row.id&&row.drift<1e-9&&row.change>.7&&row.durations>1&&row.forward>.94);
}finally{await browser.close()}
