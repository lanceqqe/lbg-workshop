import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try {
  const p=await browser.newPage();
  await p.routeWebSocket('**/*',()=>{});
  await p.goto('http://127.0.0.1:5173/?graphics=off');
  const results=await p.evaluate(async()=>{
    const {PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/src/workshop/workshop.ts');
    const {machineClock}=await import('/src/workshop/machine-clock.ts');
    const {resistance}=await import('/src/workshop/production.ts');
    const phaseAt=machineClock();
    return [false,true].map(lite=>{
      const {scene,pose}=makeWorkshop(new PerspectiveCamera(),lite);
      const panels=[],pipes=[],jets=[],pumps=[];
      scene.traverse(o=>{
        if(o.name==='Suspended apron panel')panels.push(o);
        if(['Amber feed','Verdigris return'].includes(o.name))pipes.push(o);
        if(o.name==='Steam plume')jets.push(o);
        if(o.name==='Duplex test pump')pumps.push(o);
      });
      pose(5,1,0);
      const air=pipes.map(o=>o.getObjectByName('Entrained air').instanceMatrix);
      const centres=()=>air.map(matrix=>matrix.array[13]);
      const start=centres();
      pose(5,1,.2);
      const flow=centres().slice(0,6).map((y,i)=>y-start[i]);
      const exhaust=[1,2,4,7,9].map(id=>{
        const vent=scene.getObjectByName('station-'+(id+1)).getObjectByName('Steam plume');
        return {id,vent,peak:0,idle:0,episodes:0,visible:false,when:0};
      });
      const plume=vent=>{
        const colour=vent.geometry.attributes.color;
        let total=0;
        for(let k=0;k<colour.count;k+=4)total+=colour.getW(k);
        return total;
      };
      let invalid=0,visiblePuffs=0;
      // The longest batch is just under twenty seconds. Cover the rest
      // between batches, then revisit the instant of maximum visible flow.
      for(let frame=0;frame<=800;frame++){
        const t=frame/20;
        pose(5,1,t);
        for(const points of air)if(!points.array.every(Number.isFinite))invalid++;
        for(const jet of jets) {
          if(!jet.visible)continue;
          visiblePuffs++;
          for(const name of ['position','offset','color'])
            if(!jet.geometry.attributes[name].array.every(Number.isFinite))invalid++;
        }
        for(const row of exhaust) {
          const value=plume(row.vent);
          if(value>row.peak){row.peak=value;row.when=t}
          if(value<1e-6)row.idle++;
          if(row.vent.visible&&!row.visible)row.episodes++;
          row.visible=row.vent.visible;
          if(row.visible){
            let loaded=false;
            for(let k=0;k<=64;k++){
              const phase=phaseAt(row.id,t-k*.05-.085);
              if(resistance(row.id,phase-Math.floor(phase))>.001){loaded=true;break}
            }
            if(!loaded)throw Error('Exhaust without a loaded stroke at '+row.id+', '+t);
          }
        }
      }
      const pulses=exhaust.map(({id,vent,when,peak,idle,episodes})=>{
        pose(5,1,when);
        return {id,peak,idle,episodes,repeated:plume(vent)};
      });
      return {lite,pulses,panels:panels.length,invalid,visiblePuffs,pipes:pipes.length,
        jets:jets.length,pumps:pumps.length,opposed:Math.max(...flow)>0&&Math.min(...flow)<0};
    });
  });
  for(const row of results){
    console.log(row);
    for(const {id,peak,idle,episodes,repeated} of row.pulses)
      assert(peak>.1&&idle>16&&episodes>=2&&repeated===peak,'Valve timing at '+id);
    assert(row.panels===0&&!row.invalid&&row.visiblePuffs>0&&row.pipes===12&&row.jets===31&&row.pumps===2&&row.opposed);
  }
}finally{await browser.close()}
