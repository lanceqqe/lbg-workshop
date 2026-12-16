import { MathUtils } from 'three';
import { applyDynamics } from './joint-dynamics';
import { follow, type Role } from './rounds';
import { assignment, draw, periods, phaseAt } from './shift';

export type ServiceStep=ReturnType<typeof serviceWalk>;
export function manualDrive(id:Role){
  return (time:number)=>phaseAt(id,time)*periods[id];
}

// Time / pose / tangent for a hand opening, clearing a rim, folding the
// elbow and dropping beside the thigh. Give the longest arc most of the
// time. The same curve is traversed backwards when reaching for the bar.
const handKeys=[
  [0,0,.92],[.13,.125,1.23],[.32,.401,1.31],[.47,.558,.76],
  [.64,.662,.533],[.82,.772,.80],[.95,.917,1.46],[1,1,1.68],
];
export function reachPhase(t:number,id:Role){
  if(t<=0||t>=1)return t;
  let k=0;
  while(t>handKeys[k+1][0])k++;
  const [a,p,v]=handKeys[k],[b,q,w]=handKeys[k+1];
  const d=b-a,x=(t-a)/d;
  const progress=MathUtils.lerp(p,q,x*x*(3-2*x))+d*x*(1-x)*((1-x)*v-x*w);
  return id===5?MathUtils.lerp(t,progress,.48):progress;
}

// Keep the torso moving through the staggered handoff. The first and last
// fraction of a reach meet the standing posture at zero speed and acceleration.
export function bodyRelease(t:number){
  const r=Math.min(t,1-t)/.125;
  if(r>=1)return t;
  const ease=.125*r*r*r*(6+r*(3*r-8));
  return t<.5?ease:1-ease;
}

export function serviceWalk(id:Role,time:number){
  const task=assignment(id,time);
  const {start,span,duration,dwell,reachTime,cycle}=task.visit;
  const elapsed=(time-start)/duration;
  const trip=elapsed-task.visit.departure,accent=draw(id,cycle,61)*2-1;
  const step=follow(id,trip,dwell,accent,task.visit.route);
  applyDynamics(step,id,task.visit.route,trip,dwell,accent,duration);
  // Release the support and the working grip on separate beats. On
  // return the first hand finds the rest while the other is still travelling.
  const first=draw(id,cycle,78)>.5?0:1;
  const lag=(.23+.21*draw(id,cycle,91))*step.style.reach;
  const stagger=lag+.055*draw(id,cycle,38);
  const remaining=span-elapsed;
  const smooth=MathUtils.smoothstep;
  const hands=[0,1].map(i=>{
    const start=i===first?0:lag;
    const end=i===first?stagger:0;
    const lead=i===first?.29:.12;
    const gather=smooth(reachTime+end+lead-remaining,0,lead+.24)
      *smooth(remaining-end,reachTime*.28,reachTime*.79);
    const index=id===5?1-i:i;
    step.motion.arms[index]+=(i===first?.067:.044)*gather;
    step.motion.shoulders+=(index===0?-1:1)*.069*gather;
    step.motion.pitch+=.037*gather;
    const lift=MathUtils.clamp((elapsed-start)/reachTime,0,1);
    const reach=MathUtils.clamp((remaining-end)/(reachTime+.03),0,1);
    const p=lift*reach;
    return p;
  });
  const release=bodyRelease(Math.max(...hands));
  // A change of attention precedes the weight shift. The eyes pick up
  // the aisle first, the chin follows, then the ribs and the stepping foot.
  const {out,back}=task.visit.route;
  const direction=step.returning?back.lead:out.lead;
  const turnIn=step.returning?trip-out.length-dwell:trip;
  const anticipate=(delay:number)=>smooth(turnIn-delay,-.67,-.08)*(1-smooth(turnIn-delay,.02,.82));
  const watch=(.22+.15*draw(id,cycle,119))*direction;
  const eyeLead=watch*anticipate(-.12);
  step.gaze+=watch*anticipate(0);
  step.motion.shoulders+=watch*.32*anticipate(.14);
  step.motion.lean-=watch*.072*anticipate(.1);
  const eyeYaw=step.gaze+eyeLead-watch*anticipate(0);
  const glance=smooth(turnIn,-.69,-.12)*(1-smooth(turnIn,.02,.42));
  // Leave clearance to fold the arm before bringing the chest over
  // the work. Both feet keep their original world-space contacts.
  const windup=1-hands.reduce((still,p)=>still*(1-smooth(p,.21,.62)+smooth(p,.81,1)),1);
  const {beat,count}=step.steps;
  const approach=step.returning||id===5?smooth(beat,count-1.11,count):0;
  const retreat=!step.returning||id===5?1-smooth(beat,.08,.91):0;
  const setback=windup*(id===2?.098:id===5?.079:id===7||id===9?.092:.066)*(.67+.33*smooth(Math.min(...hands),.12,.54))
    +(id===2?.054:id===9?.036:id===5?.026:0)*smooth(release,.5,.88)*(approach+retreat);
  step.motion.pitch-=setback*(id===5?.18:.57);
  return {...step,hands:hands.map(t=>reachPhase(t,id)),release,setback,task,eyeYaw,glance};
}
