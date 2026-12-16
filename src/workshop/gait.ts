import { MathUtils } from 'three';
import { cubicSample } from './capture-spline';
import { body,feet } from './gait-data';
import steps from './step-samples.json';

// Short steps between a bench and its inspection point. Each stride is
// retimed in support space, not by speeding up the entire machine cycle.
export const manner={
  1:{step:.347,pace:1.14,stance:.123,track:.070,load:1.22,lift:.86,arm:.78,turn:.79,reach:.84},
  2:{step:.323,pace:.96,stance:.088,track:.074,load:.74,lift:.96,arm:.65,turn:1.04,reach:1.06},
  4:{step:.368,pace:1.09,stance:.119,track:.070,load:1.13,lift:.89,arm:.86,turn:.82,reach:.93},
  5:{step:.312,pace:1.03,stance:.104,track:.074,load:.99,lift:1,arm:.93,turn:.97,reach:1},
  7:{step:.299,pace:.995,stance:.098,track:.069,load:.92,lift:1.03,arm:.81,turn:.92,reach:1.12},
  9:{step:.312,pace:1,stance:.115,track:.070,load:1.04,lift:.91,arm:1.03,turn:1,reach:1},
};

// Support overlap, timing bias, toe clearance and how each operator
// carries the forearms (left/right height above a hanging wrist).
export const gaitStyle={
  1:{plant:.154,bias:.075,roll:.69,shift:.071,carry:[.084,.012],swing:[.49,.87],delay:.115,lean:.043},
  2:{plant:.076,bias:-.034,roll:1.14,shift:.047,carry:[.012,.045],swing:[1.04,.71],delay:.048,lean:-.022},
  4:{plant:.132,bias:-.062,roll:.84,shift:.069,carry:[.044,.071],swing:[.94,.61],delay:.136,lean:.055},
  5:{plant:.092,bias:.052,roll:1.05,shift:.059,carry:[.019,.103],swing:[.91,.36],delay:.074,lean:.014},
  7:{plant:.115,bias:-.079,roll:.92,shift:.054,carry:[.089,.052],swing:[.39,.68],delay:.094,lean:.026},
  9:{plant:.083,bias:.046,roll:1.18,shift:.063,carry:[.007,.017],swing:[1.08,.99],delay:.058,lean:-.013},
};

function sample(keys:number[][],frame:number,col:number){
  const i=Math.floor(frame),t=frame-i;
  const at=(k:number)=>keys[MathUtils.clamp(k,0,keys.length-1)][col];
  const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2);
  return cubicSample(a,b,c,d,t)/10000;
}

export function footCapture(index:number,t:number){
  const frame=22*MathUtils.clamp(t,0,1);
  return {advance:sample(feet[index],frame,0),height:sample(feet[index],frame,1),
    pitch:sample(feet[index],frame,2)};
}

// Keep a whole measured swing together: ankle, knee, weight transfer and
// trailing hand come from the same performer on the same step. A second
// take rounds the differences when changing between gait and a short pivot.
export function stepPhrase(kind:keyof typeof steps,choice:number,blend:number){
  const library=steps[kind],index=Math.floor(choice*library.length);
  const main=library[index],other=library[(index+3)%library.length];
  const mix=.09+.26*blend;
  const shape=main.shape.map((row,k)=>row.map((v,j)=>MathUtils.lerp(v,other.shape[k][j],mix)));
  const tempo=MathUtils.clamp(main.frames/({stride:78,gather:68,pivot:55})[kind],.82,1.14);
  return {index,kind,tempo,sample(at:number){
    const channel=(column:number)=>sample(shape,20*at,column);
    return {travel:channel(0),arc:channel(1),height:channel(2),pitch:channel(3),
      rise:channel(4),weight:channel(5),knee:channel(6),hand:channel(7)};
  }};
}

export function strideCapture(id:keyof typeof manner,beats:number[],p:number,leftFirst:boolean){
  const style=manner[id],side=leftFirst?-1:1;
  const step=p<beats[1]?0:p<beats[2]?1:p<beats[3]?2:3;
  const t=MathUtils.clamp((p-beats[step])/(beats[step+1]-beats[step]),0,1);
  const phase=22*(step+t);
  const amount=MathUtils.smoothstep(p,0,.13)*(1-MathUtils.smoothstep(p,.87,1));
  const channel=(i:number)=>amount*sample(body,phase,i);
  const left=leftFirst?1:0,right=1-left;
  return {
    rise:channel(0)*style.load*.74,
    twist:channel(1)*side*style.turn*.63,roll:channel(2)*side*style.load*.5,
    pitch:channel(3)*.68*style.load,shoulders:channel(4)*side*style.turn,
    lean:channel(5)*side*.66,arms:[channel(6+left)*style.arm*.43,channel(6+right)*style.arm*.43],
    hands:[channel(8+left)*.16,channel(8+right)*.16],
  };
}
