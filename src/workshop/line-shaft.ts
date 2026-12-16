import { MathUtils, type Object3D, type Scene } from 'three';
import { onLine, setStalled } from './manual-drive';
import { header, inlet, supply } from './steam-main';
import { cutOff, fitMotor } from './admission';

type Phase='running'|'braking'|'stopped'|'ruptured'|'starting';
// Coast times include the reflected inertia of the tooling. Even when a
// branch disengages early, keep its accumulated angle across the restart.
const inertia:Record<string,number>={
  'station-1':.52,'station-2':.84,'station-3':.39,'station-5':.89,'station-8':.72,'station-10':.63,
};
const trains=new WeakMap<Object3D,ReturnType<typeof fitLineShaft>>();
export function driveLine(room:Object3D){return trains.get(room);}
export const isMachine=(n:Object3D)=>/^station-\d+$/.test(n.name)||n.name==='central-engine'||n.name.startsWith('Gallery drive ');

// A single, continuous mechanical clock drives all production cams. The
// blocked shaft locks first. Other flywheels coast on their own bearings;
// on repair the elapsed wall time is never added back to their phase.
export function fitLineShaft(room:Scene,lite:boolean) {
  const roots=room.children.filter(onLine);
  const tower=room.getObjectByName('central-engine')!;
  header(tower,lite);
  const display=cutOff(tower,lite);
  const branches=roots.filter(root=>root!==tower).map(station=>{
    const run=inlet(station);
    const pipes=supply(run,lite);
    const motor=fitMotor(run,lite);
    return {run,pipes,motor,stress:0,trip:0,speed:1,offset:0,coast:inertia[station.name]};
  });
  // The LETTERPRESS clutch can trip at its own inlet. Keep it on the
  // shared clock when engaged, without closing the tower's cut-off.
  const press=branches.find(b=>b.run.id===8)?.run.station;
  let isolated:Object3D|undefined,rejoinIn=0;
  let failed:Object3D|undefined,guard=0;
  const latch=(root:Object3D)=>failed===root||isolated===root;
  let phase:Phase='running',age=0,last=NaN,seconds=0,speed=1,impulse=0,pressure=1,load=0;
  let brakeFrom=1,restartFrom=0,restartDelay=0;
  let live=false;
  const connected=new Set(roots);
  function set(next:Phase){
    phase=room.userData.lineState=next;
    room.userData.lineDamaged=phase==='braking'||phase==='stopped'||phase==='ruptured';
    room.userData.shadowChange=true;
    age=0;
  }
  set('running');
  function advance(time:number){
    if(time===last)return seconds;
    const dt=Number.isFinite(last)?Math.max(0,time-last):0;
    last=time;age+=dt;
    if(rejoinIn>0){
      rejoinIn=Math.max(0,rejoinIn-dt);
      if(!rejoinIn&&press&&!failed)setStalled(press,false);
    }
    const start=speed;
    guard=MathUtils.damp(guard,failed?(phase==='braking'?MathUtils.smoothstep(age,.022,.254):1):0,16,dt);
    for(const branch of branches){
      const s=branch.run.station;
      const demand=failed||isolated===s?0:s.userData.lineStrain??0;
      branch.stress=MathUtils.damp(branch.stress,demand,13,dt);
      branch.trip=MathUtils.damp(branch.trip,latch(s)?1:0,22,dt);
      s.userData.protected=!!failed&&!latch(s);
      s.userData.damaged=latch(s);
    }
    const braking=phase==='braking',elapsed=age;
    if(phase==='braking'){
      speed=brakeFrom*(1-MathUtils.smootherstep(age,.03,.92));
      if(age>=.92){
        for(const n of roots)setStalled(n,true);
        set('stopped');
      }
    }else if(phase==='starting'){
      speed=MathUtils.lerp(restartFrom,1,MathUtils.smootherstep(age,restartDelay,restartDelay+1.12));
      if(age>=restartDelay+1.12)set('running');
    }else if(phase==='running'){
      impulse*=Math.exp(-dt*3.1);
      speed=1+impulse;
    }else speed=0;
    if(!live)seconds=time;
    else seconds+=dt*.5*(start+speed);
    const demand=phase==='ruptured'?0:speed*(1-guard)+.32*load;
    pressure=MathUtils.damp(pressure,demand,phase==='ruptured'?9.4:3.96,dt);
    for(const b of branches){
      const s=b.run.station;
      const stopped=latch(s)||s===press&&rejoinIn>0;
      const next=stopped?0:braking?brakeFrom*(1-MathUtils.smootherstep(elapsed,.016,b.coast)):speed;
      if(live&&!stopped)b.offset+=dt*.5*(b.speed+next-start-speed);
      s.userData.shaftOffset=b.offset;
      s.userData.driveSpeed=b.speed=next;
      s.userData.admission=pressure*(1-b.trip);
    }
    room.userData.linePressure=pressure;
    room.userData.lineSpeed=speed;
    return seconds;
  }
  const link={
    advance,
    branches,
    primary:()=>failed,
    isolated:()=>isolated,
    isolate(n:Object3D){
      if(n!==press||failed)return false;
      isolated=n;
      rejoinIn=0;
      setStalled(n,true);
      room.userData.shadowChange=true;
      return true;
    },
    display(time:number){
      display(time,pressure,guard,load);
      for(const b of branches)b.motor.pose(time,pressure,b.trip,b.stress);
    },
    connected(n:Object3D){return connected.has(n);},
    stations:roots.length-1,
    state(){return phase;},
    impulse(radians:number){
      if(phase!=='running')return;
      live=true;
      impulse=Math.min(1.37,impulse+Math.min(.62,Math.abs(radians)*.73));
    },
    brake(n:Object3D){
      if(!connected.has(n)||room.userData.lineDamaged)return;
      failed=n;room.userData.primaryFault=n.name;
      live=true;brakeFrom=speed;impulse=load=0;
      setStalled(n,true);
      set('braking');
    },
    strain(value:number){load=value;},
    burst(){
      if(phase!=='stopped')return;
      load=0;set('ruptured');
    },
    start(delay:number,keepLocal=false){
      if(isolated&&!keepLocal){
        // A removed roller must be seated before its drive can turn.
        isolated.userData.lineStrain=0;
        rejoinIn=failed?0:delay;
        if(!rejoinIn&&!failed)setStalled(isolated,false);
        isolated=undefined;
      }
      if(!room.userData.lineDamaged)return;
      failed=undefined;delete room.userData.primaryFault;
      for(const n of roots)if(n!==isolated){setStalled(n,false);n.userData.lineStrain=0;}
      restartDelay=delay;restartFrom=speed;load=0;
      set('starting');
    },
  };
  trains.set(room,link);
  return link;
}
