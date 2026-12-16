import { contactPatch, fitting, wholeTool, type Mount } from './parts-index';
import {
  CanvasTexture, ExtrudeGeometry, Mesh, MeshBasicMaterial, Path, PlaneGeometry, Shape,
  type Material, type Object3D,
} from 'three';
import { bead, bend, casting, screw, section, turned } from './foundry';
import { textureMaterial } from './material-maps';
import { box, brass, cylinder, dark, darkWood, edge, finish, group, place, steel } from './parts';

const half=Math.PI/2;

// One set per room. Clean shoulders on a tool respond quite differently
// from the cast housings, including in the low-resolution renderer.
export function toolFinishes(){
  const bronze=finish(0xe4aa59,.74,.30);
  const nickel=finish(0xa6b8bf,.84,.29);
  const copper=finish(0xc15a32,.73,.36);
  const blue=finish(0x12505b,.32,.41);
  const oxblood=finish(0x802c21,.34,.45);
  const felt=textureMaterial(finish(0x155257,.02,.97),'tweed',3,2,.014);
  const leather=textureMaterial(finish(0x97442c,.025,.78),'leather',2,3,.009);
  const grip=finish(0xa25930,.065,.46);
  const vellum=finish(0xdac493,.012,.88);
  for(const mat of [bronze,nickel,copper])mat.userData.machined=true;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const g=canvas.getContext('2d')!;
  const grad=g.createRadialGradient(48,48,0,48,48,48);
  grad.addColorStop(0,'#050506d9');
  grad.addColorStop(.59,'#05050691');
  grad.addColorStop(.85,'#05050634');
  grad.addColorStop(1,'#05050600');
  g.fillStyle=grad;
  g.fillRect(0,0,96,96);
  const shade=new MeshBasicMaterial({map:new CanvasTexture(canvas),transparent:true,depthWrite:false,opacity:.73});
  return {bronze,nickel,copper,blue,oxblood,felt,leather,grip,vellum,shade};
}
export type Finishes=ReturnType<typeof toolFinishes>;

export function contact(base:Object3D,m:Finishes,w:number,d:number,x:number,y:number,z:number,owner?:Mount|Object3D){
  const patch=place(base,new Mesh(new PlaneGeometry(w,d),m.shade),x,y,z);
  patch.rotation.x=-half;
  if(owner)contactPatch(patch,owner);
  return patch;
}

// Flip-down extension supported from the existing edge, without posts in the aisle.
// The origin is at the centre of its top surface.
export function wing(parent:Object3D,m:Finishes,side:number,edgeX:number,z:number,width:number,depth:number,y=1.0325){
  const desk=group(parent,side*(edgeX+width/2),y,z);
  casting(desk,width,.069,depth,.009,darkWood,0,-.035);
  casting(desk,width+.004,.014,depth+.005,.004,brass,0,-.064);
  box(desk,width-.024,.003,depth-.022,m.felt,0,.001);
  for(const sign of [-1,1]){
    const x=-side*(width/2-.022),d=sign*(depth/2-.071);
    box(desk,.087,y-.799,.052,steel,x,-(y-.80)/2-.016,d);
    const reach=width-.104, rise=y-.869;
    box(desk,Math.hypot(reach,rise),.031,.033,steel,x+side*reach/2,-.067-rise/2,d)
      .rotation.z=side*Math.atan2(rise,reach);
    cylinder(desk,.027,.093,m.bronze,x,-.062,d,12).rotation.x=half;
    const mount=group(desk,side*(width/2-.051),-.031,sign*depth/2);
    mount.rotation.y=sign<0?Math.PI:0;
    screw(mount,0,0,0,.01,.58);
  }
  fitting('support',desk);
  return desk;
}

