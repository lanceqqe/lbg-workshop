import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import { views } from './views';
import { builds } from './build';
import { cubicSample } from './capture-spline';
import { separateLandings } from './footprints';
import { manner, gaitStyle, footCapture, strideCapture, stepPhrase } from './gait';

export type Role=keyof typeof manner;
type Point=[number,number];
type Job={home:Point;via:Point[];approach?:Point[];desk:number;stop:Point;look:Point;tilt:number;scan:number;hold:number};
// Via points are in the operator's bay. Stop and sight line are measured
// in the destination bay, so they follow the actual angle of each bench.
const jobs:Record<Role,Job>={
  1:{home:[-.91,.803],via:[[-1.52,.85],[-2.24,.43]],desk:2,stop:[1.692,.348],look:[.14,.065],tilt:.18,scan:.23,hold:2.25},
  2:{home:[.878,.692],via:[[1.57,.946],[2.32,.46]],desk:1,stop:[-1.536,.326],look:[-.59,.183],tilt:.34,scan:-.29,hold:2.7},
  4:{home:[.921,.766],via:[[1.43,.959]],approach:[[-1.46,.92],[-.89,.991]],desk:3,stop:[-.38,.987],look:[-.22,.05],tilt:.42,scan:.17,hold:2.95},
  5:{home:[-1.64,.22],via:[[-2.164,.513]],approach:[[1.27,.925],[.76,.957]],desk:6,stop:[.18,.953],look:[-.065,0],tilt:.21,scan:-.35,hold:2.48},
  7:{home:[-.881,-.69],via:[[-1.188,-1.201]],desk:8,stop:[.32,-.932],look:[.08,-.12],tilt:.27,scan:.21,hold:2.08},
  9:{home:[-.88,.697],via:[[-1.30,.906]],desk:0,stop:[1.964,-.047],look:[.85,.117],tilt:.19,scan:-.25,hold:2.56},
};
export function homePosition(id:Role){return jobs[id].home}
const smooth=MathUtils.smoothstep;
const angle=(v:number)=>Math.atan2(Math.sin(v),Math.cos(v));

