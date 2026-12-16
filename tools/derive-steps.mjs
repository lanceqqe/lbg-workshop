// Convert complete measured foot transfers to phase curves for the engine.
// CMU Graphics Lab (NSF EIA-0196217). No source files are fetched at runtime.
import {writeFileSync} from 'node:fs';
import {Vector3, MathUtils} from 'three';
import {readMotion} from './cmu-capture.mjs';

const root='art/mocap/winder/';
const files={};
function source(name){
  return files[name]??=readMotion(root+name.split('_')[0]+'.asf',root+name+'.amc');
}
// Ball leaves the floor → heel contact. Avoid shuffles with marker loss.
// Boundaries here use zero-based samples, as in derive-gait.
const phrases={
  stride:[
    ['69_01','r',206,278],['69_01','l',282,350],['69_01','r',349,420],
    ['144_33','l',92,173],['144_33','l',772,854],['144_33','r',842,931],
    ['144_33','l',1152,1230],['144_33','r',1224,1303],['144_33','l',1296,1360],
    ['144_33','r',2035,2116],['144_33','l',2119,2177],['144_33','l',2427,2504],
    ['144_33','l',3092,3169],['144_33','r',3164,3250],['144_33','l',3241,3320],
    ['144_33','l',3557,3639],['144_33','r',3633,3721],['144_33','r',4125,4206],
    ['144_33','l',4201,4284],['144_33','l',4515,4594],['144_33','r',4581,4659]],
  gather:[
    ['69_01','l',126,210],['144_33','r',28,92],['144_33','r',712,778],
    ['144_33','r',1100,1156],['144_33','r',2361,2426],['144_33','r',3029,3097],
    ['144_33','r',3983,4061],['144_33','r',4727,4804]],
  pivot:[
    ['69_16','r',81,125],['69_16','r',321,369],['69_16','r',571,616],
    ['69_16','r',808,847],['144_33','r',1008,1059],['144_33','l',1429,1479],
    ['144_33','l',2274,2314],['144_33','r',2888,2945],['144_33','l',3418,3483],
    ['144_33','r',3802,3857],['144_33','l',4827,4881]],
};
const flat=v=>v.clone().setY(0);
function extract([take,side,first,last]){
  const frames=source(take),sign=side==='l'?1:-1;
  const joint=(p,part)=>p[side+part];
  const sole=p=>joint(p,'foot').clone().lerp(joint(p,'toes'),.27);
  const a=frames[first].pos,b=frames[last].pos;
  const start=flat(sole(a)),axis=flat(sole(b)).sub(start);
  const distance=axis.length();axis.normalize();
  const outside=new Vector3(axis.z*sign,0,-axis.x*sign);
  const hip0=a.root.clone(),hip1=b.root.clone();
  function sample(i){
    const p=frames[i].pos,foot=sole(p),v=flat(foot).sub(start);
    const u=(i-first)/(last-first),hip=p.root.clone().sub(hip0.clone().lerp(hip1,u));
    const ankle=joint(p,'tibia'),ball=joint(p,'foot'),knee=joint(p,'femur');
    const toe=ball.clone().sub(ankle);
    const pole=knee.clone().sub(ankle.clone().lerp(joint(p,'hipjoint'),.5));
    const pitch=Math.atan2(-toe.y,Math.hypot(toe.x,toe.z))-.30;
    return [
      MathUtils.clamp(v.dot(axis)/distance,0,1),v.dot(outside),
      foot.y-MathUtils.lerp(sole(a).y,sole(b).y,u),pitch,
      hip.y,-hip.dot(outside),pole.dot(outside),
      joint(p,'wrist').clone().sub(p.root).dot(axis),
    ];
  }
  const data=Array.from({length:21},(_,i)=>{
    const at=first+(last-first)*i/20,k=Math.floor(at),f=at-k;
    const rows=[-2,-1,0,1,2,3].map(d=>sample(k+d));
    return rows[0].map((_,j)=>rows.reduce((s,r,k)=>s+r[j]*MathUtils.lerp([1,4,6,4,1,0][k],[0,1,4,6,4,1][k],f)/16,0));
  });
  const peak=Math.max(.018,...data.map(r=>r[2]));
  const release=data[0],landing=data.at(-1);
  const shape=data.map((row,i)=>row.map((v,j)=>{
    if([1,2,4,5,6,7].includes(j))v-=MathUtils.lerp(release[j],landing[j],i/20);
    if(j===0)v=i===0?0:i===20?1:v;
    if(j===2)v=Math.max(0,v/peak);
    return Math.round(v*10000);
  }));
  return {frames:last-first,shape};
}
const data=Object.fromEntries(Object.entries(phrases).map(([k,v])=>[k,v.map(extract)]));
writeFileSync('src/workshop/step-samples.json',JSON.stringify(data)+'\n');
