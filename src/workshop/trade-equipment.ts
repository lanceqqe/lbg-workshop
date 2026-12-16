import { mount } from './parts-index';
import { airCylinder } from './sight-glass';
import { Mesh, MeshStandardMaterial, PlaneGeometry, type Material, type Object3D } from 'three';
import {
  caliper, contact, dividers, driver, volume, wing, type Finishes,
} from './bench-tools';
import { bead, bend, casting, screw, turned } from './foundry';
import { batchRigid, box, brass, cylinder, dark, darkWood, finish, group, place, steel } from './parts';

const half=Math.PI/2;

// Mount on the existing front (or rear) apron, away from the working
// stock and its operator control. Coordinates on top remain in bench space.
function leaf(root:Object3D,m:Finishes,x:number,depth:number,width:number,back=false,rise=0){
  const z=back?-.404:.436;
  const bracket=group(root,x,0,z);
  bracket.rotation.y=back?half:-half;
  const table=wing(bracket,m,1,0,0,depth,width,1.0325+rise);
  return group(root,x,table.position.y+.003,z+(back?-1:1)*depth/2);
}

function sample(root:Object3D,m:Finishes,x:number,y:number,z:number,step:number){
  const die=group(root,x,y,z);
  cylinder(die,.065,.01,step?m.copper:brass,0,.005,0,28);
  if(!step)return;
  bead(die,.056,.003,m.bronze,0,.011).rotation.x=half;
  if(step<2)return;
  cylinder(die,.013,.003,m.bronze,0,.011,0,12);
  for(let i=0;i<8;i++){
    const ray=group(die);
    ray.rotation.y=i*Math.PI/4;
    box(ray,.005,.003,.026,m.bronze,0,.011,.029);
  }
}

// A proof case next to the press shows the blank, the rim and the finished
// relief in order. The swing arm holds the loupe above the final piece.
function assay(root:Object3D,m:Finishes,lite:boolean) {
  const tray=leaf(root,m,-.941,.494,.614,false,.155);
  const c=group(tray,0,0,.056);
  c.rotation.y=.076;
  contact(c,m,.613,.306,0,.00045,0);
  casting(c,.508,.04,.205,.01,darkWood,0,.022);
  box(c,.482,.007,.18,m.oxblood,0,.044);
  for(const z of [-.095,.095])box(c,.495,.017,.007,m.bronze,0,.045,z);
  const lid=group(c,0,.044,-.1);
  lid.rotation.x=-.43;
  casting(lid,.512,.204,.031,.009,m.leather,0,.096);
  box(lid,.48,.171,.011,m.oxblood,0,.094,.015);
  for(const x of [-.151,.151]){
    cylinder(c,.016,.069,m.bronze,x,.045,-.099,10).rotation.z=half;
    box(lid,.008,.155,.004,brass,x/2,.095,.023);
  }
  for(const [i,x] of [-.158,0,.158].entries()){
    contact(c,m,.163,.16,x,.048,0);
    sample(c,m,x,.048,0,i);
    bead(lid,.062,.003,m.bronze,x,.093,.022);
    if(!lite)for(let k=0;k<8;k++) {
      const a=k*Math.PI/4;
      box(lid,.005,.02,.004,brass,x+.04*Math.sin(a),.093+.04*Math.cos(a),.022).rotation.z=-a;
    }
  }
  const stand=group(tray,.239,0,-.146);
  turned(stand,[[0,0],[.046,0],[.042,.018],[.021,.027],[.013,.051],[.013,.346],[0,.352]],m.bronze,0,0,0,16);
  bend(stand,[[0,.326,0],[.001,.334,.081],[-.059,.279,.178],[-.066,.252,.214]],.009,brass);
  const loupe=group(stand,-.078,.228,.273);
  loupe.rotation.x=-1.145;
  bead(loupe,.078,.01,m.bronze);
  const lens=finish(0x9dabbb,.39,.165);
  lens.transparent=true;lens.opacity=.32;lens.depthWrite=false;
  cylinder(loupe,.072,.008,lens,0,0,0,32).rotation.x=half;
  for(let i=0;i<4;i++)sample(tray,m,-.21,.001+.01*i,-.168,0);
  driver(tray,m,-.026,.018,-.178,.79).rotation.z=-half;
}

