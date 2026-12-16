import { MathUtils } from 'three';
import { plan, type Role } from './rounds';

import { periods } from './machine-clock';
export { periods };
const first={1:8,2:36.6,4:19.2,5:15,7:22,9:15.8};
const batchLength={1:9,2:4,4:8,5:4,7:5,9:5};
const smooth=MathUtils.smoothstep;
let seed=0;
// A draw belongs to an event, never to a frame. A recording or a regression
// test can select the same shift again with ?shift=123, including after a seek.
export function startShift(key:number){
  seed=key|0;
  schedules.clear();
}
export function draw(id:Role,cycle:number,lane:number) {
  let n=seed^Math.imul(id,0x632be5ab)^Math.imul(cycle,0x9e3779b1)^Math.imul(lane,0x85157af5);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}

function trip(id:Role,cycle:number,start:number){
  const route=plan(id,lane=>draw(id,cycle,lane));
  const {out,back,job}=route;
  const duration=.962+.077*draw(id,cycle,54);
  const repeat=id!==7&&draw(id,cycle,32)>.57;
  const dwell=job.hold+.81+.48*draw(id,cycle,47)+(repeat?.82:0);
  const reachTime=(id===5?1.56:id===2?1.59:id===7?1.52:id===1?1.48:1.43)*(.974+.056*draw(id,cycle,43));
  // The supporting foot takes the weight while the second arm is still
  // recovering. Let the reach back to the bench begin on the braking step.
  const departure=reachTime-.31+.18*draw(id,cycle,71);
  const span=departure+reachTime+.09+out.length+dwell+back.length;
  return {start,end:start+duration*span,span,duration,dwell,reachTime,departure,cycle,repeat,route};
}
type Visit=ReturnType<typeof trip>;
type Stroke={start:number;end:number;stop:number;number:number;easeIn:number;easeOut:number;action:Action};
type Action='read'|'inspect'|'rest'|'continue';
type Batch={visit:Visit;strokes:Stroke[]};
const schedules=new Map<Role,Batch[]>();

// The medallist and winder share one narrow aisle. Even the longest
// calibration and the slowest return fit inside their separate slots.
function appointment(id:Role,cycle:number,begin:number){
  if(id===1||id===2){
    const aisle=58*cycle+1.24*Math.sin(cycle*.71)+1.08*Math.sin(cycle*1.13);
    return first[id]+aisle+((cycle||seed)?3*draw(id,cycle,18):0);
  }
  if(!cycle)return first[id]+(seed?({4:10,5:6,7:13,9:9})[id]*(draw(id,cycle,25)-.32):0);
  return begin+periods[id]*(batchLength[id]-1+2.55*draw(id,cycle,2))+2.4;
}

function nextBatch(id:Role,previous?:Batch):Batch{
  const cycle=previous?previous.visit.cycle+1:0;
  // The shift opens with the handles seated. Stagger the first take-up
  // instead of starting six motors together or skipping part of a stroke.
  const firstGrip={1:.16,2:.59,4:.34,5:.08,7:.87,9:.46}[id];
  const period=periods[id],begin=previous?.visit.end??firstGrip*(.85+.30*draw(id,0,57));
  const start=appointment(id,cycle,begin),visit=trip(id,cycle,start);
  const available=start-begin;
  const acceleration=.31,brake=.36,ramps=(acceleration+brake)*.5;
  const count=Math.max(1,Math.floor((available-ramps)/(period+.22)));
  const strokes:Stroke[]=[];
  const base=(previous?.strokes.at(-1)?.number??-1)+1;
  let last=previous?.strokes.at(-1)?.action;
  // Budget both ramps of each stop before scheduling it. This keeps the cam
  // exactly stationary until both hands are back, even on a short batch.
  let spare=available-count*period-ramps;
  for(let i=0;i<count;i++){
    const n=base+i,final=i===count-1;
    const choices:Action[]=final?['inspect','read']:['inspect','read','continue','rest','continue'];
    const options=choices.filter(a=>a!==last);
    const action=last=options[Math.floor(options.length*draw(id,n,73))];
    const canPause=!final && action!=='continue' && spare>=ramps+.38;
    const pause=canPause?Math.min(spare-ramps,.39+draw(id,n,9)*(action==='rest'?1.31:.87)):0;
    const easeIn=i===0||strokes[i-1].stop>0?acceleration:0;
    const easeOut=final||pause>0?brake:0;
    if(pause>0)spare-=ramps+pause;
    strokes.push({start:0,end:period+(easeIn+easeOut)*.5,stop:pause,number:n,easeIn,easeOut,action});
  }
  // An uninterrupted run has a single speed across all its seams.
  let weight=1;
  const weights=strokes.map(s=>s.easeIn?(weight=.67+.66*draw(id,s.number,34)):weight);
  const total=weights.reduce((a,b)=>a+b,0);
  let t=begin;
  for(const [i,s] of strokes.entries()){
    s.start=t;
    s.end+=t+spare*weights[i]/total;
    s.stop+=s.end;
    t=s.stop;
  }
  return {visit,strokes};
}

