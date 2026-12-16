import { variation } from './idle';

// Distance along a straight rail in metres. Integrate from release so that
// scrubbing and dropped frames cannot alter hand-off between machine stages.
export function rollOnRail(seconds:number,length:number,slope:number,cycle:number,lane:number,rebound:number){
  if(seconds<=0)return 0;
  const resistance=.012+.051*variation(cycle*19+lane,83);
  // A cylinder has I/(m r²)=1/2. After turning, more mass lies near the axis.
  const inertia=lane===0?.5:.36;
  const gravity=9.81*Math.sin(slope);
  const loss=9.81*resistance*Math.cos(slope);
  const down=(gravity-loss)/(1+inertia), up=(gravity+loss)/(1+inertia);
  const hit=Math.sqrt(2*length/down);
  if(seconds<hit)return .5*down*seconds*seconds;
  const restitution=rebound*(.68+.53*variation(cycle*37+lane,61));
  let t=seconds-hit, speed=hit*down;
  for(let n=0;n<3 && restitution>0;n++){
    speed*=restitution;
    const climb=speed/up, height=.5*speed*climb;
    if(t<climb)return length-t*(speed-.5*up*t);
    t-=climb;
    const fall=Math.sqrt(2*height/down);
    if(t<fall)return length-height+.5*down*t*t;
    t-=fall;
    speed=down*fall;
  }
  return length;
}
