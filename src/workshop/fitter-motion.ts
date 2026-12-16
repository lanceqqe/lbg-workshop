import { MathUtils } from 'three';
import { draw, periods } from './shift';

const ease=MathUtils.smoothstep;
const index=Math.PI/3;

// One flat of the hexagonal stem per adjustment. The chuck follows the
// power stroke only. Sample cumulative travel, including on a reverse seek.
export function calibration(n:number,u:number){
  const time=u*periods[5],pick=(lane:number)=>draw(5,n,lane);
  const hold=(a:number,b:number,c:number,d:number)=>ease(time,a,b)-ease(time,c,d);
  const seat=hold(.046,.59,.78,1.37);
  const tighten=hold(.054,.76,.87,1.62);
  const stop=2.16+.29*pick(177);
  const read=hold(stop-.36,stop+.46,stop+.78,stop+1.62);
  const close=pick(176)>.43;
  const again=stop+.81+.27*pick(182);
  const finish=5.13+.28*pick(187);
  const inspect=hold(finish-.73,finish-.16,finish+.1,finish+.76);
  const correction=close?.144+.061*pick(184):.229+.068*pick(186);
  const main=.484+.082*pick(181);
  const middle=index-main-correction;
  let turn=0,pressure=0,reset=0,anticipate=0,drive=0,stress=0;
  function twist(start:number,end:number,arc:number){
    const t=(time-start)/(end-start);
    if(t<=0)return;
    const wind=ease(t,0,.222),push=ease(t,.215,.605),back=ease(t,.702,1);
    // Pause on the detent. Relax the index and middle fingers just
    // before rewinding and reseat them before starting the next turn.
    turn+=arc*(-.37*wind+push-.63*back);
    drive+=arc*push;
    const effort=Math.sqrt(arc/.564);
    pressure+=effort*(ease(t,.14,.536)-ease(t,.626,.894));
    anticipate+=effort*(ease(t,0,.175)-ease(t,.209,.437));
    reset+=effort*(ease(t,.597,.736)-ease(t,.832,.993));
    // Mechanical lag and a small damped overshoot as the spring takes up.
    const recoil=Math.max(0,t-.624);
    stress+=effort*(.54*ease(t,.29,.654)+.39*(ease(t,.27,.54)-ease(t,.67,.91))
      +.117*Math.sin(recoil*27)*Math.exp(-recoil*8));
  }
  twist(.52,stop,main);
  twist(again,finish-.26,middle);
  twist(finish+.066,close?6.12:6.37,correction);
  const unload=1-ease(time,6.042,periods[5]-.022);
  const shaft=n*index+drive;
  return {tighten,seat,read,inspect,turn,pressure,reset,anticipate,shaft,
    stress:stress*.61*unload,verify:hold(1.13,1.83,stop-.07,stop+.49)};
}
export type Calibration=ReturnType<typeof calibration>;
