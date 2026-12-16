import { indexBlank } from './rigid-batch';
import { ManualDrive } from './manual-drive';
import { respond } from './interaction';
import { Float32BufferAttribute, ExtrudeGeometry, Mesh, Path, Shape, Vector2, type Object3D } from 'three';
import { stockGeometry, highDetail, batchDetails, batchRigid, box, brass, cylinder, dark, edge, finish, group, place, ring, steel } from './parts';
import { bend, casting, machinedEnd, screw, section, turned } from './foundry';
import { dialGlass, dialHand, pressureDial } from './instrument';
import { textureMaterial } from './material-maps';

const half=Math.PI/2,turn=2*Math.PI;

// At the line of centres a tooth crest meets a valley. Radii here and
// below are *pitch* radii. All gears on one train share the same module.
export function meshPhase(angle:number,teeth:number,driven:number,dx:number,dy:number){
  const axis=Math.atan2(dy,dx);
  return axis+Math.PI+(teeth*(axis-angle)-Math.PI)/driven;
}

export function lighteningCount(teeth:number){
  return teeth===34?6:teeth===15||teeth===16?4:5;
}
export function gearOutline(teeth:number,pitch:number,samples:number){
  const module=2*pitch/teeth,pressure=Math.PI/9;
  const root=pitch-1.22*module,tip=pitch+.91*module,base=pitch*Math.cos(pressure);
  const involute=(angle:number)=>Math.tan(angle)-angle;
  const width=(radius:number)=>.467*Math.PI/teeth+involute(pressure)-
    involute(Math.acos(Math.min(1,base/radius)));
  const outline:Vector2[]=[];
  const point=(angle:number,r:number)=>outline.push(new Vector2(r*Math.cos(angle),r*Math.sin(angle)));
  const start=Math.max(base,root+.08*module);
  for(let tooth=0;tooth<teeth;tooth++){
    const a=turn*tooth/teeth;
    point(a-width(start)-.06*Math.PI/teeth,root);
    for(let i=0;i<=samples;i++){
      const radius=start+(tip-start)*i/samples;
      point(a-width(radius),radius);
    }
    point(a,tip);
    for(let i=samples;i>=0;i--){
      const radius=start+(tip-start)*i/samples;
      point(a+width(radius),radius);
    }
    point(a+width(start)+.06*Math.PI/teeth,root);
    point(a+Math.PI/teeth,root);
  }
  return outline;
}
function gearShape(teeth:number,pitch:number){
  const shape=new Shape(gearOutline(teeth,pitch,highDetail()?9:4));
  shape.closePath();
  const holes=lighteningCount(teeth);
  const bore=new Path();bore.absarc(0,0,pitch*.171,0,turn,true);shape.holes.push(bore);
  for(let i=0;i<holes;i++){
    const hole=new Path(),a=(i+(holes===6?.5:0))*turn/holes;
    hole.absarc(Math.cos(a)*pitch*.53,Math.sin(a)*pitch*.53,pitch*.148,0,turn,true);
    shape.holes.push(hole);
  }
  return gearBlank(shape,teeth,pitch,highDetail());
}

export function gearBlank(shape:Shape,teeth:number,pitch:number,detail:boolean,broken=false){
  const module=2*pitch/teeth,holes=lighteningCount(teeth);
  const blank=new ExtrudeGeometry(shape,{depth:.1,bevelThickness:broken?.0014:.003,
    bevelSize:module*(broken?.012:.019),bevelSegments:detail&&!broken?4:1,curveSegments:detail?(broken?14:28):9});
  // Both faces share the arbor as their UV centre. Keep the stamping on
  // the faces and give the tooth flanks longitudinal tooling marks.
  const {position,uv}=blank.attributes;
  const cap=blank.groups[0].count;
  const gearSite=new Float32BufferAttribute(new Float32Array(position.count*4),4);
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i);
    let fresh=false;
    if(broken&&i>=cap){
      const r=Math.hypot(x,y)/pitch,step=turn/holes;
      const a=Math.atan2(y,x)/step-(holes===6?.5:0);
      const hole=(Math.round(a)+(holes===6?.5:0))*step;
      const d=Math.hypot(x/pitch-.53*Math.cos(hole),y/pitch-.53*Math.sin(hole));
      fresh=r>.182&&r<1-2.44/teeth-.006&&Math.abs(d-.148)>.012;
    }
    gearSite.setXYZW(i,x/pitch,y/pitch,position.getZ(i)*10,fresh?-holes:holes);
    if(i<cap)uv.setXY(i,.5+x/(pitch*2.35),.5+y/(pitch*2.35));
    else uv.setXY(i,.034+(x+.61*y)/pitch*.076,.07+position.getZ(i)*2.1);
  }
  if(detail)blank.setAttribute('gearSite',gearSite);
  blank.userData.gear=true;
  return indexBlank(blank);
}