// A forged combination spanner with a true open jaw and a bored ring end.
// Tools on a rack stand in XY. A tool laid on felt is pitched back 90 degrees.
function wrenchHead(){
  const s=new Shape();
  s.moveTo(-.009,.095);
  s.bezierCurveTo(-.041,.103,-.041,.141,-.017,.154);
  s.lineTo(-.017,.126);s.lineTo(-.010,.117);s.lineTo(.013,.117);
  s.lineTo(.018,.126);s.lineTo(.018,.154);
  s.bezierCurveTo(.039,.144,.046,.110,.011,.094);
  s.bezierCurveTo(.007,.055,.006,-.046,.011,-.073);
  s.bezierCurveTo(.044,-.086,.034,-.131,0,-.131);
  s.bezierCurveTo(-.034,-.131,-.044,-.086,-.009,-.071);
  s.bezierCurveTo(-.006,-.052,-.007,.062,-.009,.095);s.closePath();
  const hole=new Path();
  for(let i=0;i<24;i++){
    const a=-i*Math.PI/12,r=i%2?.016:.019;
    const x=r*Math.cos(a),y=-.101+r*Math.sin(a);
    if(i)hole.lineTo(x,y);else hole.moveTo(x,y);
  }
  hole.closePath();
  s.holes.push(hole);
  return new ExtrudeGeometry(s,{depth:.006,bevelSegments:2,bevelSize:.00076,bevelThickness:.00087,curveSegments:12});
}
let spanner:ExtrudeGeometry|undefined;
export function wrench(base:Object3D,m:Finishes,x:number,y:number,z:number,scale=1){
  const tool=group(base,x,y,z);
  tool.scale.setScalar(scale);
  place(tool,new Mesh(spanner??=wrenchHead(),m.nickel));
  for(const s of [-1,1]){
    casting(tool,.009,.124,.0011,.00036,steel,0,.012,.003+s*.0041);
    casting(tool,.006,.064,.0009,.00028,edge,0,.031,.003+s*.0048);
    box(tool,.0011,.026,.0042,edge,s*.017,.14,.003);
  }
  return wholeTool(tool,'wrench');
}

export function driver(base:Object3D,m:Finishes,x:number,y:number,z:number,scale=1){
  const tool=group(base,x,y,z);
  tool.scale.setScalar(scale);
  turned(tool,[[0,-.119],[.007,-.119],[.013,-.106],[.019,-.094],[.020,-.061],
    [.014,-.023],[.013,-.011],[.015,-.004],[0,-.004]],darkWood,0,0,0,14);
  // Only the part grasped while turning is polished.
  turned(tool,[[.0194,-.085],[.0208,-.064],[.0193,-.05],[.0157,-.034]],m.grip,0,0,0,14);
  for(const h of [-.103,-.017,-.007])cylinder(tool,.016,.005,m.bronze,0,h,0,14);
  cylinder(tool,.010,.018,brass,0,.002,0,10);
  cylinder(tool,.0046,.113,m.nickel,0,.065,0,10);
  const bit=new Shape();
  bit.moveTo(-.0036,.112);bit.lineTo(-.004,.12);bit.lineTo(-.006,.133);
  bit.lineTo(-.006,.14);bit.lineTo(.006,.14);bit.lineTo(.006,.133);
  bit.lineTo(.004,.12);bit.lineTo(.0036,.112);bit.closePath();
  section(tool,bit,.0026,m.nickel,0,0,0,.00028);
  turned(tool,[[.004,.004],[.011,.004],[.011,.011],[.008,.014],[.005,.017],[.004,.017]],m.bronze);
  return wholeTool(tool,'driver');
}

export function dividers(parent:Object3D,m:Finishes,x:number,y:number,z:number,support?:Mount){
  const tool=group(parent,x,y,z);
  for(const s of [-1,1]){
    const blade=group(tool);
    blade.rotation.z=.29*s;
    const cheek=new Shape();
    cheek.moveTo(-.009,.006);cheek.lineTo(-.011,-.019);
    cheek.quadraticCurveTo(-.008,-.056,-.005,-.181);cheek.lineTo(.005,-.181);
    cheek.quadraticCurveTo(.009,-.038,.011,-.019);cheek.lineTo(.009,.006);cheek.closePath();
    section(blade,cheek,.0085,m.bronze,0,0,s*.0044,.00065);
    cylinder(blade,.008,.012,steel,0,-.123,0,16).rotation.x=half;
    turned(blade,[[0,-.256],[.006,-.19],[.007,-.179],[0,-.179]],m.nickel,0,0,0,10);
    cylinder(blade,.009,.024,dark,0,-.176,0,12);
  }
  cylinder(tool,.021,.02,steel,0,0,0,18).rotation.x=half;
  screw(tool,0,0,.012,.011,.42);
  cylinder(tool,.003,.111,m.nickel,0,-.125,0,8).rotation.z=half;
  cylinder(tool,.009,.013,brass,.045,-.125,0,10).rotation.z=half;
  return wholeTool(tool,'dividers',support);
}

