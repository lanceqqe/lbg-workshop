import { driveLine } from './line-shaft';
import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { gripOf, transmits, type ManualDrive } from './manual-drive';
import type { BlastView } from './blast-view';
import { towerCenter } from './views';

const {euclideanModulo,smoothstep,smootherstep,lerp,clamp}=MathUtils;
const tau=Math.PI*2;
const bearing=(p:Vector3)=>Math.atan2(p.x-towerCenter.x,p.z-towerCenter.z);
const sweep=7.86;


// A jam stays repairable while the shaft is stopped. Once the overload
// reaches the distributor, pressure travels round the actual takeoffs,
// in angular order, starting at the damaged station. The sweep camera
// follows that wave independently of the visitor's scroll position.
export function cascade(room:Scene,eye:PerspectiveCamera,first:Object3D,
  strike:(node:Object3D,location:Vector3,bench:boolean)=>void,view?:BlastView) {
  const centre=room.getObjectByName('central-engine')!;
  const facingWall=room.userData.walking&&first===centre;
  const lead=facingWall?1.54:.46;
  const apex=lead+sweep+.5;
  const from=eye.position.clone(),orientation=eye.quaternion.clone();
  const lens=eye.projectionMatrix.clone();
  const initial=bearing(from);
  const branches=driveLine(room)!.branches;
  const a=branches.find(b=>b.run.station===first)?.run.tap??initial;
  room.updateMatrixWorld(true);
  const contacts=branches.map(({run})=>{
    const {station:node,axle,tap}=run;
    const drives=new Set<ManualDrive>();
    const grip=gripOf(axle);
    if(!grip||!transmits(node,grip))throw Error('Detached branch in cascade');
    drives.add(grip.hub);
    const pos=axle.getWorldPosition(new Vector3());
    return {node,pos,drives,bench:true,angle:tap,start:0,lit:false};
  });
  const benches=contacts.filter(c=>c.bench).sort((x,y)=>Math.cos(y.angle-a)-Math.cos(x.angle-a));
  const count=benches.length, pace=sweep/count;
  const axis=benches[0].angle;
  const offset=(angle:number)=>euclideanModulo(axis-angle,tau);
  benches.sort((x,y)=>offset(x.angle)-offset(y.angle));
  const phases=benches.map(c=>offset(c.angle));
  phases.push(tau);
  for(const entry of contacts){
    const d=offset(entry.angle);
    const i=phases.findIndex(u=>u>d)-1;
    entry.start=lead+pace*(i+(d-phases[i])/(phases[i+1]-phases[i]));
  }
  contacts.sort((x,y)=>x.start-y.start);
  const towerDrives=new Set<ManualDrive>();
  centre.traverse(n=>{
    const g=gripOf(n);
    if(g?.node===n)towerDrives.add(g.hub);
  });
  const goal=new Vector3(),target=new Vector3(),ahead=new Vector3();
  const ignition=benches[0].pos.clone(),firstAngle=bearing(ignition);
  const closeRadius=Math.min(10.82,Math.hypot(ignition.x,ignition.z-towerCenter.z)+3.49);
  ignition.y+=.36;
  const look=new Quaternion(),matrix=new Matrix4();
  const deltaAngle=Math.atan2(Math.sin(axis-initial),Math.cos(axis-initial));
  let elapsed=0,passed=0;
  room.userData.cascade=true;
  room.userData.cascadeClock=0;
  function camera(t:number){
    const lift=smootherstep(t,.12,1.56);
    const orbit=smootherstep(t,.3,1.55);
    const finish=smootherstep(t,apex-1.6,apex);
    // Hold on the first journal through ignition, then catch the chain
    // on the next landing. The mechanical contacts keep their own clock.
    const opening=smootherstep(t,.1,lead+.81)*(1-smootherstep(t,lead+1.67,lead+3.17));
    const travel=Math.max(0,t-lead-1.31);
    const k=clamp((travel-.43*(1-Math.exp(-travel/.43)))*count/(sweep-1.74),0,count);
    // Keep an even angular velocity between the unequally spaced benches.
    // The target follows the individual bench more closely than the eye.
    const u=clamp(k+.09,0,count),i=Math.min(count-1,Math.floor(u));
    const turn=lerp(phases[i],phases[i+1],smoothstep(u,i,i+1));
    const theta=initial+deltaAngle*orbit-k/count*tau;
    const r=lerp(lerp(9.42,10.36,finish),closeRadius,opening);
    const firstView=firstAngle+.226-.176*smoothstep(t,lead+.53,lead+1.97);
    const azimuth=theta+opening*Math.atan2(Math.sin(firstView-theta),Math.cos(firstView-theta));
    goal.set(r*Math.sin(azimuth),lerp(lerp(5.36,4.28,finish),ignition.y+1.08,opening),
      towerCenter.z+r*Math.cos(azimuth));
    const high=smootherstep(t,facingWall?.52:.03,1.23);
    eye.position.lerpVectors(from,goal,lift);
    eye.position.y=lerp(from.y,goal.y,high);
    target.lerpVectors(benches[i].pos,benches[(i+1)%count].pos,smootherstep(u,i+.08,i+.94));
    ahead.set(Math.sin(axis-turn)*3.16,2.44,towerCenter.z+Math.cos(axis-turn)*3.16);
    target.lerp(ahead,.47).lerp(ignition,opening).lerp(goal.set(0,2.86,towerCenter.z),finish);
    if(facingWall)target.lerp(goal.set(0,2.93,towerCenter.z),1-smootherstep(t,1.01,1.96));
    look.setFromRotationMatrix(matrix.lookAt(eye.position,target,eye.up));
    // Rotate via a stable midpoint when the panel faces 180° away.
    // A shortest-path slerp alone can flip sides near the antipode.
    if(facingWall&&t<.96){
      const mid=new Quaternion().setFromAxisAngle(eye.up,Math.PI*.5).multiply(orientation);
      const u=smootherstep(t,.04,.96)*2;
      if(u<=1)eye.quaternion.slerpQuaternions(orientation,mid,u);
      else eye.quaternion.slerpQuaternions(mid,look,u-1);
    }else eye.quaternion.slerpQuaternions(orientation,look,facingWall?1:smootherstep(t,.02,1.02));
    const m=eye.projectionMatrix.elements;
    const dolly=smootherstep(t,.05,1.18);
    const focus=Math.min(lerp(1.51,1.79,finish)+1.12*opening,eye.aspect*2.35);
    m[5]=lerp(lens.elements[5],focus,dolly);m[0]=m[5]/eye.aspect;
    m[8]=lens.elements[8]*(1-dolly);m[9]=lens.elements[9]*(1-dolly);
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    eye.updateMatrixWorld(true);
  }
  function stop(){
    for(const entry of contacts)for(const d of entry.drives)d.shudder(0);
    for(const drive of towerDrives)drive.shudder(0);
    delete room.userData.cascade;
    delete room.userData.cascadeClock;
    delete room.userData.overload;
    room.userData.shadowChange=true;
  }
  return {
    stop,
    count:()=>passed,
    tick(dt:number){
      elapsed+=dt;
      room.userData.cascadeClock=elapsed;
      for(const entry of contacts){
        const age=elapsed-entry.start;
        if(age<0)break;
        if(!entry.lit){
          entry.lit=true;
          if(entry.bench)passed++;
          strike(entry.node,entry.pos,entry.bench);
          room.userData.shadowChange=true;
        }
        // Three decaying catches of a pawl. Add to the locked shaft so
        // all meshed gears, the piston rod and the needle keep their ratio.
        const snatch=(Math.sin(age*24.1)+.52*Math.sin(42.4*age))*Math.exp(-2.87*age);
        const recoil=Math.sin(Math.max(0,age-.33)*21)*Math.exp(-6*Math.abs(age-.33));
        const strain=Math.min(1,elapsed/apex);
        const kick=(.78*snatch+.42*recoil)*(.81+.39*strain)
          +.017*strain*strain*Math.sin(37*age+entry.angle);
        for(const drive of entry.drives)drive.shudder(kick);
      }
      const load=elapsed/apex;
      room.userData.overload=load;
      for(const drive of towerDrives)drive.shudder((.009+.063*load*load)*Math.sin(22.5*elapsed)*Math.cos(6.7*elapsed));
      if(view)view.apply();
      else camera(elapsed);
      return elapsed>=apex;
    },
  };
}
