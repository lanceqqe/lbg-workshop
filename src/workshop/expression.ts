import { Euler, MathUtils, Quaternion, type SkinnedMesh, Bone, type Mesh } from 'three';
import { morphNormals } from './dynamic-normals';
import { draw } from './shift';
import type { ServiceStep } from './service-walk';
import type { Role } from './rounds';

const smooth=MathUtils.smoothstep;
const bell=(v:number)=>Math.exp(-v*v);

// The neutral asset blends the chin into the neck by height. In a working
// pose this stretches the jaw and leaves the beard ahead of the chin. Keep
// the mandible, ears and facial planes rigid, with the blend below the jaw.
export function bindJaw(face:SkinnedMesh,head:Bone){
  const skull=face.skeleton.bones.indexOf(head);
  const neck=face.skeleton.bones.indexOf(head.parent as Bone);
  const chest=face.skeleton.bones.indexOf(head.parent!.parent as Bone);
  if(Math.min(skull,neck,chest)<0)throw Error('Missing cervical chain');
  const {position:p,skinWeight:w,skinIndex:j}=face.geometry.attributes;
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    const border=1.55-.039*smooth(z,.034,.127)-.019*smooth(x,.021,.065);
    const jaw=smooth(y,border-.032,border+.043);
    const rigid=Math.max(jaw,smooth(z,.085,.121),smooth(x,.05,.068)*smooth(y,1.535,1.589));
    const base=(1-rigid)*(1-smooth(y,1.462,1.521));
    w.setXYZW(i,rigid,1-rigid-base,base,0);
    j.setXYZW(i,skull,neck,chest,0);
  }
}

// Work in the unrotated neck frame on each sample, so that a seek always
// yields the same pose. Keep the combined rotation of both joints intact.
export function neckFollow(head:Bone){
  const neck=head.parent!, desired=new Quaternion();
  const aim=new Euler(0,0,0,'YXZ'),body=new Quaternion();
  return {
    reset(){neck.quaternion.identity();},
    // Vestibular compensation during a turn. Counter some of the rotations
    // of hips and ribs, keeping small movement from the captured head.
    stabilize(yaw:number,pitch:number,amount:number){
      if(amount<=0)return;
      body.identity();
      for(let joint=neck.parent;joint instanceof Bone;joint=joint.parent)body.premultiply(joint.quaternion);
      desired.setFromEuler(aim.set(pitch,yaw,0,'YXZ')).premultiply(body.invert());
      head.quaternion.slerp(desired,amount);
    },
    apply(){
      desired.copy(head.quaternion);
      neck.quaternion.identity().slerp(desired,.32);
      head.quaternion.copy(neck.quaternion).invert().multiply(desired);
    },
  };
}

