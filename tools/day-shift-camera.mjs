// Local coordinates end with a station index (0-based), world frames with
// no index. Interpolate the viewing ray, not a far target that would yank
// the camera around at the transition from the oculus to the window.
export const frames=1113;
export const keys={grab:177,advance:216,slow:282,normal:369,release:312,reset:642,window:840};
const press=[-.92,2.142,1.32,0,1.44,.032,43,7];
const close=[1.229,1.536,-.721,.679,1.412,-.497,48,7];
const wide=[1.421,1.767,-.756,.522,1.504,-.317,54,7];
const pressure=[-.784,2.766,-.237,-.071,2.461,-1.065,37,7];
export const monitors=[
 [.819,1.239,.857,.75,1.161,.433,42,7],
 pressure,[.327,1.628,-1.334,.68,1.439,-.43,42,9],
];
const story=[
 [0,'crown',[
   [0,2.75,3.46,-8.98,.194,2.762,-5.329,55],
   [65,2.33,2.94,-8.157,.776,2.482,-5.74,49]]],
 [66,'admission',[
   [66,1.503,.398,-.378,.653,.348,-.963,61,7],
   [82,1.494,.533,-.371,.702,.438,-.815,61,7],
   [102,1.526,.994,-.345,.782,.935,-.538,59,7],
   [126,1.382,1.423,-.563,.703,1.322,-.529,55,7],
   [145,...close],[157,1.255,1.566,-.731,.666,1.414,-.486,49,7]]],
 [158,'sheet',[[158,...press],[379,...press]]],
 [380,'walk-around',[
   [380,...press],[398,-.803,2.129,1.292,.049,1.44,.064,44,7],
   [420,-.11,2.013,1.063,.145,1.415,.116,51,7],
   [443,.577,1.99,.92,.246,1.417,.065,55,7],
   [466,1.16,1.984,.767,.43,1.42,-.126,56,7],
   [488,1.517,1.89,.109,.554,1.475,-.263,53,7],
   [507,1.491,1.813,-.538,.636,1.449,-.305,55,7],
   [521,...wide],[544,1.393,1.741,-.749,.56,1.499,-.337,52,7]]],
 [545,'independent',[
   [545,-1.077,1.555,.708,-.674,1.447,.087,47,6],
   [584,-.871,1.632,.966,-.446,1.427,.068,47,6],
   [630,-.366,1.676,1.268,-.416,1.425,.097,42,6]]],
 [631,'cut-off',[[631,...pressure],[707,-.837,2.821,-.138,-.09,2.457,-1.052,41,7]]],
 [708,'restart',[[708,...close],[773,...wide]]],
 [774,'delivery',[[774,.321,1.945,1.112,.117,1.417,.114,45,7],
   [839,-.264,2.022,1.29,-.043,1.435,.101,44,7]]],
 [840,'window-to-water',[
   [840,3.89,2.344,-8.229,.7,8.15,-4.8,43],
   [860,3.87,2.335,-8.224,.64,8.014,-4.844,44],
   [911,3.722,2.274,-8.134,-8.15,6.04,-9.48,54],
   [942,3.688,2.264,-8.11,-3.962,4.155,-9.334,51],
   [970,3.51,2.163,-8.093,.652,2.345,-7.963,52],
   [998,3.443,2.075,-8.196,1.03,1.522,-7.074,53],
   [1020,3.415,1.877,-8.243,2.426,1.397,-6.34,51],
   [1041,3.415,1.758,-8.243,2.737,1.328,-5.46,48],
   [1086,3.389,1.219,-8.307,3.933,.715,-6.764,47],
   [1112,3.39,1.053,-8.31,4.096,.349,-6.757,43]]],
];
export const cutSheet=story.map(([frame,name])=>({frame,name}));
const bezier=(a,b,v,u,t)=>{
 const t2=t*t;
 return (2*t-3)*t2*(a-b)+a+t*(1-t)*(v*(1-t)-u*t);
};
function ray([f,x,y,z,u,v,w,lens,index]){
 const length=Math.hypot(u-x,v-y,w-z);
 return [f,x,y,z,(u-x)/length,(v-y)/length,(w-z)/length,lens,index];
}
export function frameCamera(frame){
 const [from,name,shots]=story.findLast(k=>k[0]<=frame);
 const i=Math.max(0,Math.min(shots.length-2,shots.findLastIndex(k=>frame>=k[0])));
 const a=ray(shots[i]),b=ray(shots[i+1]),prior=ray(shots[Math.max(0,i-1)]),after=ray(shots[Math.min(i+2,shots.length-1)]);
 const duration=b[0]-a[0],t=(frame-a[0])/duration;
 const view=[];
 for(let j=1;j<=7;j++){
   const v=i?(b[j]-prior[j])*duration/(b[0]-prior[0]):0;
   const u=i+2<shots.length?(after[j]-a[j])*duration/(after[0]-a[0]):0;
   view.push(bezier(a[j],b[j],v,u,t));
 }
 for(let j=0;j<3;j++)view[j+3]+=view[j];
 if(a[8]!=null)view.push(a[8]);
 return {view,focus:a[8]??7,name,cut:frame===from};
}
