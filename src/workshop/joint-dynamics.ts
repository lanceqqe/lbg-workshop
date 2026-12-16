// A motorised upper body riding on the foot planner. In world space the
// shoulder on the outside of a turn has to accelerate further than its mate.
import { MathUtils, Quaternion, Vector3 } from 'three';
import { cubicSample } from './capture-spline';
import type { RevoluteImpulseJoint, RigidBody } from '@dimforge/rapier3d-compat';
import { follow, type Role, type Route } from './rounds';

type Rapier=typeof import('@dimforge/rapier3d-compat')['default'];
let engine:Rapier|undefined;
let loading:Promise<void>|undefined;
export function initDynamics(){
  if(new URLSearchParams(location.search).get('physics')==='off')return;
  return loading??=import('@dimforge/rapier3d-compat').then(async({default:R})=>{
    await R.init();
    engine=R;
    document.documentElement.dataset.joints='rapier';
  }).catch(error=>console.warn('Rapier unavailable, using animated poses',error));
}

type Pose=ReturnType<typeof follow>;
const hz=90;
const lateral=new Vector3(1,0,0),vertical=new Vector3(0,1,0),forward=new Vector3(0,0,1);
function simulate(R:Rapier,id:Role,route:Route,dwell:number,accent:number,rate:number){
  const world=new R.World({x:0,y:-9.81,z:0});
  world.timestep=1/hz;
  world.numSolverIterations=6;
  const {heading}=route;
  const initial=follow(id,0,dwell,accent,route);
  const mass=initial.style.load;
  const q=new Quaternion().setFromAxisAngle(vertical,heading);
  const origin=new Vector3(0,.94,0);
  const root=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setRotation(q).setTranslation(0,.94,0));
  function link(offset:Vector3,size:number,kg:number){
    const p=offset.applyQuaternion(q).add(origin);
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x,p.y,p.z).setRotation(q).setCanSleep(false));
    // Joint constraints only. The bench and foot contacts remain under IK.
    world.createCollider(R.ColliderDesc.capsule(size*.37,size*.13).setMass(kg*mass).setCollisionGroups(0),body);
    return body;
  }
  function hinge(parent:RigidBody,child:RigidBody,a:Vector3,b:Vector3,axis:Vector3,min:number,max:number){
    const joint=world.createImpulseJoint(R.JointData.revolute(a,b,axis),parent,child,true) as RevoluteImpulseJoint;
    joint.setLimits(min,max);
    return joint;
  }
  const torso=link(new Vector3(0,.25,0),.50,31);
  const spine=hinge(root,torso,new Vector3(),new Vector3(0,-.25,0),forward,-.16,.16);
  const arms=[1,-1].map(side=>{
    const x=side*(.19+.04*(mass-1));
    const upper=link(new Vector3(x,.34,0),.30,2.2);
    const lower=link(new Vector3(x,.045,0),.29,1.85);
    const shoulder=hinge(torso,upper,new Vector3(x,.24,0),new Vector3(0,.15,0),lateral,-.81,.61);
    const elbow=hinge(upper,lower,new Vector3(0,-.15,0),new Vector3(0,.145,0),lateral,-1.65,0);
    return {upper,lower,shoulder,elbow};
  });
  const relative=new Quaternion(),childQ=new Quaternion();
  function angle(parent:RigidBody,child:RigidBody,axis:Vector3){
    relative.copy(parent.rotation()).invert().multiply(childQ.copy(child.rotation()));
    return 2*Math.atan((axis.x*relative.x+axis.z*relative.z)/relative.w);
  }
  const frames:number[][]=[];
  function tick(time:number){
    const w=follow(id,time,dwell,accent,route);
    q.setFromAxisAngle(vertical,heading+w.yaw);
    origin.set(w.shift*w.support*mass,.94+w.motion.rise-.015*w.compression,0).applyQuaternion(q);
    origin.x+=w.x;origin.z+=w.z;
    root.setNextKinematicTranslation(origin);
    root.setNextKinematicRotation(q);
    spine.configureMotorPosition(-.058*w.support,510/mass,36);
    const goals=arms.map(({shoulder,elbow},i)=>{
      const {upper,flex:bend}=w.joints[i];
      const target=-upper;
      shoulder.configureMotorPosition(target,139/mass,16);
      elbow.configureMotorPosition(-bend,212/mass,20);
      return {target,bend};
    });
    world.step();
    const row=[angle(root,torso,forward)+.058*w.support];
    arms.forEach(({upper,lower},i)=>{
      row.push(goals[i].target-angle(torso,upper,lateral),-angle(upper,lower,lateral)-goals[i].bend);
    });
    return row;
  }
  // Cache fixed ticks, not display frames. Seeking backwards reuses the
  // same simulation and a new visit starts at rest with its own timing.
  for(let i=0;i<36;i++)tick(0);
  return {dispose:()=>world.free(),sample(t:number){
    const frame=t*rate*hz,k=Math.floor(frame);
    while(frames.length<=k+3)frames.push(tick(frames.length/(rate*hz)));
    // A soft constraint acts through tissue, not instantaneously on the
    // suit. Reconstruct the fixed ticks with a symmetric low-pass spline.
    const u=frame-k;
    return frames[k].map((_,i)=>{
      const p=(n:number)=>frames[Math.max(0,k+n)][i];
      const mean=(n:number)=>(p(n-1)+2*p(n)+p(n+1))*.25;
      const a=mean(-1),b=mean(0),c=mean(1),d=mean(2);
      return cubicSample(a,b,c,d,u);
    });
  }};
}
const active=new Map<Role,{route:Route;rig:ReturnType<typeof simulate>}>();
export function applyDynamics(w:Pose,id:Role,route:Route,time:number,dwell:number,accent:number,rate:number){
  if(!engine||time<=0||!w.upright)return;
  let entry=active.get(id);
  if(!entry||entry.route!==route){
    entry?.rig.dispose();
    entry={route,rig:simulate(engine,id,route,dwell,accent,rate)};
    active.set(id,entry);
  }
  const state=entry.rig.sample(time);
  const free=MathUtils.smoothstep(time,0,.55)*MathUtils.smoothstep(w.upright,.36,1);
  const response=(i:number,limit:number)=>limit*Math.tanh(state[i]/limit)*free;
  const tilt=response(0,.105);
  w.motion.lean+=.63*tilt;
  // Counter the lateral displacement of the upper mass over the planted boot.
  w.balanceOffset=.115*tilt;
  // Both shoulders experience the same braking force. Keep the reflex
  // small while letting the two arms lag independently through a turn.
  const common=(state[1]+state[3])*.5;
  const recoil=.045*Math.tanh(common/.12);
  const swing=.075*Math.tanh((state[1]-state[3])/.46);
  for(let i=0;i<2;i++){
    const joint=w.joints[i];
    joint.lag=free*(recoil+(i?-swing:swing));
    joint.carry=response(2+2*i,.053);
    joint.upper+=joint.lag;
    joint.flex+=joint.carry;
    w.motion.arms[i]+=.50*response(1+2*i,.18);
    w.motion.hands[i]+=.33*response(2+2*i,.14);
  }
}
