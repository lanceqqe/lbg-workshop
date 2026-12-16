import { ManualDrive, followInput } from './manual-drive';
import { respond } from './interaction';
import { Mesh, RingGeometry, Shape, SphereGeometry, type Group, type Object3D } from 'three';
import { caliper, contact, driver, type Finishes, wing } from './bench-tools';
import { drawingPaper } from './drafting';
import { bead, bend, casting, machinedEnd, screw, section, turned } from './foundry';
import { gear, meshPhase } from './machines';
import { chapterRing } from './orrery';
import { batchRigid, box, brass, cylinder, dark, edge, finish, group, place, ring, steel } from './parts';
import { makeRegulator } from './regulator';

const half=Math.PI/2, tau=Math.PI*2;

// The bench copy of the tower's sidereal clock is still missing its glass.
// The two pitch circles share a tangent; the clock hand is keyed to the
// larger wheel, ahead of the bearing caps and clear of the second arbor.
function movement(parent:Object3D,m:Finishes,lite:boolean) {
  const cradle=group(parent,.003,.004,-.055);
  cradle.rotation.y=.39;
  cradle.name='Prototype · sidereal movement';
  const frame=group(cradle);
  const height=.393;
  const boost=respond(cradle,.315,0,height,.04);
  casting(frame,.53,.032,.237,.009,steel,0,.016);
  casting(frame,.51,.008,.217,.003,m.bronze,0,.035);
  casting(frame,.493,.033,.206,.014,m.blue,0,.053);
  for(const s of [-1,1]){
    const x=s*.175;
    for(const z of [-.08,.08])cylinder(frame,.015,.011,brass,x,.073,z,6);
    turned(frame,[[.048,.068],[.048,.08],[.039,.091],[.025,.112],[.029,.13],
      [.026,.15],[.038,.171],[.039,.193]],m.bronze,x,0,-.045,18);
    bend(frame,[[x,.084,.051],[x,.102,.018],[x,.168,-.033]],.012,m.blue,10);
    // The bent straps connect both journals to the back of the casting.
    bend(frame,[[x,.091,-.046],[x*.87,.26,-.091],[x*.6,.41,-.09],[x*.25,.625,-.074]],.017,brass,15);
  }
  const face=group(frame,0,height);
  // At the spring inspection distance the inside of the chapter ring
  // spans more than 1,000 px. Match the dial, rim and retaining fillet.
  const scale=new RingGeometry(.221,.287,lite?48:144);
  const {position,uv}=scale.attributes;
  for(let i=0;i<position.count;i++)
    uv.setXY(i,.5+position.getX(i)/.574,.5+position.getY(i)/.574);
  const dial=chapterRing();
  place(face,new Mesh(scale,dial),0,0,.044);
  // A hollow turned bezel leaves a real opening for the moving train.
  turned(face,[[.22,-.064],[.275,-.064],[.286,-.05],[.286,.04],[.221,.04],
    [.22,-.064]],m.blue,0,0,0,lite?48:144).rotation.x=half;
  for(const [r,z,w] of [[.285,.043,.009],[.22,.044,.006],[.288,-.042,.006],[.274,-.061,.012]]){
    ring(face,r,w,m.bronze,0,0,z,144);
  }
  cylinder(face,.23,.012,dark,0,0,-.057,56).rotation.x=half;
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    const mount=group(face,.292*Math.sin(a),.292*Math.cos(a));
    mount.rotation.z=-a;
    casting(mount,.04,.031,.11,.008,i%2?steel:brass,0,.003);
    screw(mount,0,.004,.058,.009,i*.724,32);
  }
  const jewel=finish(0x219c93,.24,.21);
  jewel.emissive.setHex(0x2cf0d8);
  const ruby=finish(0xa41f1d,.36,.19);
  const stone=new SphereGeometry(1,lite?12:20,lite?8:12);
  for(let i=0;i<4;i++){
    const a=(i+.5)*half;
    place(face,new Mesh(stone,ruby),.292*Math.sin(a),.292*Math.cos(a),.072).scale.set(.008,.008,.005);
  }
  const dx=.172,dy=-.109;
  const pitch=Math.hypot(dx,dy)/42;
  const x=-.059, y=.038;
  if(!lite){
    // The bridges live between the black backing and the underside of
    // the two wheels. Their scale is visible through the spoke openings.
    for(const radius of [.181,.198,.214])bead(face,radius,.0018,m.bronze,0,0,-.048,120);
    for(let i=0;i<60;i++){
      const a=i*tau/60;
      box(face,i%5?.0018:.0034,i%5?.008:.015,.002,m.nickel,
        .204*Math.sin(a),.204*Math.cos(a),-.047).rotation.z=-a;
    }
    for(const [px,py,a] of [[x,y,-.47],[x+dx,y+dy,-1.97]]){
      const bridge=group(face,px,py,-.04);
      bridge.rotation.z=a;
      casting(bridge,.036,.212,.013,.005,m.blue,0,.014);
      for(const s of [-1,1]){
        const o=.014+.09*s;
        cylinder(bridge,.022,.014,m.bronze,0,o,0,lite?24:36).rotation.x=half;
        screw(bridge,0,o,.009,.009,a+s*.685);
      }
      cylinder(bridge,.043,.018,steel,0,0,.002,lite?40:48).rotation.x=half;
      bead(bridge,.037,.003,m.bronze,0,0,.012);
    }
    for(const [px,py] of [[-.122,-.099],[.063,.104]]){
      cylinder(face,.025,.023,m.bronze,px,py,-.04,lite?32:40).rotation.x=half;
      bead(face,.016,.003,m.nickel,px,py,-.029);
      place(face,new Mesh(stone,ruby),px,py,-.03).scale.set(.014,.014,.009);
    }
  }
  const main=gear(cradle,x,height+y,28*pitch,28,m.bronze);
  const pinion=gear(cradle,x+dx,height+y+dy,14*pitch,14,m.copper);
  const drive=new ManualDrive().bind(main,1,'z',28*pitch).bind(pinion,-2,'z',14*pitch);
  for(const [wheel,n] of [[main,28],[pinion,14]] as const) {
    const radius=n*pitch;
    wheel.position.z=-.004;
    wheel.scale.z=.18;
    const cap=group(wheel);
    cap.scale.z=1/.18;
    const arbor=group(face,wheel.position.x,wheel.position.y-height);
    cylinder(arbor,radius*.22,.042,m.nickel,0,0,-.03,20).rotation.x=half;
    ring(cap,radius*.773,.0023,m.nickel,0,0,.019,88);
    cylinder(cap,radius*.234,.008,m.blue,0,0,.025,24).rotation.x=half;
    cylinder(cap,radius*.142,.011,m.bronze,0,0,.031,8).rotation.x=half;
    for(let i=0;i<5;i++){
      const a=i*tau/5;
      if(!lite)bead(cap,radius*.154,.0017,brass,radius*.53*Math.cos(a),radius*.53*Math.sin(a),.018,40);
      const r=radius*.57;
      screw(cap,r*Math.cos(a+.628),r*Math.sin(a+.628),.019,.0051,a);
    }
    if(n===28) {
      // The unglazed escapement carries one blued indicator and its counterweight.
      cylinder(cap,.011,.036,m.nickel,0,0,.046,lite?16:32).rotation.x=half;
      box(cap,.009,.178,.006,m.blue,0,.031,.066);
      box(cap,.003,.147,.002,m.bronze,0,.025,.07);
      bead(cap,.018,.004,m.bronze,0,.113,.067);
      place(cap,new Mesh(stone,jewel),0,.113,.067).scale.set(.015,.015,.011);
      cylinder(cap,.017,.007,m.copper,0,-.052,.067,lite?20:36).rotation.x=half;
      screw(cap,0,0,.071,.009,.72);
    }
    batchRigid(cap);
  }
  // The missing top cap exposes the timing screw, the rest of the case is closed.
  turned(face,[[.024,.306],[.024,.319],[.012,.326],[.012,.337],[.017,.339],
    [.017,.349],[0,.349]],m.bronze,0,0,0,16);
  if(!lite)for(let i=0;i<18;i++){
    const a=i*tau/18;
    cylinder(face,.0017,.013,m.nickel,.017*Math.cos(a),.344,.017*Math.sin(a),5);
  }
  // Open spring barrel, keyed to the small arbor. The pawl bears on
  // the sawteeth. Neither the ratchet nor its click owns a second clock.
  const barrel=group(cradle,x+dx,height+y+dy,.033);
  barrel.name='Clock · open spring barrel';
  const ratchet=new Shape();
  for(let i=0;i<18;i++){
    const a=i*tau/18;
    for(const [angle,r] of [[a,.0545],[a+.286,.058],[a+.313,.0545]]){
      if(i===0&&angle===0)ratchet.moveTo(r,0);
      else ratchet.lineTo(r*Math.cos(angle),r*Math.sin(angle));
    }
  }
  ratchet.closePath();
  section(barrel,ratchet,.005,m.bronze,0,0,0,.00032);
  cylinder(barrel,.047,.002,m.blue,0,0,.0036,64).rotation.x=half;
  machinedEnd(barrel,.052,.047,.014,brass,0,0,.0095).rotation.x=half;
  const coil=new Shape(),n=lite?88:280;
  for(const s of [1,-1])for(let i=0;i<=n;i++){
    const t=s===1?i/n:1-i/n,a=t*5.48*tau,r=.0081+t*.038+s*.00086;
    if(s===1&&!i)coil.moveTo(r,0);else coil.lineTo(r*Math.cos(a),r*Math.sin(a));
  }
  coil.closePath();
  section(barrel,coil,.0084,m.nickel,0,0,.0093,.0001);
  cylinder(barrel,.009,.018,m.bronze,0,0,.011,24).rotation.x=half;
  cylinder(barrel,.006,.009,m.nickel,0,0,.023,4).rotation.x=half;
  batchRigid(barrel);followInput(barrel,pinion);
  const pawl=group(cradle,x+dx+.061,height+y+dy+.042,.033);
  casting(pawl,.009,.049,.006,.0015,steel,-.003,-.019);
  cylinder(pawl,.006,.011,m.bronze,0,0,.001,14).rotation.x=half;
  batchRigid(pawl);followInput(pawl,pinion);
  const bridge=group(frame,x+dx+.061,height+y+dy+.042,.011);
  cylinder(bridge,.006,.038,m.nickel,0,0,0,18).rotation.x=half;
  casting(bridge,.015,.07,.008,.002,m.blue,0,.016,-.016);
  batchRigid(frame);
  return (angle:number,focus:number)=>{
    angle=drive.read(angle+boost.advance*1.05);
    main.rotation.z=angle;
    barrel.rotation.z=pinion.rotation.z=meshPhase(angle,28,14,dx,dy);
    pawl.rotation.z=.069+.044*Math.sin(pinion.rotation.z*18);
    jewel.emissiveIntensity=.08+1.23*focus;
    dial.emissiveIntensity=.095+.49*focus;
    return angle/tau;
  };
}

