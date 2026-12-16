import { flatDrive } from './flat-belt';
import { mount } from './parts-index';
import { ManualDrive } from './manual-drive';
import { respond } from './interaction';
import { machineClock, periods } from './machine-clock';
import { casting } from './foundry';
import { fittings, flyTrim } from './bench-fittings';
import { CatmullRomCurve3, Group, MathUtils, Mesh, PointLight, TorusGeometry, TubeGeometry, Vector3, type Object3D } from 'three';
import { batchDetails, box, brass, cylinder, dark, edge, finish, group, place, steel } from './parts';
import { cutTravel, guideTravel, lathe, mill, mint, printer, resistance, stroke, winder } from './production';
import { dialGlass, dialHand, pressureDial } from './instrument';
import { textureMaterial } from './material-maps';

const processes = {
  1: ['Medallion press',mint,0x385856,periods[1]],
  2: ['Copper winding frame',winder,0x364863,periods[2]],
  4: ['Rolling mill',mill,0x743c2a,periods[4]],
  7: ['Drawing press',printer,0x435534,periods[7]],
  9: ['Finial lathe',lathe,0x295356,periods[9]],
} as const;
export type Trade = keyof typeof processes;
export function isTrade(i:number):i is Trade { return i in processes; }

export function makeBenchMechanism(parent:Object3D,id:Trade,lite:boolean,phaseAt=machineClock(),study=false) {
  const [title,build,color,period]=processes[id];
  const rig=group(parent,0,1.038,-.02);
  rig.name=title;
  rig.userData.production=true;
  const enamel=textureMaterial(finish(color,.45,.59),'cast-iron',2,1,.012);
  enamel.userData.alloy='enamel';
  const gold=finish(0xd5a262,.65,.32);
  const base=group(rig);
  base.name='Machine bed';
  base.userData.bolted=true;
  box(base,1.61,.061,.728,dark,0,.031,0);
  box(base,1.57,.046,.703,enamel,0,.078,0);
  box(base,1.60,.012,.711,gold,0,.061,0);
  for(const x of [-.713,.713])for(const z of [-.288,.288]){
    cylinder(base,.038,.019,steel,x,.109,z,12);
    cylinder(base,.024,.021,brass,x,.127,z,6);
  }
  const s=id===2 || id===4 ? -1 : 1;
  const x=s*.693;
  const fly=group(rig,x,.468,-.372);
  fly.name='Flywheel';
  const radius=id===1?.309:id===4?.259:.225;
  const boost=respond(fly,radius+.036);
  place(fly,new Mesh(new TorusGeometry(radius,.029,lite?10:28,lite?52:136),gold));
  place(fly,new Mesh(new TorusGeometry(radius-.035,.012,lite?8:20,lite?52:120),enamel));
  for(let j=0;j<8;j++){
    const web=group(fly);
    web.rotation.z=j*Math.PI/4;
    casting(web,.027,radius-.026,.035,.007,enamel,0,radius*.549);
    if(!lite){
      casting(web,.014,radius-.075,.009,.004,gold,0,radius*.548,.018);
      casting(web,.041,.039,.037,.008,enamel,0,radius-.033);
    }
  }
  cylinder(fly,.073,.095,brass,0,0,0,20).rotation.x=Math.PI/2;
  cylinder(fly,.043,.148,steel,0,0,.009,8).rotation.x=Math.PI/2;
  flyTrim(fly,radius,enamel);
  batchDetails(fly,0);
  box(base,.126,.412,.091,enamel,x,.292,-.224);
  cylinder(base,.068,.074,steel,x,.468,-.251,24).rotation.x=Math.PI/2;
  // The axle ends at the rear journal. A pin on the moving disc passes
  // behind the pedestal with clearance throughout a full revolution.
  const dialX=id===2?-.681:x*.77;
  const pipe=new CatmullRomCurve3([new Vector3(x,.11,-.196),new Vector3(x,.32,-.196),
    new Vector3(x,.816,-.196),new Vector3((x+dialX)*.5,.862,-.212),new Vector3(dialX,.93,-.24)]);
  const stem=mount('Load meter · tube',null,place(base,new Mesh(new TubeGeometry(pipe,lite?24:36,.019,lite?8:16),brass)));
  const dial=group(rig,dialX,.956,-.24);
  cylinder(dial,.112,.068,enamel,0,0,0,28).rotation.x=Math.PI/2;
  place(dial,new Mesh(new TorusGeometry(.098,.012,lite?7:13,lite?32:64),gold),0,0,.035);
  cylinder(dial,.094,.008,pressureDial(!lite),0,0,.036,36).rotation.x=Math.PI/2;
  // Bolted inspection plate on the side seen from the inboard walk.
  if(!lite){
    cylinder(dial,.093,.006,steel,0,0,-.037,72).rotation.x=Math.PI/2;
    cylinder(dial,.046,.006,enamel,0,0,-.043,52).rotation.x=Math.PI/2;
    cylinder(dial,.019,.012,brass,0,0,-.051,6).rotation.x=Math.PI/2;
    for(let j=0;j<4;j++){
      const a=Math.PI*(.25+.5*j);
      cylinder(dial,.006,.007,gold,.077*Math.sin(a),.077*Math.cos(a),-.043,8).rotation.x=Math.PI/2;
    }
  }
  const needle=group(dial,0,0,.044);
  needle.name='Load needle';
  const check=respond(needle,.135);
  const indicator=new ManualDrive('spring',2.12).bind(needle).bind(dial,1,'z',.093);
  const shaft=new ManualDrive().couple(parent).bind(fly,id===4?2:1,'z',radius+.026);
  dialHand(needle,.094);
  dialGlass(dial,.087,.05);
  mount('Load meter · case',stem,dial);
  if(!lite) {
    for(let j=-6;j<=6;j++)cylinder(base,.009,.013,brass,j*.119,.031,.367,8).rotation.x=Math.PI/2;
    // Oil feed and end bearings stay outboard of the turnover cradle.
    for(const side of [-1,1]) {
      const bearing=side*(id===7&&side<0?.647:.583);
      box(base,.159,.041,.054,steel,bearing-side*.03,.414,-.26);
      cylinder(base,.023,.324,brass,bearing,.252,-.238,12);
      cylinder(base,.046,.064,enamel,bearing,.415,-.238,id===7?64:36);
    }
  }
  // Brass covers and an oil cup above each shaft bearing.
  for(const side of [-1,1]){
    box(base,.119,.071,.038,enamel,side*.697,.057,.358);
    for(const k of [-1,1])cylinder(base,.011,.021,gold,side*.697+.039*k,.057,.382,8).rotation.x=Math.PI/2;
  }
  if(id===4 && !lite){
    const warmth=place(rig,new PointLight(0xff7226,.77,1.35,2),-.16,.501,.246);
    warmth.name='Mill · radiant heat';
  }
  // Keep the lamp and overhead drive out of the bolted bed's batches.
  // Their fasteners can shear while the bed and oil feeds stay put.
  const overhead=group(rig);
  const lamp=fittings(overhead,id,enamel,lite);

  const operate=build(rig,enamel,shaft);
  if(id===9)parent.userData.railProgress=rig.userData.railProgress;
  const transmission=id===1?flatDrive(rig,fly,lite):undefined;
  batchDetails(base,0);
  batchDetails(overhead,0);
  const front=id===7?-1:1;
  const heading=Math.atan2(s*.63,-front);
  const pedestal=group(parent,-s*(id===1||id===4?.413:.487),id===4?1.294:1.19,front*(id===1||id===4?.413:.396));
  // Put the drive on one end of the bar, outside the fingers' swept volume.
  // Both the trunnion and the free-spinning grip have the same bearing axis.
  pedestal.rotation.y=heading;
  const post=s*front*.107;
  const bearing=s*front*.173;
  const control=group(pedestal);
  control.name='Hand control';
  shaft.bind(control,1,'x');
  const crank=id===4;
  const length=crank?.056:.128;
  const height=pedestal.position.y-1.139;
  box(pedestal,.064,height,.074,enamel,bearing,-height/2);
  box(pedestal,.091,.017,.103,dark,bearing,-height+.008);
  cylinder(pedestal,.039,.064,brass,bearing,0,0,24).rotation.z=Math.PI/2;
  if(crank)place(pedestal,new Mesh(new TorusGeometry(length,.008,6,32),gold),bearing,0,0).rotation.y=Math.PI/2;
  cylinder(control,.018,.043,brass,s*front*.119,0,0,16).rotation.z=Math.PI/2;
  cylinder(control,.011,length,edge,post,length/2,0,16).name='Feed linkage';
  const knob=cylinder(control,.021,.166,gold,0,length,0,28);
  cylinder(control,.013,.058,brass,post*.86,length,0,16).rotation.z=Math.PI/2;
  for(const end of [-1,1])cylinder(control,.024,.006,steel,end*.077,length,0,20).rotation.z=Math.PI/2;
  knob.name='Feed handle';
  mount('Hand control · lever',null,control);
  const rest=group(parent,-s*(id===4?.944:id===1?.922:.908),1.032,front*(id===4?.253:id===1?.278:.293));
  rest.rotation.y=heading;
  for(const dx of [-.074,.074]){
    cylinder(rest,.027,.021,brass,dx,.01,0,10);
    cylinder(rest,.013,.23,steel,dx,.119,0,10);
  }
  const support=cylinder(rest,.02,.171,dark,0,.234,0,20);
  support.rotation.z=-Math.PI/2;
  support.name='Brace handle';
  batchDetails(rest,0);
  const counter=control.quaternion.clone();
  const motion={time:0,load:0,lead:0,weight:0,brace:0,check:0};
  // Tracking helpers belong to the standalone rig studies. They have no
  // parent, animation or world transform in a live workshop session.
  const targets=study?rig:new Group();
  const focus=group(targets,0,({1:.238,2:.84,4:.46,7:.374,9:.456})[id],id===7?.16:.066);
  const glance=group(targets);
  glance.position.copy(focus.position);
  const ease=MathUtils.smoothstep;
  function followTarget(target:Vector3,t:number){
    const whole=Math.floor(t),u=t-whole;
    const cycle=whole;
    // Trace the result of the operation, then reacquire the next blank.
    // Both samples meet at the seam, including a two-reel changeover.
    if(id===1){
      target.x=.297*(ease(u,.71,.918)-ease(u,.918,1));
      target.y=.238+.075*(1-stroke(1,u));
    }
    if(id===2){
      target.x=guideTravel(u,cycle);
      target.y=.388+.392*(ease(u,.01,.198)-ease(u,.846,.991))
        +.155*(ease(u,.365,.482)-ease(u,.562,.684));
    }
    if(id===4)target.x=-.17+.623*(ease(u,.084,.701)-ease(u,.763,1));
    if(id===7){
      target.z=-.108+.465*(ease(u,.255,.715)-ease(u,.781,1));
      target.y=.378-.094*(ease(u,.49,.715)-ease(u,.781,1));
    }
    if(id===9){
      // Follow the cutter to the far shoulder, then pick up the next
      // blank before the carriage makes its fast return.
      target.x=MathUtils.lerp(MathUtils.clamp(cutTravel(u),-.305,.31),-.305,ease(u,.771,.99));
      const drop=ease(u,.797,.887)-ease(u,.887,.989);
      target.z=.066+.237*drop;
      target.y=.456-.146*drop;
    }
  }
  // Inspection targets are fixed to the tool, independently of the
  // animated point followed during the working stroke.
  const part={
    1:[.297,.236,.066],2:[.057,.76,.116],4:[.46,.46,.118],
    7:[-.078,.25,.321],9:[-.118,.211,.364],
  } as const;
  const inspection=group(targets,...part[id]);
  inspection.name='Workpiece inspection';
  dial.name='Pressure reading';
  focus.name='Working point';
  const tau=Math.PI*2;
  function setPhase(t:number,lead=t,weight=t,attention=t){
    parent.userData.machinePhase=t;
    motion.time=t*period;
    // The spindle is parked only after the cut and ejection are complete.
    const whole=Math.floor(t),u=t-whole;
    const cycle=whole;
    const lever=stroke(id,u);
    const pressure=resistance(id,MathUtils.euclideanModulo(weight,1));
    if(study){
      motion.load=resistance(id,u);
      motion.lead=stroke(id,lead%1);
      motion.weight=.58*stroke(id,weight%1)+.42*pressure;
      motion.brace=resistance(id,lead%1)-pressure;
      motion.check=ease(u,.69,.835)-ease(u,.863,.995);
      followTarget(focus.position,t);
      followTarget(glance.position,attention);
    }
    // A stalled wheel can rattle against the pawl without undoing a cut.
    fly.rotation.z=(t*Math.PI*2+shaft.backlash)*(id===4?2:1);
    transmission?.(fly.rotation.z);
    // A loaded indicator trembles at harmonics of the flywheel. Sample
    // shaft phase, so the needle rests during a dwell or a line stop.
    const flutter=pressure*(.008*Math.sin(19*tau*u)+.0032*Math.sin(27*tau*u));
    const stress=parent.userData.damaged?1:parent.userData.lineStrain??0;
    const available=Math.min(1,parent.userData.admission??1);
    const live=MathUtils.lerp(1.978,.65-1.3*pressure+flutter,available);
    needle.rotation.z=indicator.read(MathUtils.lerp(live,-2.18,stress)-.52*check.value);
    control.rotation.x=crank?u*2*Math.PI:(lever-.5)*(id===1?1.32:id===7?1.12:id===2?1.09:1.04);
    // The crossbar turns freely in its bearing.
    knob.rotation.set(0,0,-Math.PI/2);
    knob.quaternion.premultiply(counter.copy(control.quaternion).invert());
    operate(u,cycle);
  }
  // The relief valve cracks just past peak load. An idle batch leaves no
  // lingering jet, while previously emitted parcels continue to rise.
  function exhaust(time:number) {
    const u=MathUtils.euclideanModulo(shaft.at(phaseAt(id,time+boost.advance*.76-.085)*tau)/tau,1);
    const peak=({1:.50,2:.66,4:.49,7:.65,9:.64})[id];
    return resistance(id,u)*(ease(u,peak-.08,peak)-ease(u,peak+.036,peak+.145));
  }
  return {id,heading,motion,knob,support,period,focus,glance,inspection,dial,setPhase,exhaust,lamp,animate(time:number){
    // Sample actual scheduled time for anticipation and follow-through.
    // A stopped or decelerating machine does not complete a phantom stroke.
    time+=boost.advance*.76;
    // Sample the batch cam on both sides of this pose. A parked
    // machine opens its dog clutch even when the common main is live.
    const slope=(phaseAt(id,time+.02)-phaseAt(id,time-.02))*period/.04;
    parent.userData.clutch=shaft.stopped&&!parent.userData.protected?1:ease(slope,.01,.46);
    const input=shaft.read(phaseAt(id,time)*tau,false)/tau;
    const t=rig.userData.cutPhase??input;
    setPhase(t,study?phaseAt(id,time+.105):t,
      shaft.at(phaseAt(id,time-.085)*tau)/tau,study?phaseAt(id,time+.145):t);
  }};
}

export type Machine = ReturnType<typeof makeBenchMechanism>;