export type Route=ReturnType<typeof plan>;
export function plan(id:Role,choose:(lane:number)=>number=()=>.5){
  const job=jobs[id],home=views[id],dest=views[job.desk];
  const up=new Vector3(0,1,0);
  function adjacent([x,z]:Point){
    return new Vector3(x,0,z).applyAxisAngle(up,dest.stationBearing).add(dest.platform)
      .sub(home.platform).applyAxisAngle(up,-home.stationBearing);
  }
  const end=adjacent(job.stop),target=adjacent(job.look).sub(end);
  const origin=new Vector3(job.home[0],0,job.home[1]);
  // Clear the bench before rotating the shoulders across the worktop.
  const clearance:Record<Role,Point>={1:[0,.21],2:[0,.305],4:[0,.248],5:[-.282,.086],7:[0,-.212],9:[0,.27]};
  const [dx,dz]=clearance[id];
  const facing=Math.atan2(target.x,target.z);
  const heading=id===5?1.32:Math.atan2(id===2||id===4?-.63:.63,id===7?1:-1);
  const finishFoot={width:.015*(choose(140)-.5),stagger:(.014+.037*choose(141))*Math.sign(job.scan),toe:.034+.053*choose(142)};
  function leg(reverse:boolean){
    const random=(lane:number)=>choose((reverse?800:200)+lane);
    const guides=[origin.clone().add(new Vector3(dx,0,dz)),...job.via.map(([x,z])=>new Vector3(x,0,z)),
      ...(job.approach??[]).map(adjacent),end].map(p=>p.clone().sub(origin));
    // Choose a clear side of the aisle on each trip. Footfall spacing varies
    // along that curve but a planted contact is stored in world coordinates.
    const lane=(random(0)-.5)*({1:.32,2:.28,4:.091,5:.081,7:.19,9:.031})[id];
    for(let i=1;i<guides.length-1;i++){
      const tangent=guides[i+1].clone().sub(guides[i-1]).normalize();
      guides[i].addScaledVector(tangent.applyAxisAngle(up,Math.PI/2),lane*(.73+.27*random(i)));
      // The end of the press has a protruding brass rail. Keep room
      // for the hand on the inside of the turn, on either leg of a visit.
      if(id===1&&i===1)guides[i].z=Math.max(guides[i].z,.936-origin.z);
    }
    const curve=new CatmullRomCurve3(guides);
    const travel=(s:number)=>{
      const v=curve.getTangentAt(s);
      return Math.atan2(v.x,v.z);
    };
    const direction=(s:number)=>travel(reverse?1-s:s)+(reverse?Math.PI:0);
    const from=reverse?facing:heading,to=reverse?heading:facing;
    const tangent=direction(0);
    const start=angle(tangent-from),finish=angle(to-direction(1));
    // Pivot over the loaded foot. Long turns need an extra pair of
    // placements to keep the knee and toe pointing the same way.
    const a=Math.abs(start)>1.69?(Math.abs(start)<2.78&&random(21)<.78?3:4):2;
    // At a straight arrival the leading boot can already land on its
    // final mark. Only the trailing foot needs to close the stance.
    const b=!reverse&&Math.abs(finish)<.46?1:Math.abs(finish)>1.69?(random(22)<.42?3:4):2;
    // Choose the number of placements from the actual arc in metres,
    // including the two partial steps shared with the turns.
    const offset=.38+.25*random(9);
    const metres=curve.getLength(),nominal=manner[id].step;
    const strides=Math.max(2,Math.round(metres/nominal-2*offset+.56*(random(23)-.5)));
    const spacing=metres/(strides+2*offset);
    const count=a+strides+b,lead=start>0?1:-1;
    const spans=Array.from({length:count},(_,k)=>{
      const straight=k>=a&&k<count-b;
      const kind=straight?k===a||k===count-b-1?'gather':'stride':'pivot';
      const key=30+k*12;
      const phrase=stepPhrase(kind,random(key),random(key+1));
      const stride=.93+.14*random(key+2);
      return {phrase,stride,height:.79+.39*random(key+3),roll:.84+.29*random(key+4),
        weight:.85+.30*random(key+5),plant:.78+.43*random(key+6),swing:.83+.31*random(key+7),
        toe:.033+.077*random(key+8),width:.014*(random(key+9)-.5),hang:(random(key+10)-.5)*.11};
    });
    const distance=[0];
    for(const beat of spans.slice(a,count-b))distance.push(distance.at(-1)!+beat.stride);
    // Begin to translate on the last turning foot and arrive into a turn.
    // Hermite interpolation keeps velocity continuous through every step.
    const along=(p:number)=>{
      const t=MathUtils.clamp((p-a+offset)*strides/(strides+offset*2),0,strides);
      const k=Math.min(strides-1,Math.floor(t)),x=t-k;
      const d=(i:number)=>distance[MathUtils.clamp(i,0,strides)];
      const s=d(k+1)-d(k),v=k?(d(k+1)-d(k-1))*.5:0,w=k<strides-1?(d(k+2)-d(k))*.5:0;
      return MathUtils.clamp((d(k)+x*(v+x*(3*s-2*v-w+x*(v+w-2*s))))/distance[strides],0,1);
    };
    // Let the first boot take a short step back. The next one gathers
    // as the hips turn. Moving the full distance in one placement
    // leaves a half-metre split stance alongside the bench.
    const clearBeats=({1:1.75,2:2.55,4:2.07,5:2.26,7:reverse?2.36:1.94,9:2.14})[id];
    const centreline=(p:number)=>{
      const f=along(p);
      const u=reverse?1-f:f;
      const v=curve.getPointAt(u);
      const retreat=reverse?smooth(p,count-clearBeats,count):1-smooth(p,0,clearBeats);
      v.x-=dx*retreat;v.z-=dz*retreat;
      const yaw=from+start*smooth(p,0,a+offset*.32)+angle(direction(f)-tangent)+finish*smooth(p,count-b-offset*.39,count);
      return {x:v.x,z:v.z,yaw};
    };
    // Sample the centre line once per journey. Unwrap the tangent before
    // any filtering, including where the operator faces across -PI / PI.
    // This also keeps arc-length lookup noise out of the faster physics ticks.
    const rate=11, last=count*rate;
    const X=new Float64Array(last+3),Z=X.slice(),Y=X.slice();
    for(let i=0;i<=last;i++){
      const sample=centreline(i/rate);
      X[i+1]=sample.x;Z[i+1]=sample.z;
      Y[i+1]=i?Y[i]+angle(sample.yaw-Y[i]):sample.yaw;
    }
    for(const keys of [X,Z,Y]){
      keys[0]=keys[2]=keys[1];
      keys[last+2]=keys[last]=keys[last+1];
    }
    function sample(keys:Float64Array,p:number){
      if(p<=0)return keys[1];
      if(p>=count)return keys[last+1];
      const f=p*rate,k=Math.floor(f);
      return cubicSample(keys[k],keys[k+1],keys[k+2],keys[k+3],f-k);
    }
    const headingAt=(p:number)=>sample(Y,p);
    const path=(p:number)=>({x:sample(X,p),z:sample(Z,p),yaw:headingAt(p)});
    const contacts=Array.from({length:count},(_,k)=>{
      const walking=k>=a&&k<count-b;
      const p=k>=count-2?count:walking?Math.min(k+1.5,count-b+.21):Math.min(k+1.45,k<a?a:count);
      // Step out of the pivot onto the first half-stride. Without this
      // placement the trailing knee must straighten behind a moving pelvis.
      const landing=k===a-1?a+.36:p;
      const pose=path(landing);
      if(!reverse&&k===0){
        const opening=path(id===5?.971:1.16);
        pose.x=opening.x;pose.z=opening.z;
      }
      // Last two feet arrive in the same stance. At the home bench
      // restore the original asymmetric leg spacing from the rig.
      // Walk on two narrow tracks. Keep the wider base at the bench and
      // when turning. Width belongs to the footprint, never to the moving hip.
      const curveAngle=angle(pose.yaw-path(p-.8).yaw);
      const corner=Math.abs(curveAngle);
      // Point the landing boot along its coming support interval.
      // Looking too far round a tight corner twists both toes inward.
      const final=k>=count-2;
      if(walking&&!final){
        const anticipate=path(Math.min(count,landing+.63)).yaw;
        const trailing=path(Math.max(0,landing-.62)).yaw;
        pose.yaw+=.32*angle(anticipate-pose.yaw)+.21*angle(trailing-pose.yaw);
      }
      // Narrow the track as soon as the outside foot turns into the aisle.
      // The clearance pass below can still widen an individual landing.
      const track=final?0:k===a-1?.89:walking?1-.55*smooth(corner,.42,.98):0;
      const place=final?reverse?null:finishFoot:spans[k];
      return {...pose,track,home:reverse&&final?1:0,width:place?.width??0,
        stagger:final&&!reverse?finishFoot.stagger:0,toe:place?.toe??0};
    });
    const initial={...path(0),track:0,home:reverse?0:1,...(reverse?finishFoot:{width:0,stagger:0,toe:0})};
    separateLandings(id,contacts,initial,lead,.151+builds[id].stance*.59,builds[id].step);
    const at=(k:number)=>k<0?initial:contacts[k];
    const beats=[0];
    for(let k=0;k<count;k++){
      const walk=k>=a&&k<count-b;
      const turn=k<a?Math.abs(start)/a:Math.abs(finish)/b;
      const bias=gaitStyle[id].bias*(k%2?-lead:lead);
      const period=(walk?.445*Math.sqrt(spacing/nominal):Math.max(.355,.268+.456*turn)*(id===4?1.08:id===7?1.09:1))
        *(1+bias+(walk&&k===count-b-1?.095:0));
      const cadence=(.63+.37*spans[k].phrase.tempo)*(walk?.62+.38*spans[k].stride:1);
      beats.push(beats[k]+period*manner[id].pace*cadence*(1+.028*Math.sin(k*2.52+id)));
    }
    return {count,lead,path,headingAt,at,beats,a,b,length:beats[count],from,spans,spacing};
  }
  return {out:leg(false),back:leg(true),job,heading};
}
const plans=new Map<Role,ReturnType<typeof plan>>();
export function itinerary(id:Role){
  if(!plans.has(id))plans.set(id,plan(id));
  return plans.get(id)!;
}

