// Exercise random branches without rendering or changing global animation time.
// Vite loads the same TS and sampled motions as the workshop.
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const count=+(process.env.COUNT??24),length=+(process.env.LENGTH??480);
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}});
try{
  const {startShift,assignment,periods}=await vite.ssrLoadModule('/src/workshop/shift.ts');
  const roles=[1,2,4,5,7,9],round=x=>Math.round(x*1e4);
  const rows=roles.map(id=>({id,visits:0,tests:0,double:0,batches:new Set(),actions:new Set(),signatures:new Set(),takes:new Set(),spans:new Set()}));
  let between=Infinity;
  for(let n=0;n<count;n++){
    const seed=n===0?0:Math.imul(n,0x632be5ab);
    startShift(seed);
    const aisle=[];
    for(const row of rows){
      const {id}=row,context='Role '+id+' shift '+seed;
      let prev=-1,phase=0,action='',batch=0,end=-1;
      const samples=[];
      for(let f=0;f<=length*15;f++){
        const t=f/15,w=assignment(id,t);
        const delta=(w.phase-phase)*periods[id];
        assert(delta>=-1e-8&&delta<=1/15+1e-7,context+' cam discontinuity '+t);
        if(t>w.visit.start)assert(Math.abs(w.phase-Math.round(w.phase))<1e-8,context+' running unattended');
        if(f%457===0)samples.push([t,w.phase]);
        if(w.number!==prev){
          assert(w.number===prev+1&&action!==w.action,context+' duplicate or missing action');
          action=w.action;row.actions.add(action);prev=w.number;
        }
        phase=w.phase;
        if(t<=end)continue;
        const {start,end:finish,route,dwell,repeat}=w.visit;
        assert(start>Math.max(0,end),context+' missing bench time');
        const before=assignment(id,start-1e-5),after=assignment(id,finish+1e-5);
        assert(Math.abs(before.phase-after.phase)<1e-7,context+' seek across hold');
        row.batches.add(before.number-batch+1);batch=before.number+1;
        if(id<=2)aisle.push([start,finish,id]);
        row.visits++;
        if(repeat)row.double++;else row.tests++;
        for(const leg of [route.out,route.back]){
          row.spans.add(leg.count);
          const signature=[];
          for(const [k,s] of leg.spans.entries()){
            const take=s.phrase.kind+s.phrase.index;
            row.takes.add(take);
            const pos=leg.at(k);
            assert(Number.isFinite(pos.x+pos.z+pos.yaw),context+' foot '+k);
            signature.push([take,round(pos.x),round(pos.z),round(leg.beats[k])]);
          }
          row.signatures.add(JSON.stringify(signature));
        }
        const there=route.out.path(route.out.count),back=route.back.path(0);
        assert(Math.hypot(there.x-back.x,there.z-back.z,Math.sin(there.yaw-back.yaw))<1e-6&&dwell>2.6,context+' discontinuous stop');
        end=finish;
      }
      for(const [t,value] of samples.reverse())assert.equal(assignment(id,t).phase,value);
    }
    aisle.sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<aisle.length;i++)between=Math.min(between,aisle[i][0]-aisle[i-1][1]);
  }
  console.table(rows.map(({id,visits,tests,double,batches,actions,signatures,takes,spans})=>({
    id,visits,tests,double,strokes:[...batches].sort((a,b)=>a-b).join(','),actions:actions.size,
    takes:takes.size,legs:signatures.size,footfalls:[...spans].sort((a,b)=>a-b).join(','),
  })));
  console.log({shifts:count,seconds:length,minimumAisleGap:between});
  assert(between>0,'Overlapping turns in the shared aisle');
  if(count*length>=600)for(const row of rows){
    assert(row.signatures.size===2*row.visits);
    assert(row.batches.size>1&&row.actions.size===4&&row.spans.size>1);
    assert(row.tests>0&&(row.id===7?row.double===0:row.double>0));
  }
}finally{await vite.close()}