export function gear(parent:Object3D,x:number,y:number,pitch:number,teeth:number,material=brass){
  const wheel=group(parent,x,y);
  wheel.name='Gear · '+teeth;
  wheel.userData.pitch=pitch;
  const blank=stockGeometry(`gear:${teeth}:${pitch}`,()=>gearShape(teeth,pitch));
  place(wheel,new Mesh(blank,material));
  ring(wheel,pitch*.31,Math.min(.018,pitch*.044),steel,0,0,.104);
  // Flared, keyed hub through a pierced web. A thin rear counterbore
  // clears the fixed journal; its location matters on the smaller drive.
  const disk=lighteningCount(teeth)===6;
  const root=pitch*.164,flange=pitch*(disk?.284:.244);
  turned(wheel,[[0,-.0055],[root,-.0055],[root,.103],[flange,.103],
    [flange-.002,.107],[pitch*.228,.111],[pitch*.217,.116],[pitch*.211,.1195],[0,.1195]],
    edge,0,0,0,disk?88:52).rotation.x=half;
  if(highDetail()){
    machinedEnd(wheel,flange,root+.0007,.0024,steel,0,0,-.0043).rotation.x=half;
    const key=pitch*.162;
    casting(wheel,pitch*.067,pitch*.046,.003,.0006,brass,0,key,-.0043);
    for(let j=0;j<(disk?6:3);j++){
      const a=turn*j/(disk?6:3);
      cylinder(wheel,.014*pitch,.0031,steel,.279*pitch*Math.cos(a),.279*pitch*Math.sin(a),-.004,6).rotation.x=half;
    }
  }
  return wheel;
}

