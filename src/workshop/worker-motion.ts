import { AnimationClip, AnimationMixer, Bone, Group, LoopOnce, MathUtils, Quaternion, Vector3 } from 'three';
import { CaptureRotation, CaptureOffset } from './capture-spline';
import type { Role } from './rounds';
import type { ServiceStep } from './service-walk';
import { limitJoint } from './joint-limit';
import data from './winder-clips.json';

// Baked Worker actions from tools/winder-blender.py. Independent masks let
// one hand start reaching while the other is still following the turn.
const smooth=MathUtils.smoothstep;
const up=new Vector3(0,1,0);
const sides=['l','r'] as const;
const masks=['body',...sides] as const;
type Take=keyof typeof data;
function actionTracks(take:Take){
  return Object.entries(data[take]).map(([key,values])=>{
    const translation=key==='offset';
    const n=values.length/(translation?3:4);
    const times=Array.from({length:n},(_,i)=>i/60);
    // The Blender bake keeps consecutive keys in the same quaternion
    // hemisphere, including the wraparound key of each two-step stride.
    const track=translation?new CaptureOffset('pelvis.position',times,values.map(v=>v/100000)):
      new CaptureRotation(key+'.quaternion',times,values.map(v=>v/32767));
    track.loop=take==='Stride'||take==='QuickStep';
    return track;
  });
}
export type CapturedArm={upper:Vector3;lower:Vector3;wrist:number};
export type CapturedPose=ReturnType<ReturnType<typeof workerMotion>>;

