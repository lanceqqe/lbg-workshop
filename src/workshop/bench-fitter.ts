import { bridleMaterial, shoulderBrace } from './braces';
import { fabric } from './textiles';
import { carriage, type stance } from './build';
import { tailoredHand, palmPitch } from './glove-last';
import { inspection } from './inspection';
import { eyesClosed, periods } from './shift';
import { calibration, type Calibration } from './fitter-motion';
import { workerMotion, type CapturedArm } from './worker-motion';
import { bodyRelease, serviceWalk, type ServiceStep } from './service-walk';
import { breathing } from './idle';
import { facialResponse, neckFollow, expressionTargets } from './expression';
import { workwear } from './cloth';
import { apronPanel } from './apron';
import { elbowAngle } from './joint-limit';
import { fitHarness } from './harness';
import { makeRegulator } from './regulator';
import { sleeve } from './sleeve';
import { portrait } from './fitter-portrait';
import { textureMaterial } from './material-maps';
import {
  MathUtils, CatmullRomCurve3, DoubleSide, Mesh, MeshStandardMaterial,
  Quaternion, SphereGeometry, TubeGeometry, Vector3, type Bone, type Object3D,
} from 'three';
import { batchRigid, batchDetails, ring, box, brass, cylinder, dark, finish, group, place, steel } from './parts';


type Joint = (name: string) => Bone;


function oval(parent: Object3D, mat: MeshStandardMaterial, x: number, y: number, z: number,
  a: number, b: number, c: number) {
  const mesh = place(parent, new Mesh(new SphereGeometry(1, 16, 10), mat), x, y, z);
  mesh.scale.set(a, b, c);
  return mesh;
}

function costume(worker: Object3D, bone: Joint, leather: MeshStandardMaterial) {
  const bib = group(bone('chest'));
  bib.name = 'Fitter’s apron';
  const strapHide=leather.clone();
  strapHide.name='Harness hide';
  const straps=bridleMaterial(strapHide);
  for (const s of [-1,1]) {
    const path = new CatmullRomCurve3([
      new Vector3(s*.086,.084,.204), new Vector3(s*.117,.152,.182),
      new Vector3(s*.136,.235,.083), new Vector3(s*.142,.189,-.042),
      new Vector3(s*.08,.108,-.093), new Vector3(-s*.089,-.177,-.108),
    ]);
    shoulderBrace(bib,path,.0165,s,5,straps);
    const keeper=group(bib,s*.104,.122,.199);
    keeper.rotation.set(-.34,0,-s*.43);
    const rim=[[-15,13],[-20,12],[-20,7],[-20,-8],[-19,-12],[-14,-13],
      [14,-13],[19,-12],[20,-8],[20,7],[20,12],[15,13]];
    const pathRim=new CatmullRomCurve3(rim.map(([x,y])=>new Vector3(x*.001,y*.001,0)),true);
    place(keeper,new Mesh(new TubeGeometry(pathRim,48,.0024,8,true),brass));
    cylinder(keeper,.0029,.03,brass,0,.012,0,18).rotation.z=Math.PI/2;
    const tongue=new CatmullRomCurve3([new Vector3(0,.012,0),new Vector3(0,.005,.006),
      new Vector3(0,-.009,.006),new Vector3(0,-.014,.002)]);
    place(keeper,new Mesh(new TubeGeometry(tongue,12,.00186,8),brass));
  }
  oval(bib,strapHide,0,-.018,-.116,.031,.042,.008);
  oval(bib,brass,0,-.018,-.125,.009,.009,.004);
  batchRigid(bib);
  const drape=apronPanel(worker,bib,5,leather);
  fitHarness(worker,bone('chest'));
  return drape;
}