export function volume(parent:Object3D,m:Finishes,x:number,y:number,z:number,binding:Material,support?:Mount){
  const book=group(parent,x,y,z);
  casting(book,.261,.052,.199,.006,m.vellum,0,.03,0);
  for(const h of [.004,.057])casting(book,.271,.008,.212,.003,binding,0,h,0);
  box(book,.255,.003,.001,darkWood,0,.032,.099);
  casting(book,.27,.063,.029,.012,binding,0,.031,.094);
  for(const dx of [-.107,-.089,.089,.107]){
    box(book,.005,.056,.003,m.bronze,dx,.03,.109);
  }
  box(book,.135,.034,.002,darkWood,0,.03,.109);
  box(book,.105,.004,.002,m.bronze,0,.03,.111);
  box(book,.093,.001,.051,brass,0,.061,0);
  box(book,.088,.001,.046,binding,0,.062,0);
  return wholeTool(book,'book',support);
}

// A rack fixed to the back edge of the extension with pegs through the
// ring ends. Three different lengths keep the silhouette legible at distance.
export function toolRack(parent:Object3D,m:Finishes,x:number,y:number,z:number,lite:boolean){
  const rack=group(parent,x,y,z);
  casting(rack,.47,.379,.037,.012,darkWood,0,.195);
  box(rack,.438,.33,.018,steel,0,.198,.017);
  for(const h of [.05,.34]){
    box(rack,.467,.02,.033,brass,0,h,.024);
    for(const s of [-1,1])screw(rack,.203*s,h,.042,.008,.58*s);
  }
  for(const [i,scale] of [1,.84,.69].entries()){
    const x=-.161+i*.081;
    cylinder(rack,.007,.048,m.bronze,x,.329,.049,12).rotation.x=half;
    wrench(rack,m,x,.329-.112*scale,.047,scale).rotation.z=Math.PI;
  }
  box(rack,.181,.019,.053,darkWood,.116,.14,.045);
  for(const [i,scale] of [1,.92,.78].entries()){
    const x=.061+.055*i;
    driver(rack,m,x,.151+.046*scale,.053,scale).rotation.z=Math.PI;
  }
  if(!lite)for(const x of [-.191,.191]){
    bend(rack,[[x,.035,-.096],[x,.048,-.056],[x,.152,0]],.008,brass,7);
    cylinder(rack,.019,.037,dark,x,.021,-.095,10);
  }
  return rack;
}

// Small jaws, two opposing scales, sliding brass saddle and thumb wheel.
export function caliper(base:Object3D,m:Finishes,x:number,y:number,z:number,lite:boolean){
  const rule=group(base,x,y,z);
  box(rule,.326,.007,.022,m.nickel,0,.004);
  for(const [s,dx] of [[1,-.136],[-1,-.039]]){
    box(rule,.031,.013,.043,s<0?m.bronze:steel,dx,.007,-.004);
    box(rule,.014,.009,.069,m.nickel,dx,.005,.038);
    box(rule,.022,.009,.013,m.nickel,dx+.005*s,.005,.071);
    cylinder(rule,.006,.011,brass,dx,.015,-.004,10);
  }
  if(!lite)for(let i=0;i<34;i++){
    box(rule,.001,.0006,i%5?.005:.011,dark,-.023+i*.005,.0073,-.005);
  }
  return wholeTool(rule,'caliper');
}
