import { makeReceiver } from './return-line';
import { handwheel } from './handwheel';
import { ManualDrive, followInput, runningTime, jammed } from './manual-drive';
import { respond } from './interaction';
import { celestialWorks } from './orrery';
import { CatmullRomCurve3, Mesh, MeshBasicMaterial, TorusGeometry, PointLight, TubeGeometry, Vector3, type Object3D } from 'three';
import { textureMaterial } from './material-maps';
import { casting, bead, screw, turned } from './foundry';
import { gear,lighteningCount,meshPhase } from './machines';
import { batchRigid, batchDetails, box, brass, cylinder, dark, edge, finish, group, place, ring, steel } from './parts';
import { makeSteam, makeSteamTexture, releaseValve } from './steam';
import { steamPorts } from './sound-events';
import { towerCenter } from './views';

const pitch=.0254;
const rise=(teeth:number,dx:number)=>Math.sqrt((teeth*pitch)**2-dx**2);
const top=1.69+rise(34+19,.80),bottom=1.69-rise(34+15,.96);
const axle=top+rise(19+14,.75),eccX=-.10-pitch*(14+16);

export function makeCentralMachine(parent: Object3D, lite: boolean) {
  const machine = group(parent, towerCenter.x, .014, towerCenter.z);
  machine.name = 'central-engine';
  machine.scale.set(1.48, 1.54, 1.48);
  const line=new ManualDrive().couple(machine);
  const skyClock=celestialWorks(machine,lite,line);
  const receiver=makeReceiver(machine,line,lite);
  const housing = textureMaterial(finish(0x164c53, .64, .79), 'cast-iron', 2, 1, .020);
  const copper = textureMaterial(finish(0xb78a5c,.73,.68),'cast-iron',2,2,.009);
  const bronze = textureMaterial(finish(0xd2a165,.66,.65),'cast-iron',1,1,.006);
  const machined = finish(0xc69255, .78, .31);
  const battered = textureMaterial(finish(0xac4f28, .56, .76), 'cast-iron', 2, 1, .017);
  const wheelSteel = textureMaterial(finish(0x287f82,.76,.53),'cast-iron',2,2,.006);
  housing.userData.alloy='enamel';
  copper.userData.alloy=battered.userData.alloy='copper';
  bronze.userData.alloy='bronze';
  wheelSteel.userData.alloy='steel';
  machined.userData.machined=true;
  const steamTexture = makeSteamTexture();
  const glass = new MeshBasicMaterial({ color: 0xf0bb6d });
  // Keep the plinth within the service aisle around the lower workstations.
  const plinth = group(machine);
  plinth.scale.set(.79, .84, .79);
  cylinder(plinth, 1.88, .22, dark, 0, .13);
  cylinder(plinth, 1.73, .17, housing, 0, .33);
  for (const height of [.25, .48]) ring(plinth, 1.76, .050, machined, 0, height).rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) {
    const bracket = group(plinth);
    bracket.rotation.y = Math.PI / 6 * i;
    box(bracket, .22, .21, .29, housing, 0, .41, 1.55);
    cylinder(bracket, .043, .030, brass, 0, .53, 1.60, 6);
  }

  const core = group(machine, 0, 1.93);
  cylinder(core, .53, 2.84, housing, 0, .044, 0, 16);
  cylinder(core, .31, 2.82, copper, 0, .05, 0, 18);
  const hotMetal = finish(0x6a360d, .42, .52);
  hotMetal.emissive.setHex(0xfca245);
  hotMetal.emissiveIntensity = .62;
  cylinder(core, .51, .60, hotMetal, 0, .82, 0, 24);
  for (let i = 0; i < 12; i++) {
    const rib = group(core);
    rib.rotation.y = Math.PI / 6 * i;
    box(rib, .083, .57, .07, housing, 0, .82, .53);
  }
  for (const y of [-1.22, -.59, .15, .54, 1.11, 1.26]) {
    ring(core, .57, .042, edge, 0, y).rotation.x = Math.PI / 2;
  }
  const rotor = group(machine, 0, 3.69);
  rotor.name='Tower · rotor';
  line.bind(rotor,.24/.49,'y');
  cylinder(rotor, .83, .11, battered, 0, .14, 0, 28);
  cylinder(rotor, .50, .14, housing, 0, .255, 0, 20);
  // Step from the rotor's top flange to the lower polar bearing. Both
  // the globe spindle and the rotor have room to turn independently.
  turned(rotor,[[0,.325],[.147,.325],[.144,.338],[.105,.346],[.078,.363],
    [.071,.394],[.058,.405],[.045,.405],[.045,.354],[0,.354]],machined);
  cylinder(rotor,.0449,.0508,bronze,0,.3795,0,48);
  ring(rotor, .69, .025, machined, 0, .202).rotation.x = Math.PI / 2;
  cylinder(rotor, .61, .26, housing, 0, -.16, 0, 16);
  cylinder(rotor, .28, .17, glass, 0, .02, 0, 14);
  ring(rotor, 1.01, .072, brass).rotation.x = Math.PI / 2;
  ring(rotor, .84, .035, steel, 0, .085).rotation.x = Math.PI / 2;
  for (let i = 0; i < 10; i++) {
    const spoke = group(rotor);
    spoke.rotation.y = Math.PI * .2 * i;
    casting(spoke,.084,.081,.72,.014,copper,0,0,.614);
    if(!lite){
      casting(spoke,.041,.013,.59,.006,machined,0,.041,.611);
      for(const z of [.374,.94])cylinder(spoke,.023,.09,edge,0,.011,z,6);
    }
    box(spoke, .124, .082, .149, housing, 0, .06, 1);
  }

  for (const assembly of [plinth,core,rotor]) batchRigid(assembly);
  // Every split flange sits on its tube tangent. The bolt circle belongs
  // to the flange and is perpendicular to the pipe, including on the bends.
  function unions(parent:Object3D,curve:CatmullRomCurve3,r:number,positions:number[]){
    const up=new Vector3(0,1,0);
    const fittings=group(parent);
    for(const t of positions){
      const collar=group(fittings);
      collar.position.copy(curve.getPointAt(t));
      collar.quaternion.setFromUnitVectors(up,curve.getTangentAt(t));
      const lip=1.38*r;
      cylinder(collar,r*1.09,r*1.34,bronze);
      cylinder(collar,lip,r*.16,dark);
      for(const sign of [-1,1]){
        cylinder(collar,lip,r*.244,machined,0,sign*r*.19);
        if(!lite)bead(collar,1.083*r,.032*r,copper,0,sign*r*.568).rotation.x=Math.PI/2;
      }
      if(!lite)for(let k=0;k<8;k++){
        const a=k*Math.PI/4;
        const x=1.218*r*Math.sin(a),z=1.218*r*Math.cos(a);
        cylinder(collar,r*.091,r*.84,steel,x,0,z,6);
      }
    }
    batchRigid(fittings);
  }
  const trains = [0, Math.PI * 2 / 3, Math.PI * 4 / 3].map((bearing, index) => {
    const face = group(machine);
    face.name="Tower · bank "+(index+1);
    face.rotation.y = bearing;
    // Two neighbouring banks meet on a 60-degree bisector. A single
    // casting, not two overlapping square shoes, carries both pipe unions.
    const junction=group(machine);
    junction.name='Tower · twin manifold '+(index+1);
    junction.rotation.y=bearing+Math.PI/3;
    // Step the shoe forward beside the lower pinion. The narrow web ties
    // the outboard ports to the upright between the swept tooth tips.
    casting(junction,.586,.166,.416,.038,housing,0,.446,1.595);
    casting(junction,.183,.263,.565,.023,housing,0,.514,1.463);
    casting(junction,.714,.052,.728,.018,steel,0,.378,1.446);
    casting(junction,.549,.033,.426,.011,machined,0,.534,1.625);
    casting(junction,.554,.118,.336,.024,housing,0,.604,1.668);
    casting(junction,.18,2.77,.176,.021,housing,0,1.96,1.277);
    for(const y of [.718,1.198,1.946,2.715,3.257]){
      casting(junction,.206,.07,.217,.012,bronze,0,y,1.281);
      cylinder(junction,.029,.029,steel,0,y,1.395,6).rotation.x=Math.PI/2;
    }
    casting(junction,.423,.204,.271,.032,housing,0,3.46,1.17);
    casting(junction,.431,.019,.282,.008,machined,0,3.397,1.17);
    for(const side of [-1,1]){
      const port=group(junction,side*.206,0,1.676);
      turned(port,[[.139,.658],[.139,.674],[.127,.684],[.108,.686],[.099,.71],
        [.099,.776],[.117,.792],[.117,.812]],copper,0,0,0,48);
      ring(port,.098,.006,machined,0,.725,0,80).rotation.x=Math.PI/2;
      if(!lite)for(let k=0;k<8;k++){
        const a=k*Math.PI/4;
        cylinder(port,.009,.021,steel,.121*Math.sin(a),.685,.121*Math.cos(a),6);
      }
      for(const x of [.148,.224])screw(junction,side*x,.599,1.835,.023,side*x);
    }
    batchRigid(junction);
    const conduit = new CatmullRomCurve3([
      new Vector3(.73, 3.46, .53), new Vector3(1.14, 3.17, .54),
      new Vector3(1.17, 2.26, .55), new Vector3(1.17, 1.42, .50),
      new Vector3(.84, 1.09, .48),
    ]);
    place(face, new Mesh(new TubeGeometry(conduit, lite ? 16 : 52, .076, lite?9:24), battered));
    unions(face,conduit,.076,[.322,.558,.808]);
    const exhaust = new CatmullRomCurve3([
      new Vector3(-.72, .82, .46), new Vector3(-1.124, 1.03, .57),
      new Vector3(-1.272, 1.83, .67), new Vector3(-1.35, 2.64, .75),
      new Vector3(-1.49, 3.01, .89),
    ]);
    place(face, new Mesh(new TubeGeometry(exhaust, lite ? 18 : 64, .105, lite?10:24), copper)).name = 'Pressure exhaust';
    unions(face,exhaust,.105,[.29,.571,.816]);
    const outlet = cylinder(face, .152, .10, housing, -1.49, 3.025, .89, 14);
    outlet.rotation.set(.30, 0, .34);
    const lip = ring(face, .122, .036, machined, -1.51, 3.078, .908);
    lip.rotation.set(Math.PI / 2 + .30, -.34, 0);
    const vent = group(face, -1.53, 3.10, .925);
    vent.name = 'Steam outlet ' + (index + 1);
    const release=(t:number)=>releaseValve(t,1.02+index*3.93,11.79);
    const steam = makeSteam(vent, steamTexture, lite, index * .31,.48,.86,release);
    const drain=group(face,1.332,1.166,.717);
    drain.rotation.y=1.23;
    drain.scale.setScalar(.69);
    cylinder(face,.047,.439,copper,1.332,.912,.717,36);
    cylinder(face,.074,.044,machined,1.332,1.14,.717,36);
    ring(face,.049,.008,machined,1.332,.767,.717).rotation.x=Math.PI/2;
    const blowdown=makeSteam(drain,steamTexture,lite,.19+index*.27,.68);
    const {grip:valve,stem}=handwheel(face,machined,lite);
    const rack = group(face, 0, 0, .895);
    // Journal blocks bridge the distance from the casing to each rotating hub.
    for(const [x,y] of [[-.15,1.69],[.65,top],[.81,bottom],[-.10,axle],[eccX,axle]]){
      casting(face,2.147,.115,.136,.013,housing,0,y,.585);
      cylinder(face,.126,.205,housing,x,y,.686,16).rotation.x=Math.PI/2;
      cylinder(face,.083,.19,machined,x,y,.793,12).rotation.x=Math.PI/2;
    }
    const dial=skyClock.face(rack,index);
    const boost=respond(dial.frame,.761);
    const test=respond(valve,.235);
    const tap=new ManualDrive('spring',1.58).bind(valve,1,'z',.224);
    const primary = gear(rack, -.15, 1.69, pitch*34, 34, index % 2 ? wheelSteel : battered);
    ring(primary, .755, .024, copper, 0, 0, .112);
    ring(primary, .62, .016, edge, 0, 0, .115);
    const upper = gear(rack, .65, top, pitch*19, 19, copper);
    const lower = gear(rack, .81, bottom, pitch*15, 15, wheelSteel);
    const small = gear(rack, -.10, axle, pitch*14, 14, bronze);
    if (!lite) {
      for (const [wheel, radius] of [[primary,pitch*34],[upper,pitch*19],[small,pitch*14]] as const) {
        ring(wheel,radius*.76,.009,machined,0,0,.116);
        ring(wheel,radius*.265,.013,bronze,0,0,.123);
        // Recessed thrust washer and a keyed hub. The sweep of the outer
        // teeth, gear module, journal and hand drive are unchanged.
        turned(wheel,[[radius*.124,.118],[radius*.214,.118],[radius*.219,.121],
          [radius*.216,.13],[radius*.179,.136],[radius*.147,.136],
          [radius*.142,.131],[radius*.124,.131],[radius*.124,.118]],
          machined,0,0,0,48).rotation.x=Math.PI/2;
        cylinder(wheel,radius*.145,.041,dark,0,0,.142,12).rotation.x=Math.PI/2;
        casting(wheel,radius*.045,radius*.057,.013,.003,steel,0,radius*.171,.134);
        cylinder(wheel,radius*.096,.032,machined,0,0,.164,6).rotation.x=Math.PI/2;
        const holes=lighteningCount(Math.round(radius/pitch));
        for (let i=0;i<holes;i++) {
          const angle=(i+(holes===6?.5:0))*2*Math.PI/holes;
          const x=radius*.53*Math.cos(angle), y=radius*.53*Math.sin(angle);
          place(wheel,new Mesh(new TorusGeometry(radius*.154,.006,9,56),machined),x,y,.113);
          const bx=radius*.68*Math.cos(angle+Math.PI/holes),by=radius*.68*Math.sin(angle+Math.PI/holes);
          cylinder(wheel,.022,.006,dark,bx,by,.107,18).rotation.x=Math.PI/2;
          cylinder(wheel,.017,.023,edge,bx,by,.12,6).rotation.x=Math.PI/2;
        }
        // Retain the wheel’s gear coordinates when batching fittings.
        batchDetails(wheel,1);
      }
    }
    casting(face,.37,.98,.26,.026,housing,-.84,2.96,.59).rotation.z=.24;
    if(!lite){
      const plate=group(face,-.84,2.96,.726);
      plate.rotation.z=.24;
      casting(plate,.283,.854,.021,.01,copper);
      casting(plate,.237,.768,.024,.01,dark,0,0,.009);
      for(let j=0;j<11;j++)casting(plate,.205,.024,.016,.005,bronze,0,.063*(j-5),.024).rotation.x=.26;
      for(const x of [-.118,.118])for(const y of [-.394,.394])screw(plate,x,y,.011,.014,7*x+y);
      batchRigid(plate);
    }
    batchDetails(face,0);
    const eccentric=gear(rack,eccX,axle,pitch*16,16,battered);
    cylinder(eccentric,.056,.423,machined,.19,0,.329,20).rotation.x=Math.PI/2;
    cylinder(eccentric,.081,.05,copper,.19,0,.129,20).rotation.x=Math.PI/2;
    const link=group(rack);
    link.name='Tower · link';
    casting(link,.076,.65,.043,.009,copper);
    casting(link,.033,.58,.048,.006,housing);
    for(const end of [-.325,.325]){
      cylinder(link,.069,.079,machined,0,end,0,16).rotation.x=Math.PI/2;
      if(!lite){
        turned(link,[[.031,.039],[.061,.039],[.064,.043],[.059,.049],
          [.045,.049],[.042,.045],[.031,.045]],bronze,0,end,0,36).rotation.x=Math.PI/2;
        cylinder(link,.036,.016,steel,0,end,.047,6).rotation.x=Math.PI/2;
        cylinder(link,.014,.006,dark,0,end,.056,12).rotation.x=Math.PI/2;
      }
    }
    batchDetails(link,0);
    const piston=group(rack,eccX,2.18,.494);
    piston.name='Tower · piston';
    cylinder(piston,.048,.68,edge,0,-.34,0,18);
    cylinder(piston,.056,.086,machined,0,0,.005,20).rotation.x=Math.PI/2;
    const guide=group(rack,eccX,1.942,.494);
    turned(guide,[[.05,-.229],[.11,-.229],[.11,.229],[.05,.229],[.05,-.229]],housing);
    for(const side of [-1,1]){
      turned(guide,[[.109,-.027],[.125,-.027],[.13,-.022],[.13,.022],[.125,.027],
        [.109,.027],[.109,-.027]],machined,0,side*.195);
      if(!lite){
        bead(guide,.111,.005,bronze,0,side*.151).rotation.x=Math.PI/2;
        for(let j=0;j<6;j++){
          const a=Math.PI*j/3;
          cylinder(guide,.008,.016,steel,.119*Math.cos(a),.221*side,.119*Math.sin(a),6);
        }
      }
    }
    casting(guide,.119,.16,.708,.012,housing,-.285,.093,-.265);
    casting(guide,.267,.144,.123,.012,housing,-.21,.093,0);
    batchDetails(guide,0);
    box(face, .31, .12, .23, copper, -.84, 3.44, .73);
    line.bind(primary).bind(upper,-34/19).bind(lower,-34/15)
      .bind(small,34/14).bind(eccentric,-34/16).bind(dial.frame,1,'z',.742)
      .bind(dial.frame.getObjectByName('Tower · hand')!,-1.42);
    followInput(stem,valve);
    followInput(link,eccentric);
    followInput(piston,eccentric);
    followInput(guide,eccentric);
    return { stem, tap, dial:dial.pose, boost, test, primary, upper, lower, small, eccentric, link, piston, steam, blowdown, valve, release, port:steamPorts.get(vent)! };
  });

  const crown=place(machine,new PointLight(0xffb065,24,6.6,2),0,3.62,.68);
  crown.name='Tower · crown light';
  if (!lite) machine.traverse((object) => {
    if (!(object instanceof Mesh) || object.material instanceof MeshBasicMaterial) return;
    object.castShadow = !object.userData.inlay;
    object.receiveShadow = true;
  });
  return (time: number, focus=0,now=time) => {
    time=runningTime(machine,time);
    const stalled=jammed(machine);
    const load=Math.sin(time*1.47);
    const pressure=parent.userData.linePressure??1;
    crown.color.setHex(stalled?0xf67442:0xffb065);
    crown.intensity=stalled?5+3*pressure:13.8+12*focus+.75*load;
    hotMetal.emissiveIntensity = .19+(.20+.24*focus+.058*load)*pressure;
    // Three banks share one line shaft. Turning a pinion on the back of
    // the tower drives the other two clocks, pistons and armillary as well.
    const input=line.read(time*.49+(machine.userData.powerStroke??0)+trains.reduce((sum,t)=>sum+t.boost.advance*.62,0));
    receiver(input);
    skyClock.animate(input/.49,focus);
    machine.userData.rotorAngle=input;
    rotor.rotation.y=input*.24/.49;
    for (const [index, train] of trains.entries()) {
      const phase = input+index*.49;
      train.dial(phase);
      train.primary.rotation.z = phase;
      train.upper.rotation.z = meshPhase(phase,34,19,.80,top-1.69);
      train.lower.rotation.z = meshPhase(phase,34,15,.96,bottom-1.69);
      train.small.rotation.z = meshPhase(train.upper.rotation.z,19,14,-.75,axle-top);
      const crank = meshPhase(train.small.rotation.z,14,16,eccX+.1,0);
      train.eccentric.rotation.z=crank;
      train.steam(now);
      train.blowdown(now);
      const automatic=-.63*train.release(time+.14)-.75*train.test.value;
      train.valve.rotation.z = train.tap.read(automatic);
      if(train.tap.stopped||train.test.value>.001||Math.abs(train.valve.rotation.z-automatic)>.001)
        train.port.opening=Math.max(0,Math.min(1,-train.valve.rotation.z/.63));
      train.valve.position.z=1.249-.012*train.valve.rotation.z;
      train.stem.position.z=1.145-.012*train.valve.rotation.z;
      train.stem.rotation.z=train.valve.rotation.z;
      const dx=.19*Math.cos(crank), dy=Math.sqrt(.65**2-dx**2);
      const pinY=axle+.19*Math.sin(crank);
      train.link.position.set(eccX+dx/2,pinY-dy/2,.584);
      train.link.rotation.z=-Math.atan2(dx,dy);
      train.piston.position.y=pinY-dy;
    }
  };
}
