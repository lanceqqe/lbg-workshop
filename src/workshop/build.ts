import type { CapturedPose } from './worker-motion';
import { clearance, footWidth } from './footprints';
import { MathUtils, Quaternion, Vector3, type Bone } from 'three';
import type { ServiceStep } from './service-walk';
import type { Trade } from './bench-mechanism';

// Measurements in the unscaled pattern. Shoulder breadth, ribcage depth,
// waist ease, paunch, upper arm, stance and habitual forward lean.
export const builds={
  1:{yoke:1.045,chest:1.06,waist:1.24,belly:.061,arm:1.09,stance:.019,step:.026,lean:.038},
  2:{yoke:.922,chest:.92,waist:.928,belly:-.009,arm:.89,stance:-.048,step:-.052,lean:-.021},
  4:{yoke:1.154,chest:1.119,waist:1.03,belly:.008,arm:1.21,stance:.043,step:.055,lean:.022},
  5:{yoke:1,chest:1,waist:1,belly:0,arm:1,stance:-.018,step:.042,lean:0},
  7:{yoke:.97,chest:.95,waist:1.116,belly:.033,arm:.96,stance:-.028,step:.034,lean:.006},
  9:{yoke:1.074,chest:1.042,waist:.963,belly:.003,arm:1.085,stance:.004,step:-.064,lean:-.009},
};
type Role=Trade|5;
const ease=MathUtils.smoothstep;
const bell=(x:number)=>Math.exp(-x*x);

// Humerus and forearm measured in the unscaled rig. Both used to be
// 239 mm, leaving the elbow well above the waist even at full extension.
// The distance to the grip is solved separately, from the wrist forward.
const reach={
  1:[.275,.246],2:[.272,.245],4:[.279,.246],5:[.275,.248],7:[.276,.241],9:[.287,.253],
};

// Uncurl the upper thorax over the planted hip. Preserve the recorded
// shoulder counter-rotation and the forward bow at the measuring desk.
export function carriage(spine:Bone,chest:Bone,id:Role,step:ServiceStep){
  const upright=step.upright*(1-step.observe);
  const work=1-step.release;
  const pitch=({1:.062,2:.012,4:.052,5:.034,7:.046,9:.039})[id]*upright;
  const poise=({1:.032,2:.008,4:.024,5:.041,7:.04,9:.018})[id]*work;
  const forward=(.048+.34*builds[id].lean)*step.walking;
  spine.rotateX(forward-pitch*.86-poise*.74);
  chest.rotateX(-pitch*.23-poise*.46);
  // Preserve a small counter-turn after the recorded torso is blended
  // over the pelvis. Both shoulders stay quiet as the last boot gathers.
  const swing=step.walking*step.steps.lead*Math.cos(Math.PI*step.steps.beat);
  spine.rotateY(-.046*step.style.turn*swing);
}

export function widthAt(id:Role,h:number){
  const shape=builds[id], chest=ease(h,-.23,.073);
  return MathUtils.lerp(shape.waist,shape.yoke,chest);
}
export function depthAt(id:Role,h:number,z:number){
  const shape=builds[id];
  const waist=bell((h+.183)/.174);
  const upper=ease(h,-.27,.014);
  return z*(1+(shape.chest-1)*upper+.47*(shape.waist-1)*waist)
    +shape.belly*waist*ease(z,.01,.111);
}

// The free foot can reset after a stroke. Finish the adjustment before the
// next stroke or a stop, so the machine never freezes a boot in mid-air.
const weightShift={
  1:{drop:.021, sway:.039, lift:.014, step:.032, release:.59},
  2:{drop:.018, sway:.052, lift:.015, step:.041, release:.74},
  4:{drop:.037, sway:.035, lift:.010, step:.022, release:.64},
  5:{drop:.013, sway:.026, lift:.012, step:.024, release:.46},
  7:{drop:.025, sway:.034, lift:.013, step:.025, release:.67},
  9:{drop:.019, sway:.046, lift:.012, step:.033, release:.77},
};

