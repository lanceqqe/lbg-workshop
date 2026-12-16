import { MathUtils } from 'three';
import type { Role } from './rounds';

const {smoothstep:ease,lerp}=MathUtils;
const {sin,cos,PI}=Math;
const bell=(n:number)=>Math.exp(-n*n);

// Width over the thigh, fullness of the calf, depth in profile, gathering
// at the boot, degree of the forward crease. Measurements in millimetres.
const cuts={
  1:[12,7,10,7,.54], 2:[8,2,4,10,.66], 4:[17,11,15,12,.32],
  5:[8,3,7,6,.83], 7:[6,5,5,7,.94], 9:[11,5,9,8,.95],
};

// Sections of the *right half* of the pattern. Absolute X at the
// inseam and outseam, rear and front depth. The last rows of both
// legs open out into a single saddle across the seat.
const sections=[
  [115,194,278,-46,65],[156,192,278,-47,66],[170,190,276,-46,69],
  [185,170,276,-50,78],[210,152,275,-56,90],[245,141,270,-62,99],
  [310,123,267,-71,108],[350,115,262,-76,107],[407,104,245,-62,106],
  [449,99,237,-52,115],[480,93,235,-50,118],[515,88,232,-52,116],
  [560,81,231,-59,121],[622,68,227,-63,129],[690,52,224,-63,132],
  [739,41,217,-62,131],[786,29,203,-60,128],[810,19,194,-62,126],
  [835,0,184,-69,122],[868,0,171,-79,117],[914,0,158,-89,117],
  [965,0,143,-89,120],[1009,0,129,-72,121],
];

function measure(y:number){
  let k=1;
  while(k<sections.length-1&&y>sections[k][0])k++;
  const b=sections[k-1],c=sections[k],a=sections[Math.max(0,k-2)],d=sections[Math.min(k+1,sections.length-1)];
  const length=c[0]-b[0],t=(y-b[0])/length;
  return b.slice(1).map((_,n)=>{
    const i=n+1;
    const rise=(c[i]-b[i])/length;
    const tangent=(m:number)=>m*rise>0?2*rise*m/(rise+m):0;
    const from=b===a?0:tangent((b[i]-a[i])/(b[0]-a[0]));
    const to=c===d?0:tangent((d[i]-c[i])/(d[0]-c[0]));
    return lerp(b[i],c[i],t*t*(3-2*t))+t*(1-t)*length*(from*(1-t)-to*t);
  });
}

export function trouserPattern(id:Role,side:number){
  const [hip,calf,depth,stack,sharp]=cuts[id];
  const phase=id*.81+side*1.17;
  const full=id===2||id===4;
  const vent=({1:860,2:919,4:904,5:879,7:847,9:834})[id];
  const steps=148;
  // Put a full row exactly at the inseam junction. Left and right vertices
  // have identical positions and weights along the entire centre seam.
  const rings=Array.from({length:steps+1},(_,i)=>{
    const y=i<=118?lerp(115,835,i/118):lerp(835,1009,(i-118)/(steps-118));
    const [inside,outside,back,front]=measure(y);
    const upper=ease(y,472,717)*(1-ease(y,vent-145,vent+1));
    const below=ease(y,174,257)*(1-ease(y,358,489));
    const knee=bell((y-478)/97);
    const wide=hip*upper+calf*below+.31*calf*knee;
    const deep=depth*(upper+.39*below+.18*knee);
    const taper=({1:-7,2:-2,4:-11,5:0,7:4,9:5})[id]*bell((y-862)/92);
    return {y,inner:inside-lerp(.29,.64,upper)*wide,outer:outside+wide-taper,
      rear:back-deep,front:front+deep,upper,below,knee};
  });
  const point=(u:number,t:number)=>{
    const {y,inner,outer,rear,front,upper,below,knee}=rings[Math.round(t*steps)];
    const rise=ease(y,835,941);
    const theta=PI*(.5+(u-.5)*(2-rise));
    const s=cos(PI*(u-.5)*(2-rise)),c=sin(PI*(.5-u)*(2-rise));
    const min=-cos(.5*PI*rise);
    const across=(u===0||u===1)?0:(s-min)/(1-min);
    const turn=(1-ease(y,775,835))*ease(y,160,197);
    const forward=ease(c,.12,.87),behind=ease(-c,.14,.86);
    const tension=1-.53*forward;
    // The seams stay on the cloth as the knee bends. A fan of diagonal
    // creases converges in the popliteal fold and opens over the kneecap.
    const pull=y-460+41*s+11*sin(2*theta+phase)+7*c;
    const fold=7.6*bell((pull+27)/16)-7.2*bell((pull+9)/10)
      +5*bell((pull-8)/18)-4.5*bell((pull-39)/13)+3.6*bell((pull-57)/21);
    const ridge=6.6*bell((y-492-45*c+24*s)/19)*(.26+.74*behind);
    const pocket=bell((y-803-48*s+33*c)/11)*ease(s,.06,.87);
    const pressed=sharp*bell((s-.07*sin(y*.013+phase))/.116)*forward;
    const line=c-.042*sin(y*.011+phase);
    const sideSeam=bell(line/.071)*ease(s,.4,.86);
    const raised=bell((line+.086)/.067)*ease(s,.4,.86);
    const twist=sin(3*theta+.015*y+phase)+.61*sin(6*theta-.009*y-phase);
    const cord=bell((y-187-4*s)/5);
    const wrap=y-225-23*s+11*sin(3*theta+phase);
    const buckle=bell((wrap-7)/56)*(sin(.104*wrap+phase)+.31*cos(.171*wrap-2*c));
    const stacked=buckle*stack*(.66+.34*behind);
    const bag=full?6.6*bell((y-588-41*s)/117)*(1-forward*.4):0;
    const pinch=bell((y-707+54*c-76*s)/10)*upper;
    const nap=turn*(.67*calf*below*behind+1.68*twist+ridge+fold*tension+bag
      +stacked+3.1*cord+3.8*pressed+.61*sideSeam+2.24*raised-3.1*pinch-3.5*pocket);
    const x=side*(lerp(inner,outer,across)+nap*s);
    const z=lerp(rear,front,(1+c)*.5)+nap*c;
    // Build the weights directly in bind space. Tailoring ends inside
    // the boot. No foot vertex can influence either the knee or the hip.
    const ankle=1-ease(y,175,262);
    const hip=1-(1-ease(y,720+54*across,950+28*across))*ease(Math.abs(x),6,58);
    const thigh=(1-hip)*ease(y,379,556);
    const leg={side,hip,thigh,shin:1-hip-thigh-ankle,ankle};
    const rub=knee*forward*(.65+.35*sin(5*theta+phase));
    const shine=bell((y-244-14*c)/63)*(.51+.49*sin(4*theta+phase))*(.5+.5*sin(.133*wrap));
    const tone=1+turn*(.032*twist+.028*fold*tension+.016*stacked-.21*sideSeam+
      .195*raised+.115*pressed-.26*pinch-.28*pocket+.39*rub+.37*shine)-.23*(1-ease(y,158,319));
    return {x,y,z,leg,shade:tone,u,v:(y-115)/915};
  };
  return {point,steps};
}