function scheduledStroke(id:Role,time:number){
  let list=schedules.get(id);
  if(!list){list=[nextBatch(id)];schedules.set(id,list)}
  while(time>list[list.length-1].visit.end)list.push(nextBatch(id,list[list.length-1]));
  let lo=0,hi=list.length-1;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(time>list[mid].visit.end)lo=mid+1;else hi=mid;
  }
  const {visit,strokes}=list[lo];
  const s=strokes.find(s=>time<s.stop)??strokes[strokes.length-1];
  const length=s.end-s.start, t=MathUtils.clamp(time-s.start,0,length);
  const {easeIn:a,easeOut:b}=s;
  const distance=length-.5*(a+b);
  const u=t<a?t*t/(2*a):t>length-b?distance-(length-t)**2/(2*b):t-a*.5;
  const phase=s.number+MathUtils.clamp(u/distance,0,1);
  return {visit,strokes,s,length,t,phase};
}

export function phaseAt(id:Role,time:number){
  return scheduledStroke(id,time).phase;
}

export function assignment(id:Role,time:number){
  const {visit,strokes,s,length,t,phase}=scheduledStroke(id,time);
  // Finish looking at the work before stepping away. Recovery and the
  // next choice are separate from the machine clock, even with a stopped cam.
  const final=s===strokes.at(-1);
  const end=final?s.end+.33:s.stop;
  const prepare=smooth(time,visit.start-.87,visit.start+.07)*(1-smooth(time,visit.start+.16,visit.start+.83));
  const pause=(delay:number)=>{
    const at=time-delay;
    const recover=s.stop===s.end&&!final?.665:.46;
    const amount=smooth(at,s.end-Math.min(1.65,length*.445),s.end-recover-.05)*(1-smooth(at,s.end-recover,end-.19));
    return {read:s.action==='read'?amount:0,inspect:s.action==='inspect'?amount:0,rest:s.action==='rest'?amount:0};
  };
  // Give the operator a particular effort and posture on this stroke.
  // Fade both out at contact boundaries so changing the choice is continuous.
  const active=smooth(t,0,.49)*(1-smooth(t,length-.41,length));
  const effort=(draw(id,s.number,37)-.5)*.49*active;
  const supply=(draw(id,s.number,63)-.5)*active;
  const step=draw(id,s.number,94);
  const adjust=(s.action==='rest'||step>.72)?.54+.46*step:0;
  // Only release the bracing palm during a real stop. Leave time to
  // re-seat the fingertips before the next acceleration ramp starts.
  const hold=s.stop-s.end;
  const easeGrip=hold>.77&&s.action==='rest'?
    (.24+.085*draw(id,s.number,125))*Math.sin(Math.PI*MathUtils.clamp((time-s.end)/hold,0,1))**2:0;
  return {visit,phase,action:s.action,number:s.number,prepare,pause,effort,supply,adjust,easeGrip};
}

// Fast closure, slower opening. Vary timing and duration, occasionally
// follow a long inspection with a second, smaller blink.
export function eyesClosed(id:Role,time:number){
  const span=3.62+.23*Math.cos(id*3);
  const n=Math.floor(time/span),t=time-span*n;
  const at=.18+(span-1.08)*draw(id,n,111);
  const blink=(start:number,duration:number)=>smooth(t,start,start+.072)*(1-smooth(t,start+.096,start+duration));
  const single=blink(at,.198+.078*draw(id,n,112));
  return Math.max(single,draw(id,n,113)>.82?.82*blink(at+.34,.198):0);
}