// The tool fixes the wrist while engaged. Blend upper and lower arm directions
// separately once clear: a wrist passing close to a shoulder must never invert
// the elbow plane. Solve in worker space, independent of the bay orientation.
function reach(bone:Joint,side:string,grip:Object3D,worker:Object3D) {
  const upper=bone(side+'_upper_arm'),lower=bone(side+'_forearm'),hand=bone(side+'_hand');
  const a=lower.position.length(),b=hand.position.length(),sign=side==='r'?-1:1;
  const upperRest=lower.position.clone().normalize(),lowerRest=hand.position.clone().normalize();
  const shoulder=new Vector3(),axis=new Vector3(),pole=new Vector3(),forearm=new Vector3();
  const free=new Vector3(),bend=new Vector3(),forward=new Vector3(1,0,0);
  const inverse=new Quaternion(),chest=new Quaternion(),orientation=new Quaternion(),swing=new Quaternion();
  const around=new Quaternion(),up=new Vector3(0,1,0);
  const lateral=new Vector3(1,0,0);
  const home=upper.position.clone();
  return (release:number,walk:ServiceStep,beat:Calibration,captured:CapturedArm|undefined,fixture?:Object3D) => {
    const smooth=MathUtils.smoothstep;
    const lift=smooth(release,.135,.49);
    const leave=smooth(release,.42,.965);
    const gather=smooth(release,.27,.54)-smooth(release,.54,.91);
    const study=sign<0?walk.glove:0;
    const engaged=fixture?0:1-smooth(release,0,.16);
    const {seat,pressure,turn,reset,anticipate,read}=beat;
    const drive=sign<0;
    upper.position.copy(home);
    // Loading starts at the shoulder girdle. The supporting hand bears
    // down on the clamp while the working arm rewinds around its grip.
    upper.position.z+=engaged*(drive?.014*pressure-.013*anticipate-.01*reset:.014*seat-.006*read);
    upper.position.y+=engaged*(drive?.012*anticipate-.009*pressure+.007*reset:-.012*seat+.003*pressure);
    upper.position.x+=engaged*sign*(drive?.012*pressure-.005*anticipate:.004*seat);
    upper.position.z-=.026*gather;
    upper.position.y+=.006*gather;
    worker.worldToLocal(upper.getWorldPosition(shoulder));
    worker.worldToLocal((fixture??grip).getWorldPosition(axis));
    inverse.copy(worker.getWorldQuaternion(orientation)).invert();
    (fixture??grip).getWorldQuaternion(orientation).premultiply(inverse);
    // Let the open fingers slip past the vertical tool. The palm travels
    // back along its own axis, with just enough lift to clear the ferrule.
    axis.addScaledVector(free.copy(forward).applyQuaternion(orientation),-.137*lift);
    axis.y+=(sign<0?.028:.047)*lift;
    const clear=smooth(release,.25,.674);
    axis.lerp(free.set(sign*.322,1.288,sign>0?.068:.185),clear);
    axis.sub(shoulder);
    const d=Math.min(axis.length(),a+b-.0005);
    axis.normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    // Rest the working elbow below the shoulder. Only lift it outwards
    // when the forearm has to pass the end of the bench.
    const tuck=fixture?0:1-smooth(release,0,.24);
    pole.set(sign*(sign<0?1.79-1.10*tuck:.99),-1,sign<0?.29-.42*tuck:-.29);
    if(drive)pole.x-=engaged*(.81*turn+.066*pressure+.058*reset);
    else pole.x+=engaged*(.135*seat-.079*read+.226*beat.inspect+.082*pressure);
    pole.lerp(free.set(sign*.54,-1,-1.22),clear);
    pole.addScaledVector(axis,-pole.dot(axis)).normalize().multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along)));
    pole.addScaledVector(axis,along);
    forearm.copy(axis).multiplyScalar(d).sub(pole).normalize();
    pole.normalize();
    upper.parent!.getWorldQuaternion(chest).premultiply(inverse);
    if(captured && leave>0){
      const swingWeight=walk.swingWeight;
      // Pass outside the table corner, then let the wrist fall below the elbow.
      const arc=smooth(release,.39,.69)-smooth(release,.69,.97);
      free.copy(captured.upper).applyQuaternion(chest);
      free.x+=sign*(.09*arc+.035*(1-swingWeight));
      free.z-=(sign>0?1.11:.74)*arc+.09*study;
      pole.lerp(free.normalize(),leave).normalize();
      free.copy(captured.lower).applyQuaternion(chest);
      free.x+=sign*(.13*arc-.18*study);
      free.z+=.29*study-(sign>0?.52:0)*arc;
      free.y+=.92*study;
      forearm.lerp(free.normalize(),leave).normalize();
      if(sign>0&&!fixture){
        // Keep the near elbow behind the hip as it crosses the short
        // edge of the wide bench. Ease out once the trailing boot gathers.
        const facing=worker.rotation.y;
        const clear=smooth(worker.position.x,-1.939,-1.778)
          *smooth(Math.sin(facing),.14,.55)*smooth(Math.cos(facing),.145,.584)
          *smooth(release,.64,.936);
        pole.applyAxisAngle(lateral,.343*clear);
        forearm.applyAxisAngle(lateral,.227*clear);
      }
      const flex=pole.angleTo(forearm);
      const limit=MathUtils.lerp(2.31,2.08,smooth(release,.42,.77));
      const angle=MathUtils.lerp(flex,elbowAngle(flex,.68-.42*smooth(release,.67,.95),limit),smooth(release,.42,.55));
      if(angle!==flex)forearm.applyAxisAngle(bend.crossVectors(pole,forearm).normalize(),angle-flex);
    }
    upper.quaternion.setFromUnitVectors(upperRest,free.copy(pole).applyQuaternion(chest.invert()));
    chest.premultiply(around.copy(upper.quaternion).invert());
    lower.quaternion.setFromUnitVectors(lowerRest,free.copy(forearm).applyQuaternion(chest));
    chest.premultiply(around.copy(lower.quaternion).invert());
    // Keep the thumb up through the reach. The palm rolls towards the thigh
    // around its long axis only after the screwdriver is clear.
    swing.setFromAxisAngle(up,-Math.PI/2);
    free.copy(forward).applyQuaternion(swing);
    swing.premultiply(around.setFromUnitVectors(free,forearm));
    swing.multiply(around.setFromAxisAngle(forward,sign*(.28-.67*study)));
    if(captured)swing.premultiply(around.setFromAxisAngle(lateral,-captured.wrist));
    orientation.slerp(swing,smooth(release,.37,.802));
    hand.quaternion.copy(chest).multiply(orientation);
  };
}

