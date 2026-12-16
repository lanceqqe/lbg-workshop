import { MathUtils, type Object3D } from 'three';

type Axis='x'|'y'|'z';
type Cam=(start:number,advance:number)=>number;
const turn=Math.PI*2;

// Invert the production cam in *turns* when a driven roller is grabbed.
// A small linear component carries the input through a dwell where a
// perfectly flat cam would have no inverse.
export function backdrive(profile:(u:number)=>number,alternate=false,slack=.016):Cam {
  const follow=(u:number)=>(1-slack)*profile(u)+slack*u;
  return (start,advance)=>{
    if(!advance)return start;
    const loop=Math.floor(start);
    const target=loop+follow(start-loop)+(alternate&&loop%2?-advance:advance);
    const whole=Math.floor(target);
    let low=0,high=1;
    for(let i=0;i<27;i++){
      const mid=(low+high)*.5;
      if(follow(mid)<target-whole)low=mid;
      else high=mid;
    }
    return whole+(low+high)*.5;
  };
}
export type Grip={hub:ManualDrive;node:Object3D;ratio:number;axis:Axis;radius:number;cam?:Cam};
const handles=new WeakMap<Object3D,Grip>();
// A worktop can carry both a powered spindle and independent instruments.
// Only the explicitly coupled input can load the main transmission.
const inputs=new WeakMap<Object3D,ManualDrive>();
export const lineInput=(root:Object3D)=>inputs.get(root);
export const onLine=(root:Object3D)=>inputs.has(root);
export const transmits=(root:Object3D,grip?:Grip)=>!!grip&&inputs.get(root)===grip.hub;

export function gripOf(node:Object3D){
  for(let parent:Object3D|null=node;parent;parent=parent.parent){
    const grip=handles.get(parent);
    if(grip)return grip;
  }
}

// The driver holds the input shaft at the grabbed phase while the pointer
// is down. All followers still get their poses from the original mechanism.
// Release changes the phase origin, not the current pose. Spring-loaded
// controls instead close back onto their live value over a short interval.
export class ManualDrive {
  private held=false;
  private locked=false;
  private recoil=0;
  shudder(angle:number){this.recoil=angle;}
  stall(lock:boolean) {
    if(this.locked===lock)return;
    this.locked=lock;
    if(!lock)this.offset=this.now-this.native;
  }
  private now=0;
  private native=0;
  private offset=0;
  private start=0;
  private previous=0;
  constructor(private readonly mode:'shaft'|'reverse'|'spring'|'screw'='shaft',private readonly stop=Infinity){}
  get direction(){return this.mode==='shaft'?1:this.mode==='reverse'?-1:0;}
  couple(root:Object3D){inputs.set(root,this);return this;}
  get stopped(){return this.locked||this.held;}
  get backlash(){return this.recoil;}
  bind(node:Object3D,ratio=1,axis:Axis='z',radius=0,cam?:Cam){
    handles.set(node,{hub:this,node,ratio,axis,radius,cam});
    return this;
  }
  // Pressure and production samples exclude the wheel's play against the stop.
  at(automatic:number){return this.held||this.locked?this.now:automatic+this.offset;}
  read(automatic:number,withBacklash=true){
    this.native=automatic;
    if(!this.held&&!this.locked)this.now=automatic+this.offset;
    return this.now+(withBacklash?this.recoil:0);
  }
  grab(){
    this.start=this.now;
    this.previous=0;
    this.held=true;
  }
  turn(angle:number,cam?:Cam){
    if(this.locked)return 'idle';
    const before=this.now;
    if(this.direction){
      // The pawl slips on the return stroke. Resolve the gear ratio and cam
      // first, including a reel that changes direction after indexing.
      const step=angle-this.previous;
      this.previous=angle;
      if(!step)return 'idle';
      const next=cam?cam(before/turn,step/turn)*turn:before+step;
      if((next-before)*this.direction<0)return 'blocked';
      this.now=next;
    }else this.now=MathUtils.clamp(this.start+angle,-this.stop,this.stop);
    return this.now!==before?'advanced':'idle';
  }
  release(){
    this.offset=this.now-this.native;
    this.held=false;
  }
  settle(dt:number){
    if(this.locked)return false;
    if(this.mode!=='spring'||this.held)return true;
    this.offset*=Math.exp(-8.9*dt);
    if(Math.abs(this.offset)>.0001)return false;
    this.offset=0;
    return true;
  }
}

// Pressure floats, the instrument panel and the pump share this shaft.
const pumps=new WeakMap<Object3D,()=>number>();
export function couplePump(station:Object3D,shaft:()=>number){pumps.set(station,shaft);}
export function pressureTime(station:Object3D,fallback:number){
  return pumps.get(station)?.()??fallback;
}

// A driven slide, a connecting rod or the stock can back-drive an axle.
// Refer to the original input so that picking a follower never creates
// a second independent clock or increments the number of real shafts.
export function followInput(part:Object3D,input:Object3D) {
  const handle=gripOf(input);
  if(handle)handles.set(part,handle);
}
const stoppages=new WeakMap<Object3D,{offset:number;paused?:number;last:number}>();
export function runningTime(root:Object3D,time:number){
  let state=stoppages.get(root);
  if(!state)stoppages.set(root,state={offset:0,last:time});
  state.last=time;
  return (state.paused??time)-state.offset;
}
export function jammed(root:Object3D){return stoppages.get(root)?.paused!==undefined;}
export function setStalled(root:Object3D,value:boolean) {
  const clock=stoppages.get(root);
  if(clock&&value!==(clock.paused!==undefined)){
    if(value)clock.paused=clock.last;
    else {
      clock.offset+=clock.last-clock.paused!;
      delete clock.paused;
    }
  }
  lineInput(root)?.stall(value);
}