// Soft tissue has independent controls for sustained effort and breathing.
// No jaw translation is applied to the eye sockets.
export function expressionTargets(face:Mesh,id:number){
  const {position:p,landmark}=face.geometry.attributes;
  const concentration=p.clone(),breath=p.clone(),exhale=p.clone(),follow=p.clone();
  const attend=p.clone(),followBrow=p.clone(),relax=p.clone();
  attend.name='Reading · leading brow';
  followBrow.name='Reading · following brow';
  relax.name='Cheek lift and lip corners';
  follow.name='Lid follow';
  exhale.name="Part lips on exhale";
  concentration.name='Brow and cheek tension';
  breath.name='Breath and lip compression';
  for(let i=0;i<p.count;i++){
    const px=p.getX(i),py=p.getY(i),pz=p.getZ(i),s=Math.sign(px);
    const x=Math.abs(landmark.getX(i)),y=landmark.getY(i),z=landmark.getZ(i);
    const front=smooth(z,.088,.137);
    const inner=bell((x-.019)/.019)*bell((y-1.68)/.012)*front;
    const outer=bell((x-.047)/.021)*bell((y-1.678)/.011)*front;
    const cheek=bell((x-.046)/.024)*bell((y-1.633)/.021)*front;
    const lid=bell((x-.032)/.018)*bell((y-1.65)/.006)*front;
    const corner=bell((x-.023)/.011)*bell((y-1.562)/.012)*front;
    const lip=bell(x/.032)*bell((y-1.563)/.014)*front;
    const nose=bell((x-.014)/.009)*bell((y-1.603)/.009)*smooth(z,.147,.163);
    // A vertical glance carries the upper eyelid farther than the lower.
    // The full blink takes precedence over this signed corrective shape.
    const softRim=bell((x-.032)/.0135)*smooth(z,.133,.146);
    const upperLid=bell((y-1.664)/.0064),lowerLid=bell((y-1.654)/.0048);
    follow.setXYZ(i,px,py+softRim*(.00205*upperLid+.00063*lowerLid),
      pz+softRim*(-.00039*upperLid+.00022*lowerLid));
    const bias=1+.18*s*(id%2?1:-1);
    concentration.setXYZ(i,px+s*(.0011*corner-.0015*inner),
      py+bias*(.0018*cheek+.0012*lid-.0029*inner+.0011*outer+.00123*corner),
      pz+.0011*inner+.0015*cheek-.0012*corner);
    // The operator reads a mark with one brow leading. The pitch
    // target still controls the actual rim, even in a full blink.
    const asymmetry=s*(id===2||id===4||id===7?-1:1);
    const forehead=bell((x-.034)/.039)*bell((y-1.693)/.02)*front;
    const raised=.00315*inner+.00365*outer+.00143*forehead;
    const primary=smooth(px*(id===2||id===4||id===7?-1:1),-.009,.009);
    const bx=s*(.00068*outer+.00039*inner),by=raised+.00085*upperLid*softRim;
    const bz=-.00038*outer+.00051*inner-.00062*forehead;
    attend.setXYZ(i,px+bx*primary,py+by*primary,pz+bz*primary);
    followBrow.setXYZ(i,px+bx*(1-primary),py+by*(1-primary),pz+bz*(1-primary));
    // Smile is a lift of the cheek pad, contraction of the lower lid
    // and slight outward travel of the commissure, in that order.
    const dimple=bell((x-.03)/.016)*bell((y-1.574)/.019)*front;
    const cheekPad=bell((x-.042)/.028)*bell((y-1.612)/.032)*front;
    const side=1-.19*asymmetry;
    relax.setXYZ(i,px+s*side*(.00333*corner+.00152*dimple+.00135*cheekPad),
      py+side*(.0042*corner+.0029*dimple+.00315*cheekPad+.00115*lid+.0012*outer),
      pz+side*(-.0021*corner-.00062*dimple+.0029*cheekPad+.0012*lid+.0009*lip));
    const jaw=(1-smooth(y,1.5605,1.5635))*smooth(y,1.475,1.515)*smooth(z,.038,.125);
    const seam=bell((y-1.563)/.004)*bell(x/.021)*front;
    exhale.setXYZ(i,px-.0011*s*lip,py-.0034*jaw+.00052*lip+.00048*corner,pz-.0012*jaw-.0012*seam);
    breath.setXYZ(i,px+s*(.0011*nose-.0008*lip),py+.18*(1.5623-y)*lip-.00031*corner,pz+.0012*lip+.0005*nose);
  }
  face.geometry.morphAttributes.position!.push(concentration,breath,exhale,follow,attend,followBrow,relax);
  morphNormals(face.geometry);
  face.updateMorphTargets();
}

// A reading is a quick response to a change in focus. Release the mouth
// on the way back from the measuring bench. Short and long checks have
// different timing. All envelopes vanish before the next task takes over.
const response={
  // Resting cheek tone, brow travel and response after a measurement.
  1:[.16,.85,.67], 2:[.327,1,.56], 4:[.12,.6,.51],
  5:[.212,.86,.54], 7:[.257,1.08,.67], 9:[.131,.69,.38],
};
export function facialResponse(face:Mesh,id:Role,walk:ServiceStep,read:number,attention:number,delayed:number){
  const [rest,lift,acknowledge]=response[id];
  const w=face.morphTargetInfluences!;
  const {visit,pause}=walk.task;
  const {at,dwell}=walk.bench;
  const later=pause(.145),early=pause(-.025);
  const amplitude=draw(id,visit.cycle,223);
  const found=smooth(at,dwell-1.08,dwell-.48)*(1-smooth(at,dwell+.03,dwell+1.23));
  const weighing=Math.max(.87*read,.71*early.read,.64*attention,.53*early.inspect);
  const peak=Math.max(0,early.read-later.read,early.inspect-later.inspect);
  const brow=Math.min(.99, lift*(weighing+.48*peak+.36*walk.task.prepare));
  const relieved=rest+.14*later.rest+.12*later.inspect+.09*walk.walking
    +found*acknowledge*(.59+.47*amplitude);
  const trailing=lift*Math.max(.78*delayed,.71*later.read,.53*later.inspect);
  w[w.length-3]=1.19*brow*(1-.069*w[0]);
  w[w.length-2]=.57*trailing*(1-.054*w[0]);
  w[w.length-1]=Math.min(.93,relieved)*(1-.054*w[0]);
}
