import { MathUtils } from 'three';
import { manner } from './gait';
import type { Role } from './rounds';

type Placement={
  x:number;z:number;yaw:number;track:number;home:number;
  toe:number;width:number;stagger:number;
};
// All distances refer to the unscaled last in work-leather.ts. Test
// oriented oval soles. Keep the extra width at the ball of the foot.
export const bodyWidth={1:1.10,2:.90,4:1.17,5:1,7:.94,9:1.01};
function radius(sine:number,cosine:number,slope:number){
  const across=(cosine-slope*sine)*.072;
  const along=(sine+slope*cosine)*.156;
  return Math.sqrt(across*across+along*along);
}

// Minimum translation on the lateral axis separating the two ovals.
// The separating normal may be diagonal when the feet are staggered.
export function clearance(dx:number,dz:number,left:number,right:number){
  const sl=Math.sin(left),cl=Math.cos(left),sr=Math.sin(right),cr=Math.cos(right);
  dx+=.005*(cl+cr)+.082*(sl-sr);
  dz+=.082*(cl-cr)-.005*(sl+sr);
  if(dx>.345||Math.abs(dz)>.345)return -Infinity;
  let gap=Infinity;
  for(let i=-13;i<=13;i++){
    const slope=Math.abs(i)<=10?i*.145:Math.sign(i)*(.98*2**(Math.abs(i)-10));
    gap=Math.min(gap,radius(sl,cl,slope)+radius(sr,cr,slope)-dx-slope*dz);
  }
  return gap;
}

export function footWidth(id:Role,anchor:Pick<Placement,'track'|'width'>){
  const {stance,track}=manner[id];
  return MathUtils.lerp(stance*(id===4?.82:1),track,anchor.track)+anchor.width;
}

export function separateLandings(id:Role,contacts:Placement[],initial:Placement,lead:number,stance:number,step:number){
  // Solve the double-support poses once, before the rig sees a step.
  // Never slide a planted foot. The first and last stances are shared
  // with the opposite journey and must keep exactly the same footprint.
  const scale=bodyWidth[id];
  function centre(p:Placement,sign:number){
    const yaw=p.yaw+sign*p.toe;
    const x=sign*(p.home?stance:footWidth(id,p));
    const z=p.home?step*sign-.001:p.stagger*sign;
    return {x:p.x/scale+x*Math.cos(yaw)+z*Math.sin(yaw),
      z:p.z/scale+z*Math.cos(yaw)-x*Math.sin(yaw),yaw};
  }
  const locked=contacts.length-2;
  for(let k=0;k<=locked;k++){
    const a=contacts[k],b=contacts[k-1]??initial;
    const sign=k%2?-lead:lead;
    const angle=sign*(a.yaw-b.yaw);
    // On a turn the boot that carries weight can face the previous
    // direction for a whole step. Share this turn between the two toes
    // before solving the distance between the soles.
    const inward=-Math.atan2(Math.sin(angle),Math.cos(angle))-a.toe-b.toe;
    if(inward>.45){
      const open=(inward-.45)/(k>0&&k<locked?2:1);
      if(k<locked)a.toe=Math.min(.25,a.toe+open);
      if(k>0)b.toe=Math.min(.25,b.toe+open);
    }
  }
  for(let pass=0;pass<4;pass++){
    for(let k=0;k<contacts.length-1;k++){
      const a=contacts[k],b=contacts[k-1]??initial;
      const sign=k%2?-lead:lead;
      const l=centre(sign>0?a:b,1),r=centre(sign>0?b:a,-1);
      const yaw=l.yaw+Math.atan2(Math.sin(r.yaw-l.yaw),Math.cos(r.yaw-l.yaw))*.5;
      const x=l.x-r.x,z=l.z-r.z;
      const d=clearance(x*Math.cos(yaw)-z*Math.sin(yaw),z*Math.cos(yaw)+x*Math.sin(yaw),
        l.yaw-yaw,r.yaw-yaw);
      if(d<=-.009)continue;
      const amount=(d+.011)/(k>0&&k<locked?2:1);
      // Open the toe on a pivot first, then move the ankle only as far
      // as needed. This avoids a broad stance throughout the straight walk.
      for(const j of [k-1,k]){
        if(j<0||j>=locked)continue;
        const c=contacts[j],out=Math.min(Math.max(0,.212-c.toe),amount*2.52);
        c.toe+=out;
        c.width+=Math.max(0,amount-.103*out);
      }
    }
  }
}