// Crossing the aisle with a full leather bib gives less rotation at the
// upper arm than a shirt sleeve. Mix the two recorded strides in foot phase.
const actors={
  1:{quick:.08,arm:.86,rest:.054,delay:.036},
  2:{quick:.78,arm:1.04,rest:-.027,delay:-.016},
  4:{quick:.18,arm:.91,rest:.068,delay:.048},
  5:{quick:.36,arm:1,rest:.016,delay:.018},
  7:{quick:.62,arm:.97,rest:.042,delay:.027},
  9:{quick:.29,arm:1.09,rest:-.011,delay:-.01},
};
export function workerMotion(bone:(name:string)=>Bone,id:Role){
  const style=actors[id];
  // Sample on an isolated copy of the animated chains. IK can then modify
  // the visible rig without feeding last frame's corrections into the mixer.
  const rig=new Group();
  const copy:Record<string,Bone>={};
  function duplicate(original:Bone){
    if(!copy[original.name]){
      const joint=original.clone(false);
      copy[joint.name]=joint;
      const parent=original.parent;
      (parent instanceof Bone?duplicate(parent):rig).add(joint);
    }
    return copy[original.name];
  }
  for(const key of Object.keys(data.Stride))if(key!=='offset')duplicate(bone(key));
  const mixer=new AnimationMixer(rig);
  function bind(take:Take){
    const tracks=actionTracks(take);
    return masks.map(mask=>{
      const selected=tracks.filter(track=>{
        const arm=track.name.includes('arm.');
        return mask==='body'?!arm:arm&&track.name.startsWith(mask+'_');
      });
      if(!selected.length)return;
      const clip=new AnimationClip(take+'-'+mask,-1,selected);
      const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play();
      action.paused=true;
      return (phase:number,weight:number)=>{
        action.time=phase*clip.duration;
        action.setEffectiveWeight(weight);
      };
    });
  }
  const stride=bind('Stride'),quick=bind('QuickStep'),left=bind('PivotL'),right=bind('PivotR');
  const reach=[bind('ReachL')[1]!,bind('ReachR')[2]!];
  const legs=sides.map(s=>{
    const shin=copy[s+'_shin'],foot=copy[s+'_foot'];
    const thigh=copy[s+'_thigh'];
    const pole=new Vector3(),toe=new Vector3(),axis=new Vector3();
    return {pole,pitch:0,clearance:0,sample(){
      // Extract the bend plane before replacing the endpoint with a footprint.
      axis.copy(foot.position).applyQuaternion(shin.quaternion).add(shin.position);
      const ankle=toe.copy(axis).applyQuaternion(thigh.quaternion).add(thigh.position)
        .applyQuaternion(copy.pelvis.quaternion);
      this.clearance=Math.max(0,ankle.y+copy.pelvis.position.y+.824);
      axis.normalize();
      // When the captured leg is straight the measured knee plane is
      // undefined. Preserve its length as confidence through the IK pass.
      pole.copy(shin.position).addScaledVector(axis,-shin.position.dot(axis))
        .applyQuaternion(thigh.quaternion).applyQuaternion(copy.pelvis.quaternion);
      toe.set(0,0,1).applyQuaternion(foot.quaternion).applyQuaternion(shin.quaternion)
        .applyQuaternion(thigh.quaternion).applyQuaternion(copy.pelvis.quaternion);
      this.pitch=Math.asin(MathUtils.clamp(-toe.y,-1,1));
    }};
  });
  const arms=sides.map((s,i)=>{
    const upper=copy[s+'_upper_arm'],lower=copy[s+'_forearm'],hand=bone(s+'_hand');
    const side=i?-1:1;
    const shoulder=side*(bone(s+'_upper_arm').position.x+bone(s+'_clavicle').position.x);
    const a=lower.position.length(),b=hand.position.length();
    const ease={1:.268,2:.222,4:.265,5:.238,7:.248,9:.25}[id];
    const hip={1:.312,2:.295,4:.294,5:.295,7:.299,9:.283}[id];
    function outside(direction:Vector3,bound:number,weight:number){
      const x=side*direction.x;
      const goal=MathUtils.lerp(x,-limitJoint(-x,-bound,.093),weight);
      const scale=Math.sqrt((1-goal*goal)/Math.max(.00001,1-x*x));
      direction.set(goal*side,direction.y*scale,direction.z*scale);
    }
    return {upper:new Vector3(),lower:new Vector3(),wrist:0,sample(moving:number,walking:number,release:number){
      this.upper.copy(lower.position).normalize().applyQuaternion(upper.quaternion);
      this.lower.copy(hand.position).normalize().applyQuaternion(lower.quaternion).applyQuaternion(upper.quaternion);
      const free=smooth(release,id===5?.49:.61,.981);
      // Relax at the destination instead of freezing mid swing. Carry a
      // little flex in the elbow and a different amount of space at each hip.
      const bend=style.rest+(i?-.021:.016);
      const rest=1-moving;
      const swing=(style.arm-.79)*walking;
      this.upper.z+=free*(swing*(this.upper.z+.16)-.23*bend);
      this.lower.z+=free*(swing*(this.lower.z-.24)+bend);
      this.upper.lerp(neutral.set((i?-1:1)*.204,-.978,-.125-bend*.42),free*rest);
      this.lower.lerp(neutral.set((i?-1:1)*.019,-.97,.227+bend),free*rest);
      this.upper.normalize();this.lower.normalize();
    },clearCoat(release:number){
      // The performer wore a close-fitting suit. Retarget the arm swing
      // to the wearer's actual yoke and glove width. Preserve the arc in
      // the sagittal plane, letting the hand cross in front of the hip.
      const weight=smooth(release,.5,.89);
      if(weight===0)return;
      const swing=this.upper.z;
      const abduction=.011*side*swing-.024*swing*swing;
      outside(this.upper,(ease+abduction-shoulder)/a,weight);
      const fore=shoulder+side*a*this.upper.x;
      const z=a*this.upper.z+b*this.lower.z;
      const room=.037*smooth(z,.115,.235)+.024*smooth(-z,.035,.16);
      outside(this.lower,MathUtils.clamp((hip-room-fore)/b,-.58,.44),weight);
    }};
  });
  const neutral=new Vector3();
  const twist=new Quaternion();
  return (walk:ServiceStep)=>{
    const {beat,departure,arrival,count,lead}=walk.steps;
    const start=beat<departure+1;
    const pivot=start?Math.min(1,beat/departure):Math.max(0,1-(count-beat)/arrival);
    const direction=start?lead:-lead;
    const moving=smooth(beat,0,.85)*smooth(count-beat,0,.83);
    const walking=smooth(beat,departure-.67,departure+.78)*smooth(count-beat,arrival-.66,arrival+.86);
    const phase=MathUtils.euclideanModulo(beat+(lead<0?1:0)-style.delay+walk.accent.turn*.48,2)/2;
    const turn=.5+.5*direction*moving;
    for(const [index,mask] of masks.entries()){
      const release=mask==='body'?1:walk.hands[id===5?2-index:index-1];
      const gather=1-smooth(release,.62,.988);
      if(mask!=='body')reach[index-1](MathUtils.clamp((1-release)/.66,0,1),gather);
      const free=1-gather;
      const brisk=mask==='body'?style.quick:Math.min(.33,style.quick);
      stride[index]!(phase,walking*free*(1-brisk));
      quick[index]!(phase,walking*free*brisk);
      left[index]!(pivot,turn*(1-walking)*free);
      right[index]!(pivot,(1-turn)*(1-walking)*free);
    }
    mixer.update(0);
    for(const leg of legs)leg.sample();
    for(const [i,arm] of arms.entries()){
      arm.sample(moving,walking,walk.hands[id===5?1-i:i]);
      const side=i?-1:1,release=walk.hands[id===5?1-i:i],joint=walk.joints[i];
      const loose=smooth(release,.76,.99);
      const swing=walking*loose;
      const bias=swing*(side*.32*walk.accent.hand+(walk.accent.swing-1)*(arm.upper.z+.16));
      // The captured arm crosses the hip at its own speed. Carry a
      // little of the simulated shoulder recoil through the elbow, then
      // let the wrist finish the arc after the forearm changes direction.
      const amplitude=1.09-.46*style.quick;
      const past=side*lead*Math.sin(Math.PI*(beat-style.delay-.043));
      const momentum=.4*loose*(.38+.62*walking);
      const extension=swing*amplitude*(.008+.43*(arm.upper.z+.16));
      // Keep the captured elbow shape. Add the same counter-swing to
      // both segments, with a small lag at the wrist. The turn and the
      // reach masks must completely suppress it at either workstation.
      const arc=side*lead*swing*style.arm*(.054+.036*walk.style.arm);
      const phaseAngle=Math.PI*(beat-style.delay);
      arm.upper.z+=bias+extension+momentum*joint.lag+arc*Math.cos(phaseAngle);
      arm.lower.z+=bias*.68+1.17*extension+momentum*(joint.lag+joint.carry)+.031*past*swing
        +arc*Math.cos(phaseAngle-.17);
      arm.upper.x+=side*.036*swing;
      arm.lower.x-=side*(.097+.041*arm.lower.z)*swing;
      arm.wrist=.091*past*swing+.46*joint.carry*loose;
      arm.upper.normalize();arm.lower.normalize();
      arm.clearCoat(walk.hands[id===5?1-i:i]);
    }
    const weight=moving*(1-walk.gauge);
    // Keep the eyes ahead of the shoulders without doubling the recorded
    // turn under the world-space route heading.
    twist.setFromAxisAngle(up,walk.gaze*.5);
    return {weight,walking,arms,legs,hip:copy.pelvis,spine:copy.spine.quaternion,
      chest:copy.chest.quaternion,head:twist.multiply(copy.head.quaternion)};
  };
}
