// node tools/derive-gait.mjs 02.asf 02_01.amc
// Source: https://mocap.cs.cmu.edu/subjects/02/ (CMU Graphics Lab, NSF EIA-0196217).
import {writeFileSync} from 'node:fs';
import {readMotion} from './cmu-capture.mjs';
const frames=readMotion(process.argv[2],process.argv[3]);
const round=v=>Math.round(v*10000)/10000;
const angles=f=>f.map(n=>n*Math.PI/180);
const keys=[];
for(let i=0;i<=264;i+=3){
 const {pos:p,root:r,chest:c}=frames[i];
 const pitch=s=>Math.atan2(p[s+'tibia'].y-p[s+'foot'].y,p[s+'foot'].z-p[s+'tibia'].z);
 keys.push([p.root.y,angles(r)[1],angles(r)[2],c[0],c[1],c[2],p.lwrist.z-p.root.z,p.rwrist.z-p.root.z,
   p.lwrist.y-p.root.y,p.rwrist.y-p.root.y,p.ltibia.y,p.rtibia.y,p.ltibia.z,p.rtibia.z,pitch('l'),pitch('r')].map(round));
}
const refs=keys[0].map((_,i)=>round(keys.reduce((sum,k)=>sum+k[i],0)/keys.length));
const columns=refs.map((_,i)=>keys.map(k=>k[i]));
// Filter and normalize the measured gait to 4 short steps. Remove the
// slow change in elevation of the capture floor and the subject's heading.
const C=(c,i)=>columns[c][Math.max(0,Math.min(i,88))];
const mean=(c,i,w)=>Array.from({length:2*w+1},(_,j)=>C(c,i+j-w)).reduce((a,b)=>a+b)/(2*w+1);
const signals=[];
for(let i=0;i<=88;i++){
 const sample=c=>mean(c,i,1)-mean(c,i,21);
 signals.push([sample(0),sample(1),sample(2),sample(3),sample(4),sample(5),
   sample(6),sample(7),sample(8),sample(9)].map(v=>Math.round(v*10000)));
}
const steps=Array.from({length:4},(_,i)=>{
 const a=i*22,b=a+22,side=1-i%2;
 const series=j=>C(12+side,j);
 return Array.from({length:23},(_,k)=>{
  const u=k/22;
  const phase=(series(a+k)-series(a))/(series(b)-series(a));
  const h=C(10+side,a+k)-(1-u)*C(10+side,a)-u*C(10+side,b);
  const toe=C(14+side,a+k)-.308;
  return [Math.max(0,Math.min(1,phase)),Math.max(0,h),toe].map(v=>Math.round(v*10000));
 })
});
writeFileSync('src/workshop/gait-data.ts',`// Normalized motion features from CMU Graphics Lab, 02_01, frames 1–265.
// https://mocap.cs.cmu.edu/ • NSF EIA-0196217. Units of 1/10000.
// Hip rise/yaw/roll, chest pitch/yaw/roll, hand excursion Z and Y.
export const body=[
${signals.map(s=>'  '+JSON.stringify(s)).join(',\n')}
];
// Progress, ankle clearance over stance, pitch for each swing.
export const feet=[
${steps.map(s=>'  '+JSON.stringify(s)).join(',\n')}
];
`)
