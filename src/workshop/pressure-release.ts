import { MathUtils, Vector3 } from 'three';
import type { GasCloud } from '../render/combustion';
import { towerCenter } from './views';

const {smoothstep}=MathUtils;
type Release='outlet'|'core'|'return'|'station'|'vent';

// Only the large-scale motion lives on the CPU. A release carries one
// continuous column of gas, from its hot pressure front to the last soot.
// The same ignition pulses drive local light, scattering and emission.
export function pressureRelease(origin:Vector3,delay:number,size:number,floor:number,kind:Release,seed:number){
  const jet=kind==='outlet',core=kind==='core',small=kind==='vent';
  const main=jet||core;
  const axis=origin.clone().sub(towerCenter).setY(0).normalize();
  const angle=Math.atan2(axis.x,axis.z)+(jet?0:seed*6.283185);
  const drift=new Vector3(Math.sin(13*seed),0,Math.cos(23*seed));
  const duration=(core?1.54:jet?1.19:small?.57:1.02)*(.85+.26*seed);
  const lifetime=main?10.8+seed*1.4:small?3.36+seed*1.32:5.1+seed*2.16;
  const aspect=.91+.17*Math.sin(seed*27);
  const cloud:GasCloud={
    centre:origin.clone(),radius:new Vector3(),angle,seed,floor,
    time:0,frame:0,opacity:0,heat:0,pulse:0,detail:main?1:small?.47:.73,depth:0,
  };
  function tick(clock:number){
    const age=clock-delay;
    if(age<=0||age>=lifetime){cloud.opacity=0;return 0;}
    const t=age/duration;
    const expansion=1-Math.exp(-t*(jet?12.35:core?11.6:8.1));
    const smoke=smoothstep(t,.36,1.83);
    const driftTime=1-Math.exp(-age*.32);
    const lift=(main?1.8:1.01)*driftTime+.33*smoke;
    const rise=.074+.23*expansion+lift;
    const width=size*(.14+expansion*.93+.18*smoke+.35*driftTime);
    const pressure=1-smoothstep(t,.035,.94);
    const lean=jet?size*(.49*expansion-.26*smoke):0;
    cloud.centre.copy(origin).addScaledVector(axis,lean).addScaledVector(drift,driftTime*(main?.89:.57));
    cloud.centre.y+=rise;
    cloud.radius.set(
      width*(jet?1.05-.24*pressure:1.03)*aspect,
      width*((jet?1.03:.97)-.145*pressure+.29*smoke),
      width*(jet?1.05+.4*pressure:.96)/aspect,
    );
    // Spread beneath the trusses, instead of translating the puff through the roof.
    const ceiling=Math.max(0,cloud.centre.y+.61*cloud.radius.y-7.81);
    cloud.centre.y-=.43*ceiling;
    cloud.radius.y*=1/(1+.28*ceiling);
    cloud.radius.x+=.64*ceiling;
    cloud.radius.z+=.42*ceiling;
    const first=.288+.143*seed,second=.613+.149*Math.sin(seed*5.4);
    cloud.pulse=Math.exp(-((t-first)**2)*226)+.76*Math.exp(-((t-second)**2)*133);
    const flicker=Math.sin(t*19+seed*12)*Math.sin(t*31.7+seed*31);
    cloud.time=t;
    cloud.frame=Math.min(47,1.65*seed+34*(1-Math.exp(-t*1.04))+12.5*driftTime);
    cloud.opacity=smoothstep(age,0,.024)*(1-smoothstep(age,lifetime*.31,lifetime))
      *(1-(main?.67:.79)*smoothstep(t,.97,3.68))*(small?.53:1);
    cloud.heat=(small?.75:1)*(1.-smoothstep(t,.26,1.29));
    const ignition=1.19*Math.exp(-t*15);
    return size*size*(ignition*25+cloud.heat*(3.33+.4*flicker+1.52*cloud.pulse))*
      (small?.23:1)*(1-.53*smoothstep(t,.04,.69));
  }
  return {cloud,origin,delay,size,kind,tick};
}

export type ReleaseSource=ReturnType<typeof pressureRelease>;