export function makeDrive(parent:Object3D){
  const drive=group(parent,0,1.032);
  drive.name='Bench engine · duplex pump';
  const base=group(drive);
  base.userData.bolted=true;
  const iron=textureMaterial(finish(0x244b48,.42,.65),'cast-iron',2,1,.014);
  const bronze=finish(0xb77b46,.62,.49),bright=finish(0xe4b466,.64,.34);
  const cast=finish(0x303f40,.56,.47);
  casting(base,2.38,.118,.864,.024,cast,-.046,.06,-.045);
  casting(base,2.32,.014,.839,.006,brass,-.046,.123,-.045);
  casting(base,2.22,.084,.783,.019,iron,-.046,.16,-.052);
  // A real bore through the backplate carries the first steam inlet.
  const panel=new Shape();
  panel.moveTo(-.941,-.4505);
  panel.lineTo(.941,-.4505);panel.quadraticCurveTo(.98,-.4505,.98,-.4115);
  panel.lineTo(.98,.4115);panel.quadraticCurveTo(.98,.4505,.941,.4505);
  panel.lineTo(-.941,.4505);panel.quadraticCurveTo(-.98,.4505,-.98,.4115);
  panel.lineTo(-.98,-.4115);panel.quadraticCurveTo(-.98,-.4505,-.941,-.4505);
  const port=new Path();port.absarc(.104,.061,.034,0,turn,true);panel.holes.push(port);
  section(base,panel,.179,iron,-.086,.629,-.217,.003);
  machinedEnd(base,.029,.0147,.179,steel,.018,.69,-.217).rotation.x=half;
  machinedEnd(base,.051,.016,.0105,bronze,.018,.69,-.31175).rotation.x=half;
  cylinder(base,.0139,.1895,bright,.018,.69,-.22225,28).rotation.x=half;
  casting(base,1.94,.075,.341,.015,steel,-.086,1.077,-.192);
  casting(base,1.99,.018,.349,.006,bronze,-.086,1.117,-.192);
  for(const x of [-1,.768]){
    casting(base,.147,.856,.309,.028,cast,x,.648,-.155);
    for(const y of [.265,.997]){
      casting(base,.185,.049,.336,.009,brass,x,y,-.155);
      casting(base,.162,.026,.325,.007,steel,x,y+.035,-.155);
    }
    cylinder(base,.042,.032,bright,x,1.139,-.159,6);
  }
  for(const y of [.312,.958]){
    casting(base,1.65,.029,.045,.009,steel,-.111,y,-.113);
    box(base,1.65,.006,.003,bronze,-.111,y,-.089);
  }
  for(let j=0;j<14;j++)screw(base,-1.141+j*.168,.067,.381,.012,j*1.35);
  for(const x of [-1.12,-.91,.73,.996])for(const z of [-.386,.295]){
    cylinder(base,.026,.021,brass,x,.198,z,8);
    cylinder(base,.014,.018,steel,x,.212,z,6);
  }

  const cx=.018,cy=.69,fx=.76,fy=.75,sx=.928;
  const span=.648,unit=span/(21+13);
  const large=gear(drive,cx-span,cy,unit*21,21,bronze);
  const small=gear(drive,cx,cy,unit*13,13,brass);
  for(const [wheel,r] of [[large,unit*21],[small,unit*13]] as const){
    wheel.position.z=.026;
    ring(wheel,r*.746,.005,bright,0,0,.105);
    cylinder(wheel,r*.186,.026,cast,0,0,.122,16).rotation.x=half;
    cylinder(wheel,r*.122,.033,bright,0,0,.133,6).rotation.x=half;
    for(let i=0;i<5;i++){
      const a=i*turn/5;
      ring(wheel,r*.163,.004,bright,r*.53*Math.cos(a),r*.53*Math.sin(a),.103);
      screw(wheel,r*.645*Math.cos(a+Math.PI/5),r*.645*Math.sin(a+Math.PI/5),.106,.011,a);
    }
    batchDetails(wheel,1);
    cylinder(base,r*.29,.175,cast,wheel.position.x,cy,-.069).rotation.x=half;
  }

  // The crank, bell crank and pump head share the back plane. The two
  // coupling rods run on the front plane, with journals between them.
  const radius=.155,arm=.263,beam=.723,throwArm=.166,drop=.182;
  const crank=group(drive,cx,cy,.203),rocker=group(drive,fx,fy,.203);
  crank.name='Drive · crank';
  const boost=respond(crank,.273);
  rocker.name='Drive · bell crank';
  cylinder(base,.058,.193,steel,fx,fy,.074).rotation.x=half;
  casting(crank,.252,.073,.043,.012,cast,.055);
  casting(crank,.053,.134,.045,.012,bronze,-.058);
  cylinder(crank,.053,.051,bronze,0,0,0,24).rotation.x=half;
  cylinder(crank,.021,.022,edge,0,0,.02,6).rotation.x=half;
  casting(rocker,arm,.068,.046,.014,iron,arm/2);
  casting(rocker,.067,throwArm,.046,.014,iron,0,-throwArm/2);
  casting(rocker,Math.hypot(arm,throwArm)*.55,.026,.033,.007,steel,arm*.27,-throwArm*.27)
    .rotation.z=Math.atan2(throwArm,arm);
  cylinder(rocker,.059,.062,brass,0,0,0,32).rotation.x=half;
  cylinder(rocker,.036,.012,cast,0,0,.034,12).rotation.x=half;
  screw(rocker,0,0,.041,.018,.64);
  for(const [part,x,y] of [[crank,radius,0],[rocker,arm,0],[rocker,0,-throwArm]] as const){
    cylinder(part,.043,.055,bronze,x,y,.003,24).rotation.x=half;
  }
  batchDetails(crank,0);batchDetails(rocker,0);
  function rod(name:string,length:number){
    const link=group(drive,0,0,.282);
    link.name='Drive · '+name;
    casting(link,length,.053,.039,.008,edge);
    casting(link,length-.057,.024,.004,.002,steel,0,0,.02);
    for(const side of [-1,1]){
      const x=side*length/2;
      cylinder(link,.044,.058,brass,x,0,0,28).rotation.x=half;
      cylinder(link,.026,.083,cast,x,0,-.006,18).rotation.x=half;
      cylinder(link,.016,.02,bright,x,0,.036,6).rotation.x=half;
    }
    batchDetails(link,0);
    return (x:number,y:number,a:number,b:number)=>{
      link.position.set((x+a)/2,(y+b)/2,.282);
      link.rotation.z=Math.atan2(b-y,a-x);
    };
  }
  const tie=rod('tie rod',beam),pitman=rod('pump rod',drop);
  const plunger=group(drive,sx,0,.203);
  plunger.name='Drive · plunger';
  cylinder(plunger,.021,.292,edge,0,-.146,0,20);
  cylinder(plunger,.043,.057,bronze,0,0,0,24).rotation.x=half;
  batchDetails(plunger,0);
  turned(base,[[.024,.204],[.115,.204],[.115,.239],[.095,.256],[.095,.381],
    [.105,.391],[.105,.412],[.064,.432],[.046,.441],[.046,.455],[.024,.455],[.024,.204]],iron,sx,0,.203);
  for(const y of [.24,.277,.354,.39])ring(base,y===.24?.106:.096,.007,bright,sx,y,.203).rotation.x=half;
  const dial=group(base,.381,.91,-.028);
  cylinder(dial,.117,.091,bronze,0,0,0,36).rotation.x=half;
  ring(dial,.101,.012,bright,0,0,.048);
  cylinder(dial,.102,.008,pressureDial(),0,0,.049,48).rotation.x=half;
  const needle=group(drive,.381,.91,.029);
  needle.name='Drive · pressure';
  const check=respond(needle,.155);
  const indicator=new ManualDrive('spring',2.16).bind(needle,1,'z',.098);
  const shaft=new ManualDrive().couple(parent).bind(crank).bind(small,1,'z',unit*13).bind(large,-13/21,'z',unit*21);
  dialHand(needle,.102);
  // Keep the glass on the stationary drive, outside the rigid backplate.
  const lens=group(drive,.381,.91,.04);
  dialGlass(lens,.093,0);
  bend(base,[[sx,.331,.122],[.923,.322,-.029],[.865,.297,-.051],[.449,.297,-.051],
    [.381,.341,-.051],[.381,.814,-.051]],.017,bronze,32);
  for(const y of [.456,.701])cylinder(base,.026,.037,bright,.381,y,-.051,8);
  batchRigid(base);

  return (time:number)=>{
    const phase=shaft.read(time*1.15+1.24*boost.advance);
    parent.userData.machinePhase=phase/turn;
    small.rotation.z=phase;
    large.rotation.z=meshPhase(phase,13,21,-span,0);
    crank.rotation.z=phase;
    const px=cx+radius*Math.cos(phase),py=cy+radius*Math.sin(phase);
    // Circle intersection for a fixed-length rod and rocker. Always
    // use the upper solution, including on reverse playback.
    const dx=px-fx,dy=py-fy,d=Math.hypot(dx,dy);
    const along=(arm*arm+d*d-beam*beam)/(2*d);
    const rise=Math.sqrt(arm*arm-along*along);
    const x=(dx*along+dy*rise)/d,y=(dy*along-dx*rise)/d;
    rocker.rotation.z=Math.atan2(y,x);
    tie(px,py,fx+x,fy+y);
    const ex=fx+throwArm*y/arm,ey=fy-throwArm*x/arm;
    const foot=ey-Math.sqrt(drop*drop-(sx-ex)**2);
    pitman(ex,ey,sx,foot);
    plunger.position.y=foot;
    needle.rotation.z=indicator.read(.82-1.68*(.719-foot)/.201-.42*check.value);
  };
}