export function stance(bone:(key:string)=>Bone,id:Role){
  const shape=builds[id], movement=weightShift[id];
  const pelvis=bone('pelvis'),rest=pelvis.position.clone();
  const legs=(['l','r'] as const).map((name,i)=>{
    const sign=i?-1:1;
    const arm=bone(name+'_upper_arm');
    arm.position.x+=sign*.176*(shape.yoke-1);
    arm.position.y+=(shape.arm-1)*.054+.005;
    arm.position.z-=.006;
    bone(name+'_forearm').position.setLength(reach[id][0]);
    bone(name+'_hand').position.setLength(reach[id][1]);
    const thigh=bone(name+'_thigh'), shin=bone(name+'_shin'), foot=bone(name+'_foot');
    // The trouser weights refer to the original femur and tibia. Move
    // the footprints, never the bind offsets of the knee or hip.
    const target=rest.clone().add(thigh.position).add(shin.position).add(foot.position);
    target.x=sign*(.151+shape.stance*.59);
    target.z+=sign*shape.step;
    return {sign,thigh,shin,foot,target,ankle:new Vector3(),a:shin.position.length(),b:foot.position.length(),
      upper:shin.position.clone().normalize(),lower:foot.position.clone().normalize()};
  });
  const axis=new Vector3(), knee=new Vector3(), pole=new Vector3(), direction=new Vector3();
  const lateral=new Vector3(1,0,0),up=new Vector3(0,1,0),turn=new Quaternion();
  const hipInverse=new Quaternion(), inverse=new Quaternion();

  return (weight:number,side:number,phase:number,walk?:ServiceStep,captured?:CapturedPose)=>{
    const reset=walk?.task.adjust??0;
    const start=movement.release-.13;
    const sinceRelease=(phase%1-start)/(1-start);
    const settle=ease(sinceRelease,.09,.39), recover=ease(sinceRelease,.57,.91);
    const step=reset*(settle-recover);
    const swing=reset*(Math.sin(Math.PI*settle)**2+Math.sin(Math.PI*recover)**2);
    const load=MathUtils.lerp(weight,.84,reset*ease(sinceRelease,0,.18)*(1-ease(sinceRelease,.77,.99))*.74);
    const off=walk?.release??0;
    const walking=1-off;
    const support=walk?.support??0, compression=walk?.compression??0;
    const gait=walk?.motion,loadScale=walk?.style.load??1;
    pelvis.position.set(rest.x+(walk?.balanceOffset??0)+side*(load-.39)*movement.sway*walking+(walk?.shift??0)*support*loadScale,
      rest.y-.011-movement.drop*load*walking-.013*off-.013*compression*loadScale+(gait?.rise??0)+.007*support*support,
      rest.z-.001+.018*weight*walking+.012*compression-(id===1?.051:id===4?.073:id===5?.024:0)*ease(off,.72,1));
    pelvis.rotation.set(.020*weight*walking+.024*compression,.029*side*(weight-.5)*walking+(gait?.twist??0),
      -.093*side*(load-.42)*walking+.039*support+(gait?.roll??0));
    if(captured && walk){
      const {weight:w,hip,legs:source}=captured;
      pelvis.quaternion.slerp(hip.quaternion,.61*w);
      pelvis.position.x+=w*(hip.position.x*.53+.009*walk.support);
      pelvis.position.z+=w*hip.position.z*.53;
      pelvis.position.y+=w*hip.position.y;
      for(const [i,foot] of [walk.left,walk.right].entries()){
        // The longer Worker boot limits roll. Fade back to the planner at
        // both ends of swing, keeping the contact edge fixed during support.
        const arc=ease(foot.lift,0,.026);
        const pitch=MathUtils.clamp(source[i].pitch,-.22,.64);
        foot.pitch+=pitch*.088*w*arc;
        foot.lift+=w*arc*Math.min(.007,source[i].clearance*.051);
      }
    }
    hipInverse.copy(pelvis.quaternion).invert();
    // Estimate the highest comfortable pelvis position from both ankle
    // constraints before solving either knee. A short step no longer needs
    // the same crouch as a long stride, and planted feet cannot float.
    const upright=walk?.upright??0;
    const stride=walk?.walking??0;
    // Bring the belt over the supporting ankle rather than keeping
    // the seated, hips-back position used to work the lever.
    pelvis.position.z-=walk?.setback??0;
    pelvis.position.z+=upright*(id===1?.048:id===4?.066:id===5?.023:0);
    const neutralHeight=pelvis.position.y;
    pelvis.position.y+=upright*(.029+.019*stride);
    // At mid-stance the centre of mass passes over the extended support
    // leg. Lower it during double support, even as the rear heel rises.
    // The leg reach below remains an upper bound on this trajectory.
    if(walk&&stride>0){
      const {target,thigh,a,b}=legs[0];
      const high=target.y-thigh.position.y+a+b-.0038;
      const transfer=Math.cos(Math.PI*(walk.steps.beat-.048))**2;
      const travel=.028+.004*shape.step+.005*(loadScale-1);
      pelvis.position.y=MathUtils.lerp(pelvis.position.y,high-travel*transfer+walk.accent.rise*.45,.97*stride);
    }
    for(const {sign,target,ankle:goal} of legs){
      const pitch=walk?(sign>0?walk.left.pitch:walk.right.pitch):0;
      goal.copy(target);
      if(sign!==side){
        goal.x+=sign*movement.step*step*.61*walking;
        goal.z-=movement.step*step*walking;
        goal.y+=movement.lift*swing*walking;
      }
      if(walk){
        const anchor=sign>0?walk.left:walk.right;
        goal.x=MathUtils.lerp(sign*footWidth(id,anchor),goal.x,anchor.home);
        goal.z=goal.z*anchor.home+sign*anchor.stagger;
        // Rotate around the contact edge of the boot, not its ankle.
        const edge=pitch>0?.226:-.074;
        goal.z+=edge*(1-Math.cos(pitch))+target.y*Math.sin(pitch);
        goal.applyAxisAngle(up,anchor.yaw);
        goal.x+=anchor.x;
        goal.z+=anchor.z;
        // While airborne, soften the switch of the rolling edge from
        // ball to heel. As the sole plants the exact edge takes over.
        const rounding=Math.min(.096,anchor.lift*4);
        const overlap=Math.max(0,rounding-Math.abs(Math.sin(pitch)));
        const support=rounding>0?.075*overlap*overlap/rounding:0;
        goal.y+=anchor.lift+Math.sin(pitch)*edge+support
          +target.y*(Math.cos(pitch)-1);
      }
    }
    if(walk&&(walk.left.lift>0||walk.right.lift>0)){
      const left=legs[0].ankle,right=legs[1].ankle;
      const gap=clearance(left.x-right.x,left.z-right.z,walk.left.yaw,walk.right.yaw);
      if(gap>-.036){
        const swing=ease(Math.max(walk.left.lift,walk.right.lift),0,.012);
        const margin=.03*swing;
        const overlap=Math.max(0,margin-Math.abs(gap+.006));
        const extra=swing*(Math.max(0,gap+.006)+(margin>0?overlap*overlap/(4*margin):0));
        if(walk.left.lift>0)left.x+=extra;
        else right.x-=extra;
      }
    }
    if(off>0){
      for(const {thigh,a,b,ankle:goal} of legs){
        const hip=direction.copy(thigh.position).applyQuaternion(pelvis.quaternion);
        const dx=goal.x-pelvis.position.x-hip.x,dz=goal.z-pelvis.position.z-hip.z;
        // Soften the knee under load, extend it during single support.
        const reserve=.0026+.005*compression;
        const height=goal.y-hip.y+Math.sqrt(Math.max(0,(a+b-reserve)**2-dx*dx-dz*dz));
        const margin=.014+upright*(.025-.019*stride);
        const overlap=Math.max(0,margin-Math.abs(pelvis.position.y-height));
        const supported=Math.min(pelvis.position.y,height)-overlap*overlap/(4*margin);
        pelvis.position.y=MathUtils.lerp(pelvis.position.y,supported,ease(off,0,.24));
      }
    }
    if(walk){
      const rise=pelvis.position.y-neutralHeight;
      walk.motion.hands[0]+=rise;walk.motion.hands[1]+=rise;
    }
    for(const {sign,thigh,shin,foot,a,b,upper,lower,ankle:goal} of legs){
      const pitch=walk?(sign>0?walk.left.pitch:walk.right.pitch):0;
      goal.sub(pelvis.position).applyQuaternion(hipInverse).sub(thigh.position);
      const distance=goal.length();
      axis.copy(goal).normalize();
      const reach=Math.min(distance,a+b-.00005);
      const along=(a*a-b*b+reach*reach)/(2*reach);
      const toe=walk?(sign>0?walk.left.yaw:walk.right.yaw):0;
      const track=walk?(sign>0?walk.left.knee:walk.right.knee):0;
      pole.set(sign*(.125-.11*upright+track*2.7),0,1).applyAxisAngle(up,toe*.56).applyQuaternion(hipInverse).addScaledVector(axis,-pole.dot(axis)).normalize();
      if(captured){
        direction.copy(captured.legs[sign>0?0:1].pole).applyQuaternion(hipInverse);
        direction.addScaledVector(axis,-direction.dot(axis));
        direction.multiplyScalar(1/Math.sqrt(direction.lengthSq()+.096**2));
        pole.lerp(direction,.32*captured.weight*ease(pole.dot(direction),.05,.72)).normalize();
      }
      knee.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
      thigh.quaternion.setFromUnitVectors(upper,direction.copy(knee).normalize());
      inverse.copy(thigh.quaternion).invert();
      direction.copy(axis).multiplyScalar(reach).sub(knee).applyQuaternion(inverse).normalize();
      shin.quaternion.setFromUnitVectors(lower,direction);
      // Counter leg rotations before applying the local heel and toe roll.
      foot.quaternion.copy(shin.quaternion).invert().multiply(inverse).multiply(hipInverse);
      if(walk)foot.quaternion.multiply(turn.setFromAxisAngle(up,sign>0?walk.left.yaw:walk.right.yaw))
        .multiply(turn.setFromAxisAngle(lateral,pitch));
    }
  };
}