export function follow(id:Role,elapsed:number,dwell:number,accent=0,plan=itinerary(id)){
  const {out,back,heading,job}=plan;
  const returning=elapsed>out.length+dwell*.5;
  const route=returning?back:out;
  const {a,b,count,lead,path,headingAt,at,beats}=route;
  const t=elapsed-(returning?out.length+dwell:0);
  let k=0;
  while(k<count-1&&t>beats[k+1])k++;
  const duration=beats[k+1]-beats[k];
  const phase=MathUtils.clamp((t-beats[k])/duration,0,1);
  // Match phase velocity across unequal step durations. Without this,
  // going from a slow loaded step straight into a quick placement can
  // double the speed of the pelvis in a single frame.
  const entry=k>0?2*duration/(beats[k+1]-beats[k-1])-1:0;
  const exit=k+1<count?2*duration/(beats[k+2]-beats[k])-1:0;
  const eased=phase+phase*(1-phase)*((1-phase)*entry-phase*exit);
  const gait=gaitStyle[id];
  // A small change of phrasing per outing, zero velocity correction at contact.
  const beat=route.spans[k];
  const s=eased+(.018*accent*Math.cos(k*2.23+id)+beat.hang*.47)*Math.sin(eased*Math.PI)**2;
  const p=k+s,style=manner[id],side=k%2?-lead:lead;
  const walking=smooth(p,a-.55,a+.6)*(1-smooth(p,count-b-.56,count-b+.55));
  const envelope=smooth(p,0,.8)*(1-smooth(p,count-.82,count));
  const body=path(p);
  // Smooth the heading across step boundaries, including the change
  // from the planted turn into the curved aisle. Never average raw angles.
  function facing(at:number){
    if(!envelope)return body.yaw;
    let total=0;
    for(let i=-4;i<=4;i++) total+=headingAt(at+i*.22)-body.yaw;
    return body.yaw+total/9*smooth(p,0,.8)*(1-smooth(p,count-.8,count));
  }
  const pivot=1-walking;
  const yaw=facing(p);
  const steering=angle(facing(p+.35)-facing(p-.35));
  const plant=(gait.plant+.035*pivot)*beat.plant*.82;
  const flight=MathUtils.clamp((s-plant)/(1-1.74*plant),0,1);
  const arc=smooth(flight,0,1);
  // Keep the ankle nearly stationary through the compression of the
  // planted knee. The leg starts accelerating well before mid-swing.
  const advance=MathUtils.lerp(arc,MathUtils.smootherstep(flight,0,1),.29);
  const sample=footCapture(k%4,advance);
  const curve=beat.phrase.sample(flight);
  const gate=Math.sin(Math.PI*flight)**2;
  // The spline through measured samples does not interpolate its end
  // keys. Gate both residuals so even the rolling heel lands exactly.
  const progress=advance+gate*(.082*walking*(sample.advance-advance)
    +(.21+.21*walking)*(curve.travel-advance));
  function foot(sign:number){
    const swing=side===sign;
    const before=at(k-(swing?2:1)),after=swing?at(k):before;
    const toe=MathUtils.lerp(before.toe,after.toe,advance);
    const rotation=before.yaw+angle(after.yaw-before.yaw)*advance+sign*toe;
    let x=MathUtils.lerp(before.x,after.x,progress)-body.x;
    let z=MathUtils.lerp(before.z,after.z,progress)-body.z;
    const gate=swing&&flight>0&&flight<1?Math.sin(arc*Math.PI):0;
    const track=MathUtils.lerp(before.track,after.track,advance);
    // The trailing heel leaves the ground while the toe still supports
    // the body. Continue that rotation into swing without a pause.
    const toeOff=swing?1-smooth(s,.13,.61):smooth(s,.67,1);
    const heel=swing?smooth(s,.545,.90):1-smooth(s,0,.26);
    const beforeRoll=route.spans[Math.max(0,k-1)].roll,afterRoll=route.spans[Math.min(count-1,k+1)].roll;
    const roll=(toeOff*(swing?beat.roll:afterRoll)*.241-heel*(swing?beat.roll:beforeRoll)*.14)*walking*gait.roll;
    // Sweep the passing boot just outside the planted instep.
    // A chord across a tight bend cuts through the other boot.
    // Carry the swinging leg around the same bend as the body.
    if(swing&&k>a&&k<count-b-1){
      const mid=path(k+.5);
      x+=gate*(mid.x-(before.x+after.x)*.5);
      z+=gate*(mid.z-(before.z+after.z)*.5);
    }
    const width=MathUtils.lerp(before.width,after.width,progress);
    const stagger=MathUtils.lerp(before.stagger,after.stagger,progress);
    const clearance=(Math.max(.015,.167-style.track*2)+.11*Math.abs(steering))*gate*walking
      +gate*gate*(.006+.017*Math.tanh((curve.arc*.47-.006)/.017));
    return {x:x*Math.cos(yaw)-z*Math.sin(yaw)+sign*clearance,z:x*Math.sin(yaw)+z*Math.cos(yaw),width,stagger,
      yaw:angle(rotation-yaw),track,home:MathUtils.lerp(before.home,after.home,advance),
      lift:gate*style.lift*beat.height*(.016+walking*(.014+.018*Math.max(0,sample.height))+.007*curve.height),
      pitch:roll+gate*(.034*sample.pitch+curve.pitch*(.046+.071*walking))*gait.roll,
      knee:gate*.031*Math.tanh(curve.knee*15)};
  }
  // Load the standing leg *before* the other boot clears the floor.
  // During a pivot the pelvis stays over the support longer. The ribs
  // lead the turn while the arms trail the change of direction.
  const transfer=smooth(p,-.01,.29)*(1-smooth(p,count-.47,count));
  // Keep the centre crossing gradual even on short turning steps.
  // A steep change here snaps both elbows as the shoulders move sideways.
  const load=Math.sin(Math.PI*(s+.08));
  const weight=MathUtils.lerp(1,beat.weight+.17*Math.tanh(curve.weight/.04),gate);
  const loadIn=smooth(t,-.31,-.015)*(1-smooth(t,.015,.19));
  const settle=smooth(t,route.length-.19,route.length+.055)*(1-smooth(t,route.length+.055,route.length+.39));
  const trailing=count%2?lead:-lead;
  const pressure=-side*load*(.74+.12*pivot+.17*(1-load*load))*transfer*weight
    -.32*lead*loadIn+.18*trailing*settle;
  const motion=strideCapture(id,[0,.25,.5,.75,1],(k%4+s)/4,lead>0);
  const pulse=Math.cos(Math.PI*p)*lead;
  const stride=envelope*(.29+.71*walking);
  const travel=walking*envelope;
  const bend=Math.sin(Math.PI*(s-.066))**2;
  motion.rise=motion.rise*.44*walking+.008*envelope*bend;
  motion.pitch=motion.pitch*stride+gait.lean*envelope;
  motion.lean=motion.lean*stride-.037*steering*envelope;
  motion.roll=motion.roll*.58*stride+.031*pressure;
  // The left foot trails at beat zero for a left lead. Its hip goes
  // back while its shoulder swings forward with the other leg.
  motion.twist=motion.twist*.51*stride+pulse*(.132*travel-.052*stride)-.087*steering*envelope;
  motion.shoulders=motion.shoulders*.64*stride+pulse*(.066*stride-.144*travel)+.20*steering*envelope;
  motion.arms=motion.arms.map((v,i)=>{
    const pendulum=Math.cos(Math.PI*(p-gait.delay-i*.044))*lead*(i?-1:1);
    const amplitude=gait.swing[i]*style.arm*(1+.085*accent);
    return travel*.115+stride*(.36*v+pendulum*amplitude*.162)+envelope*(gait.carry[i]*.83+(i?1:-1)*.109*steering);
  });
  motion.hands=motion.hands.map((v,i)=>envelope*(.012+v*.65+gait.carry[i]*(1+.12*accent)));
  const visit=elapsed-out.length;
  const rest=smooth(visit,-.57,.31)*(1-smooth(visit,dwell-.51,dwell+.11));
  const examine=rest*(.46+.54*smooth(visit,.19,dwell*.38));
  const u=visit/dwell;
  const check=smooth(visit,-.21,.72)-smooth(u,.71,.99);
  const scan=job.scan*rest*(.65-.82*smooth(u,.31,.60));
  const tilt=.032+(job.tilt+.061)*examine;
  motion.pitch+=check*({1:.126,2:.114,4:.158,5:.122,7:.147,9:.109})[id];
  motion.shoulders+=Math.sign(job.scan)*.085*check;
  const upright=smooth(elapsed,-.14,.69)*(1-smooth(elapsed,out.length+dwell+back.length-.74,out.length+dwell+back.length+.11));
  // The head sights the next stretch of aisle before the hips start to
  // pivot. Spread a sharp change of heading over the neighbouring steps.
  let gaze=0;
  for(let i=-6;i<=6;i++)gaze+=(headingAt(p+.4+i*.265)-yaw)/13;
  return {steps:{beat:p,departure:a,arrival:b,count,lead},x:body.x,z:body.z,yaw:angle(yaw-heading),left:foot(1),right:foot(-1),
    // Upright free swing blends out before reaching for a tool.
    balanceOffset:0,swingWeight:envelope*(.54+.46*walking),
    accent:{swing:1+gate*(beat.swing-1),rise:gate*.009*Math.tanh(curve.rise*49),
      hand:side*gate*.072*Math.tanh(curve.hand/.072),turn:gate*beat.hang},
    joints:motion.arms.map((value,i)=>({upper:-.335+1.52*(value-.115*travel-.83*gait.carry[i]*envelope),
      flex:.68+motion.hands[i],lag:0,carry:0})),
    motion,style,returning,walking,support:pressure+rest*.48*Math.sign(job.scan),
    shift:MathUtils.lerp(gait.shift,.036,walking),
    compression:envelope*(1-bend)*(.84+.32*pivot)+.37*loadIn+.47*settle,
    gaze:gaze+scan,tilt,observe:examine,glove:0,stretch:0,upright,gauge:rest,bench:{at:visit,dwell},
    desk:job.desk};
}