export function calibration(station:Group,m:Finishes,lite:boolean){
  const desk=group(station);
  desk.name='Calibration bench';
  // This is the original pressure jig, on the same datum as the sign slide.
  const fixture=group(desk,-1.125,1.1825,.197);
  fixture.name='Governor · calibration jig';
  fixture.rotation.y=-.315;
  const regulator=makeRegulator(fixture);
  const fixed=group(desk);
  const deskWing=wing(fixed,m,-1,1.35,.157,.726,.82,1.1825);
  // Lift the rotating assembly before batching the rigid furniture.
  const clock=group(desk,deskWing.position.x,deskWing.position.y,deskWing.position.z);
  const turn=movement(clock,m,lite);
  contact(deskWing,m,.716,.415,0,.0034,-.052);
  const plan=group(deskWing,.004,.004,.254);
  plan.rotation.y=.065;
  box(plan,.504,.001,.244,m.vellum);
  box(plan,.46,.001,.223,drawingPaper(true),.006,.0016,.003);
  caliper(plan,m,-.037,.0025,.001,lite).rotation.y=-.21;
  const handle=driver(plan,m,.169,.024,.002,.81);
  handle.rotation.x=-half;
  contact(plan,m,.06,.231,.169,.0023,.002,handle);
  const jig=group(fixed,fixture.position.x,fixture.position.y,fixture.position.z);
  jig.rotation.y=fixture.rotation.y;
  contact(jig,m,.263,.69,0,.0004,-.012);
  for(const s of [-1,1]){
    const z=s*.195;
    turned(jig,[[0,.115],[.022,.115],[.022,.127],[.017,.13],[.017,.149],[0,.149]],m.nickel,0,0,z,18);
    cylinder(jig,.019,.015,m.bronze,0,.149,z,8);
    box(jig,.023,.0012,.003,dark,0,.157,z).rotation.y=.26*s;
  }
  // Pressure feed returns around the rear of the worktop, away from the lid.
  bend(fixed,[[-1.077,1.26,.051],[-1.186,1.248,-.08],[-1.326,1.243,-.159],
    [-1.564,1.234,-.163],[-1.661,1.241,-.056],[-1.658,1.248,.103]],.012,m.copper,32);
  for(const x of [-1.29,-1.466])cylinder(fixed,.017,.03,m.bronze,x,1.243,-.16,12).rotation.z=half;
  batchRigid(fixed);
  return (time:number,focus:number)=>{
    const angle=time*.47;
    station.userData.machinePhase=turn(angle,focus);
    regulator.animate(time,.15+focus*.52+.105*Math.sin(2*angle));
  };
}