// Capture the difference between spooled wire and the empty bobbin beside
// it with a common mandrel profile and tightly pitched windings.
function winding(root:Object3D,m:Finishes,lite:boolean) {
  const tray=leaf(root,m,.967,.512,.582);
  const rack=group(tray,0,0,-.081);
  casting(rack,.522,.031,.205,.009,darkWood,0,.016);
  box(rack,.498,.009,.189,brass,0,.034);
  const wire=m.copper;
  for(const [i,x] of [-.167,0,.167].entries()){
    const spool=group(rack,x,.039);
    const h=[.255,.397,.30][i],r=[.069,.072,.03][i];
    cylinder(spool,.024,h+.034,steel,0,(h+.034)/2,0,14);
    cylinder(spool,r,h-.034,i===2?darkWood:wire,0,h/2,0,20);
    for(const y of [.012,h-.012]){
      cylinder(spool,.081,.02,i===2?brass:m.blue,0,y,0,22);
      bead(spool,.079,.003,m.bronze,0,y).rotation.x=half;
    }
    cylinder(spool,.031,.029,m.bronze,0,h+.016,0,8);
    if(i===2)continue;
    const steps=lite?9:22;
    for(let n=0;n<steps;n++){
      const y=.025+(h-.05)*(n+.5)/steps;
      bead(spool,r,.003,(n%7)?wire:brass,0,y).rotation.x=half;
    }
  }
  bend(tray,[[.064,.115,-.075],[.084,.044,.032],[.114,.012,.104],
    [.187,.012,.156],[.227,.012,.102],[.159,.012,.064]],.0033,wire,24);
  for(let i=0;i<3;i++){
    const x=-.187+i*.073;
    cylinder(tray,.012,.097,brass,x,.048,.125,12);
    for(let j=0;j<4;j++)cylinder(tray,.029,.012,m.vellum,x,.022+j*.017,.125,12);
    cylinder(tray,.016,.02,m.nickel,x,.095,.125,8);
  }
}

// Grading blocks and a micrometer rail next to the hot rolling line.
function millStock(root:Object3D,m:Finishes,lite:boolean) {
  const tray=leaf(root,m,.927,.475,.606,false,.132);
  contact(tray,m,.56,.4,0,.0004,-.014);
  casting(tray,.532,.035,.28,.009,steel,0,.018,-.069);
  for(const x of [-.176,.176]){
    box(tray,.026,.057,.279,brass,x,.058,-.068);
    for(let i=0;i<5;i++)box(tray,.027,.077,.014,steel,x,.115,-.195+i*.064);
  }
  for(let i=0;i<4;i++){
    const z=-.163+i*.064;
    const mat=[dark,m.copper,brass,m.nickel][i];
    const h=.046-i*.009;
    casting(tray,.482,h,.043,.004,mat,.012*Math.cos(i*4),.088+h/2,z);
  }
  caliper(tray,m,-.092,.001,.12,lite).rotation.y=-.095;
  // Hinged smith's tongs rest on the empty end of the saddle.
  const pivot=group(tray,.151,.023,.125);
  pivot.rotation.y=1.69;
  for(const s of [-1,1]){
    const handle=group(pivot,0,s*.006);
    handle.rotation.y=.116*s;
    box(handle,.011,.011,.198,steel,0,0,.03);
    box(handle,.016,.014,.078,m.grip,0,0,.112);
    bend(handle,[[0,0,-.06],[s*.008,0,-.082],[s*.003,0,-.107]],.007,dark,8);
  }
  cylinder(pivot,.016,.031,m.bronze,0,0,0,12);
}

// The printer is approached from the left. The reader on the rear edge
// faces the same aisle, with a matching proof held by the top spring clip.
function proofStand(root:Object3D,m:Finishes,paper:Material,lite:boolean) {
  const tray=leaf(root,m,-.94,.598,.635,true);
  const stand=group(tray,-.022,0,-.034);
  stand.rotation.y=-.837;
  casting(stand,.472,.037,.27,.008,darkWood,0,.019);
  for(const x of [-.166,.166]){
    box(stand,.038,.368,.042,brass,x,.208,-.057).rotation.x=.26;
    cylinder(stand,.029,.053,m.nickel,x,.108,.103,12).rotation.z=half;
  }
  const board=group(stand,0,.108,.104);
  board.rotation.x=-.447;
  casting(board,.578,.398,.039,.01,m.blue,0,.184);
  for(const s of [-1,1]){
    box(board,.005,.38,.003,m.bronze,s*.277,.184,.021);
    screw(board,s*.254,.353,.021,.009,s*.26);
  }
  box(board,.55,.027,.093,brass,0,-.005,.047);
  box(board,.487,.317,.011,m.vellum,0,.175,.028).rotation.z=-.024;
  place(board,new Mesh(new PlaneGeometry(.461,.301),paper),0,.169,.035);
  casting(board,.17,.04,.034,.007,m.bronze,0,.346,.042);
  cylinder(board,.014,.118,steel,0,.366,.058,14).rotation.z=half;
  if(!lite)for(const x of [-.05,.05])screw(board,x,.344,.061,.008,.1);
  // A bound pattern book and loose dividers on the free end of the bed.
  const books=group(root,-.965,1.033,.283);
  const lower=mount('Printer · lower book',null);
  const upper=mount('Printer · upper book',lower);
  const compass=mount('Printer · dividers',upper);
  contact(books,m,.338,.351,0,.0003,0,lower);
  volume(books,m,0,0,0,m.leather,lower).rotation.y=half;
  volume(books,m,0,.063,0,m.blue,upper).rotation.y=half+.082;
  const tool=dividers(books,m,.001,.142,-.101,compass);
  tool.rotation.x=-half;
  tool.scale.setScalar(.81);
}