export function fitBench(station: Object3D, worker: Object3D, bone: Joint, jacket: MeshStandardMaterial, balance:ReturnType<typeof stance>) {
  const hide = textureMaterial(finish(0x854b29,.02,.83),'leather',2,3,.012);
  fabric(hide,'hide',1,1.6);
  hide.side = DoubleSide;
  hide.name = 'Burnished oxhide';
  const glove = workwear(hide,'glove',24);
  glove.color.setHex(0xffffff);
  glove.vertexColors=true;
  glove.roughness = .76;
  glove.name = 'Glove leather';
  const apron=costume(worker,bone,hide);

  const lids: Mesh[] = [];
  worker.traverse(o => {
    if (o instanceof Mesh && o.material.name === 'Skin') lids.push(o);
  });
  const fixture = group(station,-1.125,1.1825,.197);
  fixture.rotation.y = -.315;
  fixture.name = 'Governor · calibration jig';
  const {gauge,needle,animate:indicator}=makeRegulator(fixture);
  const shaft=group(fixture,0,.239,.195);
  shaft.name='Ratchet · driven stem';
  cylinder(shaft,.007,.077,finish(0xa4aaa3,.84,.3),0,-.094);
  cylinder(shaft,.011,.013,steel,0,-.123,0,6);
  box(shaft,.0021,.0013,.008,brass,0,-.116,.005);
  const arms = (['r','l'] as const).map((side,index) => {
    const s = index ? -1 : 1;
    const z = s*.195;
    const spindle = group(fixture,0,index ? .158 : .239,z);
    spindle.name = index ? 'Governor · clamp' : 'Ratchet screwdriver';
    cylinder(spindle,.026,.117,index ? steel : hide);
    for (const y of [-.057,.057]) cylinder(spindle,.028,index?.008:.012,brass,0,y);
    if (!index) {
      const nickel = finish(0xa4aaa3,.84,.3);
      cylinder(spindle,.016,.019,dark,0,-.071,0,16);
      cylinder(spindle,.012,.018,brass,0,-.084,0,8);
      cylinder(spindle,.023,.016,dark,0,.066,0,36);
      for (const y of [.06,.074,-.064,-.078]) {
        ring(spindle,y>0?.022:.016,.00165,brass,0,y).rotation.x=Math.PI/2;
      }
      for(let j=0;j<24;j++) {
        const a=j*Math.PI/12;
        box(spindle,.0017,.011,.0016,nickel,.023*Math.cos(a),.067,.023*Math.sin(a)).rotation.y=-a;
      }
      oval(spindle,brass,0,.075,0,.022,.005,.022);
      cylinder(spindle,.011,.004,steel,0,.079,0,28);
      box(spindle,.014,.002,.002,brass,0,.081);
      batchDetails(spindle,0);
    }
    if (index) cylinder(spindle,.034,.012,brass,0,-.067);
    const bearing = group(spindle);
    bearing.rotation.y = index ? .085 : .924;
    const wrist = group(bearing);
    wrist.rotation.z=palmPitch(s);
    wrist.translateX(-.082);
    wrist.name = side+' wrist target';
    const hand = bone(side+'_hand');
    // The glove is tailored in a closed grip. The palm and knuckles turn with the wrist.
    const shell = group(hand,.082,0,0);
    shell.rotation.z=-palmPitch(s);
    shell.name = side+' fitted glove';
    const grip=tailoredHand(shell,s,26,glove);
    // The local Z axis of the jig is opposite to the character's X axis.
    const wool=workwear(jacket,'sleeve',index?36:38,5,index===0);
    wool.name='Indigo twill';
    wool.vertexColors=true;
    const drape = sleeve(bone(side+'_upper_arm'),bone(side+'_forearm'),hand,wool,-s);
    return { spindle, shell, grip, solve: reach(bone,side,wrist,worker), drape };
  });
  const focus = group(fixture);
  focus.name = 'Fitter fixation';
  const head = bone('head'), direction = new Vector3();
  const neck=neckFollow(head);
  const expression=portrait(head,lids[0]);
  for(const face of lids)expressionTargets(face,5);
  const handle = new Vector3(0,.278,.195);
  const collar = new Vector3(0,.118,0);
  const ratchet = new Vector3(0,.318,.195);
  const dial=new Vector3(),sight=new Vector3();
  const clamp=new Vector3(0,.177,-.195);
  function setFixation(walk:ServiceStep,u:number,delay=0) {
    const {read,inspect,tighten,verify}=calibration(walk.task.number,u-delay/periods[5]);
    const idle=walk.task.pause(delay);
    const reading=Math.max(read,idle.read);
    // The eyes pick up the needle first. Give the head nearly the same
    // target so the eyes need only a small excursion while settling.
    focus.position.copy(handle);
    focus.position.y-=.107*verify;
    focus.position.lerp(clamp,(delay?.858:1)*tighten).lerp(collar,Math.max(inspect,idle.inspect))
      .lerp(dial,(delay?.881:1)*reading).lerp(ratchet,walk.task.prepare*.54);
    return Math.max(inspect,reading,idle.inspect);
  }
  const capture=workerMotion(bone,5), check=inspection(station,5);
  const spine=bone('spine'),chest=bone('chest');
  const home=worker.position.clone(), heading=worker.rotation.y;
  return (t: number) => {
    const walk=serviceWalk(5,t), away=bodyRelease(Math.min(...walk.hands));
    worker.rotation.y=heading+walk.yaw;
    worker.position.set(home.x+walk.x,home.y,home.z+walk.z);
    worker.userData.handRelease=walk.release;
    const test=check(walk);
    if(test.release<1){
      walk.hands[0]=test.release;
      walk.motion.pitch+=.035*test.force;
      walk.motion.shoulders-=.038*test.force;
    }
    // The pawl holds the stem while the handle rewinds.
    const u=walk.task.phase-walk.task.number;
    const beat=calibration(walk.task.number,u);
    const {turn,inspect,seat,tighten,pressure,reset,anticipate,read}=beat;
    indicator(t,beat.stress);
    shaft.rotation.y=beat.shaft;
    dial.set(0,.041,.002).applyQuaternion(needle.quaternion).add(needle.position)
      .applyQuaternion(gauge.quaternion).add(gauge.position);
    arms[0].spindle.rotation.y=turn;
    arms[1].spindle.rotation.y=-.137*seat;
    const pause=walk.task.pause(.14);
    const air=breathing(5,t);
    const {effort,supply,prepare}=walk.task;
    const press=.26+(.42+.15*effort)*pressure+.24*inspect+.21*seat-.104*pause.rest-.093*read;
    const captured=walk.release>0?capture(walk):undefined;
    balance(press,1,walk.task.phase,walk,captured);
    spine.rotation.y=0;
    spine.rotation.x = .176+walk.motion.pitch-.116*away+.079*walk.observe-.068*walk.stretch-.013*air.rib
      +.027*inspect-.035*pause.rest-.043*read+.027*seat-.021*anticipate;
    spine.rotation.z = -.046*turn-.018*seat+.024*read-.066*walk.support+walk.motion.lean-walk.motion.roll;
    chest.rotation.y = .154*turn-.032*inspect+.056*read+.032*seat-.037*anticipate+walk.motion.shoulders-walk.motion.twist+.057*supply+.031*pause.read;
    chest.rotation.z = .044*turn+.022*anticipate-.029*pressure-.037*pause.rest-.026*prepare+.043*pause.inspect;
    chest.rotation.x = -.022*air.rib+.025*pause.inspect-.026*pause.read-.031*prepare+.047*pressure-.026*reset-.032*read;
    if(captured){
      spine.quaternion.slerp(captured.spine,.74*captured.weight);
      chest.quaternion.slerp(captured.chest,.82*captured.weight);
    }
    carriage(spine,chest,5,walk);
    // Let the eyes land before the neck finishes following. Keep the chin clear of the collar.
    apron(t);
    // A broad neck response follows the quicker eye movement. Sample a
    // short interval on the same stroke so jumps in time remain reversible.
    setFixation(walk,u,.004);
    sight.copy(focus.position);
    setFixation(walk,u,.246);
    sight.lerp(focus.position,.5);
    const following = setFixation(walk,u,.113);
    focus.position.lerp(sight,.61);
    if(walk.gauge>0){
      test.point.getWorldPosition(focus.position).lerp(test.dial.getWorldPosition(direction),test.look);
      fixture.worldToLocal(focus.position);
    }
    focus.getWorldPosition(direction);
    neck.reset();
    head.parent!.worldToLocal(direction).sub(head.position);
    const tilt = Math.atan2(.043-direction.y,Math.hypot(direction.x,direction.z));
    const glance=away*Math.max(1-walk.gauge,walk.glance);
    const look=Math.atan2(direction.x,direction.z);
    head.rotation.set(MathUtils.lerp(tilt*.846+.063-.029*following+.007*turn,walk.tilt,glance),
      MathUtils.lerp(look*.78,walk.gaze,glance),
      -.045+.035*pause.inspect+.047*inspect-.041*read+.025*seat,'YXZ');
    if(captured)head.quaternion.slerp(captured.head,.45*captured.weight);
    neck.stabilize(walk.gaze,walk.tilt+.055,.69*glance);
    neck.apply();
    const checking = setFixation(walk,u);
    if(walk.gauge>0){
      test.point.getWorldPosition(focus.position).lerp(test.dial.getWorldPosition(direction),test.eyes);
      fixture.worldToLocal(focus.position);
    }
    direction.set(Math.sin(walk.eyeYaw),1.62-Math.sin(walk.tilt),Math.cos(walk.eyeYaw));
    focus.position.lerp(fixture.worldToLocal(worker.localToWorld(direction)),glance);
    const pitch=expression(focus);
    const blink=.12+.88*eyesClosed(5,t);
    for (const face of lids) {
      const weights = face.morphTargetInfluences!;
      weights[0] = blink;
      weights[2] = (.17+.48*checking+.27*inspect)*(1-blink);
      weights[3] = (.41+.22*turn+.2*air.rib)*(1-air.lips);
      weights[4] = air.lips;
      weights[5] = pitch*(1-blink);
      weights[1] = (.10+.26*Math.max(0,turn)+.08*checking)*(1-blink);
      facialResponse(face,5,walk,test.eyes*walk.gauge,checking,Math.max(test.look*walk.gauge,following));
    }
    for (const [i,arm] of arms.entries()) {
      const hand=walk.hands[i];
      arm.shell.userData.held=hand===0;
      arm.solve(hand,walk,beat,captured?.arms[1-i],!i&&test.release<1?test.wrist:undefined);
      arm.drape(t);
      // The index and little finger ease off in sequence on the ratchet return.
      const reload=i?tighten:reset;
      const loose=MathUtils.smoothstep(hand,0,.18);
      const release=Math.max(.36*pause.rest,reload)*(i?.13:1);
      const curl=MathUtils.smoothstep(hand,.377,.796);
      arm.grip(release,Math.max(0,release-.21),loose,curl);
    }
  };
}