export function productionSupplies(station:Object3D,id:number,m:Finishes,lite:boolean,paper:MeshStandardMaterial){
  const root=group(station);
  root.name=({1:'Assay · die proofs',2:'Wire stock',4:'Gauge blocks',7:'Printer · proof stand'} as Record<number,string>)[id];
  if(id===1)assay(root,m,lite);
  if(id===2)winding(root,m,lite);
  if(id===4)millStock(root,m,lite);
  if(id===7)proofStand(root,m,paper,lite);
  batchRigid(root);
}

// The dispatch cylinder is a steam-powered call to the counter. The
// brass capsule seats once when the last station comes into focus.
export function dispatch(station:Object3D,m:Finishes,lite:boolean) {
  const root=group(station);
  root.name='Dispatch · pneumatic terminal';
  const base=group(root);
  const tray=leaf(base,m,-.965,.485,.553);
  const x=-.064,z=-.016;
  const post=group(tray,x,0,z);
  turned(post,[[0,0],[.152,0],[.152,.019],[.135,.038],[.112,.045],[.104,.094],[.123,.109],
    [.123,.132],[.092,.137],[0,.137]],m.blue);
  const pane=airCylinder(.101,.424,.42);
  cylinder(post,.101,.424,pane,0,.348,0,32).renderOrder=1;
  for(const h of [.025,.117,.141,.557,.581,.664]){
    cylinder(post,h===.025?.148:.12,.017,m.bronze,0,h,0,28);
  }
  for(let j=0;j<5;j++){
    const angle=Math.PI*(.2+.4*j);
    const x=.106*Math.sin(angle),z=.106*Math.cos(angle);
    cylinder(post,.007,.411,brass,x,.35,z,8);
  }
  cylinder(post,.115,.103,m.blue,0,.612,0,26);
  turned(post,[[.104,.665],[.107,.688],[.063,.725],[.043,.73],[.043,.76],[0,.76]],steel);
  bend(post,[[0,.741,0],[0,.802,0],[.021,.851,-.033],[.09,.868,-.12],[.168,.836,-.189],
    [.182,.699,-.202],[.182,.241,-.202],[.182,-.034,-.202]],.03,m.copper,30);
  for(const y of [.078,.625,.703])cylinder(post,.041,.039,brass,.182,y,-.202,10);
  const beacon=finish(0x772211,.19,.28);
  beacon.emissive.setHex(0xf18138);
  cylinder(post,.116,.039,beacon,0,.62,0,30);
  const indicator=group(root,tray.position.x+x,tray.position.y,tray.position.z+z);
  indicator.name='Dispatch · capsule';
  cylinder(indicator,.072,.203,m.leather,0,0,0,24);
  for(const s of [-1,1]){
    cylinder(indicator,.082,.035,m.bronze,0,.105*s,0,22);
    cylinder(indicator,.084,.012,dark,0,.084*s,0,22);
  }
  box(indicator,.073,.082,.008,m.vellum,0,0,.071);
  cylinder(indicator,.021,.012,m.oxblood,0,0,.078,16).rotation.x=half;
  const notes=group(tray,.137,.004,.094);
  notes.rotation.y=-.145;
  for(let j=0;j<3;j++)box(notes,.163,.004,.114,m.vellum,0,j*.005,0).rotation.y=j*.087;
  for(const sign of [-1,1])box(notes,.101,.001,.002,darkWood,sign*.038,.012,0).rotation.y=sign*.524;
  cylinder(notes,.017,.01,m.oxblood,0,.016,.018,16);
  if(!lite) {
    const oil=group(tray,.18,.001,-.07);
    turned(oil,[[0,0],[.042,0],[.042,.058],[.026,.067],[.023,.098],[0,.098]],dark);
    cylinder(oil,.024,.021,m.bronze,0,.093,0,10);
  }
  batchRigid(base);
  batchRigid(indicator);
  return (_time:number,focus:number)=>{
    indicator.position.y=tray.position.y+.428-.159*focus;
    beacon.emissiveIntensity=.08+.82*focus;
  };
}
