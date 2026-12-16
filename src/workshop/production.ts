import { turningSurface } from './turning-surface';
import { backdrive, type ManualDrive } from './manual-drive';
import { highDetail } from './parts';
import { makeLatheTools } from './lathe-controls';
import { updateNormals } from './dynamic-normals';
import { variation } from './idle';
import { rollOnRail } from './rolling';
import { bead, bend, casting, castRib, foldedSheet, journal, machinedEnd, screw, section, thread, turned } from './foundry';
import {
  CanvasTexture, CatmullRomCurve3, DoubleSide, ExtrudeGeometry, LatheGeometry, MathUtils, Mesh, Path, PlaneGeometry,
  RepeatWrapping, Shape, Sphere, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferAttribute, type Material, type Object3D,
} from 'three';
import { batchRigid, batchDetails, box, brass, cylinder, dark, edge, finish, group, place, steel } from './parts';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawingPaper } from './drafting';
import { mount, type Mount } from './parts-index';
import { benchSound } from './sound-events';

const {smoothstep:ease}=MathUtils;
const half=Math.PI/2, turn=2*Math.PI;
const copper=finish(0xc5723b,.64,.32);
const gold=finish(0xeab762,.54,.36);
const black=finish(0x191f1c,.34,.51);
const stock=finish(0xe3c89c,.02,.85);

function shaft(parent:Object3D,r:number,len:number,mat:Material,x:number,y:number,z:number,segments=32) {
  const item=cylinder(parent,r,len,mat,x,y,z,highDetail()?segments:32);
  item.rotation.z=half;
  return item;
}

function rim(parent:Object3D,r:number,wire:number,mat:Material,x:number,y:number,z:number) {
  return place(parent,new Mesh(new TorusGeometry(r,wire,6,36),mat),x,y,z);
}

function bed(parent:Object3D,y:number) {
  box(parent,1.53,.055,.436,steel,0,y-.03,.066);
  for(const z of [-.14,.27])box(parent,1.54,.019,.022,brass,0,y+.007,z);
}

const traverse=.582;
export function guideTravel(u:number,cycle:number){
  return (cycle%2?-1:1)*traverse*(ease(u,.015,.84)-.5);
}
export function cutTravel(u:number){
  return .646*(ease(u,.04,.75)-.5);
}

// The cam, sight line and operator sample the same stroke, including dwell.
export function stroke(id:number,u:number) {
  const pulse=(a:number,b:number,c:number,d:number)=>ease(u,a,b)-ease(u,c,d);
  switch(id){
    case 9:return pulse(.04,.75,.851,.994);
    case 2:return pulse(.015,.84,.85,1);
    case 7:return pulse(.08,.251,.719,.901);
    case 1:return pulse(.076,.478,.525,.772);
    default:return .5-.5*Math.cos(u*turn);
  }
}

// Travel and resistance differ. A guide can still be a long way from its
// rest stop after the wire is cut or the lathe tool leaves the blank.
export function resistance(id:number,u:number){
  const travel=stroke(id,u);
  switch(id){
    case 1:return .41*travel+.59*(ease(u,.337,.501)-ease(u,.514,.637));
    case 2:return .22*travel+.78*(ease(u,.015,.25)-ease(u,.677,.862));
    case 7:return travel*(.64+.36*(ease(u,.16,.28)-ease(u,.685,.784)));
    case 9:return .17*travel+.83*(ease(u,.064,.218)-ease(u,.64,.768));
    default:return travel;
  }
}

// An indexed feed advances one pitch only after the die has cleared the blank.
export function mint(rig:Object3D,enamel:Material,drive?:ManualDrive) {
  bed(rig,.205);
  for(const s of [-1,1]){
    const x=s*.335;
    cylinder(rig,.056,.83,steel,x,.58,-.146,20);
    for(const y of [.21,.31,.81,.94])cylinder(rig,.083,.065,brass,x,y,-.146,16);
    turned(rig,[[.056,.126],[.125,.126],[.128,.136],[.128,.152],[.12,.159],
      [.112,.16],[.101,.168],[.092,.194],[.084,.244],[.083,.28],[.077,.287],
      [.056,.287],[.056,.126]],enamel,x,0,-.146,60);
    machinedEnd(rig,.123,.084,.014,steel,x,.165,-.146);
    for(const side of [-1,1])cylinder(rig,.012,.013,brass,x+side*.115,.166,-.146,6);

    for(const depth of [-.082,.215]) cylinder(rig,.019,.23,brass,s*.68,.20,depth,10);
  }
  const crown=group(rig);
  // Two through bores carry the slide past the transverse crankshaft.
  function bridge(width:number,depth:number,y:number,h:number,mat:Material){
    const shape=new Shape();
    const w=width/2,d=depth/2,r=.022;
    shape.moveTo(-w+r,-d);shape.lineTo(w-r,-d);shape.quadraticCurveTo(w,-d,w,-d+r);
    shape.lineTo(w,d-r);shape.quadraticCurveTo(w,d,w-r,d);
    shape.lineTo(-w+r,d);shape.quadraticCurveTo(-w,d,-w,d-r);
    shape.lineTo(-w,-d+r);shape.quadraticCurveTo(-w,-d,-w+r,-d);
    for(const sign of [-1,1]){
      const bore=new Path();
      bore.absarc(sign*.102,-.052,.044,0,turn,true);
      shape.holes.push(bore);
    }
    const casting=new ExtrudeGeometry(shape,{depth:h,curveSegments:12,bevelThickness:.003,bevelSize:.003,bevelSegments:2});
    place(crown,new Mesh(casting,mat),0,y,.014).rotation.x=-half;
  }
  bridge(.89,.54,.886,.095,enamel);
  bridge(.91,.55,.984,.019,brass);
  for(const side of [-1,1]){
    journal(crown,side*.339,.917,.285,.059,brass);
    turned(crown,[[.056,.329],[.075,.344],[.071,.368],[.058,.386],[.058,.731],[.082,.775],[.081,.811]],enamel,side*.335,0,-.146);
    turned(crown,[[.035,.689],[.054,.689],[.058,.704],[.049,.718],[.049,.875],
      [.063,.883],[.063,1.016],[.053,1.032],[.035,1.032],[.035,.689]],brass,side*.102,0,.066);
    for(let i=0;i<10;i++){
      const a=i*turn/10;
      cylinder(crown,.008,.352,brass,side*.335+.058*Math.cos(a),.555,-.146+.058*Math.sin(a),6);
    }
    bend(crown,[[side*.335,.71,-.064],[side*.335,.799,.05],[side*.235,.867,.179]],.022,brass);
  }
  machinedEnd(crown,.06,.0257,.529,enamel,0,.84,.022).rotation.x=half;
  machinedEnd(crown,.07,.0257,.029,gold,0,.84,.286).rotation.x=half;
  machinedEnd(crown,.078,.0257,.036,brass,0,.84,-.255).rotation.x=half;
  batchRigid(crown);
  const crank=group(rig,0,.84,.334);
  crank.name='Mint · eccentric';
  drive?.bind(crank);
  casting(crank,.174,.055,.041,.009,enamel,.063);
  cylinder(crank,.049,.043,gold,0,0,0,32).rotation.x=half;
  cylinder(crank,.024,.099,brass,.126,0,.033,24).rotation.x=half;
  cylinder(crank,.032,.01,edge,.126,0,.085,8).rotation.x=half;
  bead(crank,.037,.003,brass,0,0,.022);
  cylinder(crank,.022,.006,steel,0,0,.024,6).rotation.x=half;
  screw(crank,0,0,.027,.009,.64);
  batchDetails(crank,0);
  const rod=group(rig);
  rod.name='Mint · connecting rod';
  casting(rod,.052,.287,.03,.006,steel);
  casting(rod,.017,.259,.032,.004,gold);
  for(const end of [-1,1]){
    turned(rod,[[.025,-.018],[.038,-.018],[.042,-.014],[.042,.014],
      [.038,.018],[.025,.018],[.025,-.018]],steel,0,end*.175,0).rotation.x=half;
  }
  batchDetails(rod,0);
  const ram=group(rig,0,0,.066);
  ram.name='Mint · ram';
  for(const sign of [-1,1]){
    cylinder(ram,.033,.475,edge,sign*.102,.358,0,28);
    cylinder(ram,.043,.027,gold,sign*.102,.179,0,24);
  }
  cylinder(ram,.146,.093,enamel,0,.074,0,32);
  cylinder(ram,.124,.03,gold,0,.013,0,32);
  for(const h of [.046,.108,.151])cylinder(ram,h>.12?.082:.151,.012,brass,0,h,0,32);
  casting(ram,.288,.078,.099,.009,enamel,0,.126,0);
  casting(ram,.094,.076,.244,.009,enamel,0,.126,.118);
  cylinder(ram,.024,.123,brass,0,.126,.284,24).rotation.x=half;
  cylinder(ram,.032,.012,edge,0,.126,.353,8).rotation.x=half;
  batchDetails(ram,0);
  // A gravity magazine sits one pitch upstream of the visible blanks.
  // The travelling disc clears the throat before the column indexes down.
  const magazine=group(rig,-.594,0,.066);
  magazine.name='Mint · blank magazine';
  const blanks=Array.from({length:8},(_,i)=>{
    const blank=cylinder(magazine,.119,.0278,gold,0,.25+i*.028,0,40);
    blank.name='Mint · stacked blank';
    return blank;
  });
  for(const x of [-.089,.089])for(const z of [-.105,.105]){
    cylinder(magazine,.01,.211,brass,x,.352,z,10);
  }
  // The top blank is always behind the two-piece lid.
  turned(magazine,[[.122,.41],[.152,.41],[.152,.482],[0,.482],[0,.466],[.122,.466],[.122,.41]],enamel,0,0,0,40);
  bead(magazine,.151,.007,brass,0,.411,0).rotation.x=half;
  const lid=group(magazine);
  turned(lid,[[0,.478],[.148,.478],[.158,.482],[.158,.489],[.15,.495],[.115,.496],
    [.108,.49],[.071,.49],[.056,.499],[0,.499]],brass);
  turned(lid,[[0,.497],[.048,.497],[.052,.502],[.048,.509],[.026,.512],[.023,.526],
    [.039,.531],[.041,.538],[.036,.545],[0,.546]],dark);
  bead(lid,.039,.0025,gold,0,.536).rotation.x=half;
  for(let i=0;i<8;i++){
    const a=turn*i/8;
    cylinder(lid,.009,.008,steel,.131*Math.cos(a),.498,.131*Math.sin(a),6);
  }
  batchRigid(lid);
  for(const z of [-.14,.14])box(magazine,.272,.057,.022,enamel,0,.248,z);
  // Finished medals pass into a covered drawer through an open slot.
  const receiver=group(rig,.716,0,.066);
  receiver.name='Mint · medal receiver';
  casting(receiver,.402,.047,.326,.009,enamel,0,.28,0);
  casting(receiver,.41,.01,.337,.004,brass,0,.306,0);
  casting(receiver,.359,.008,.287,.003,enamel,0,.314,0);
  for(const s of [-1,1]){
    cylinder(receiver,.012,.011,steel,.189*s,.313,.15,6);
    cylinder(receiver,.012,.011,steel,.189*s,.313,-.15,6);
    box(receiver,.298,.003,.005,brass,0,.319,s*.124);
    box(receiver,.005,.003,.25,brass,s*.149,.319);
  }
  bead(receiver,.066,.003,brass,0,.319).rotation.x=half;
  bead(receiver,.036,.003,brass,0,.319).rotation.x=half;
  box(receiver,.308,.091,.326,dark,.047,.152,0);
  for(const z of [-.153,.153])box(receiver,.395,.132,.023,enamel,0,.19,z);
  box(receiver,.024,.158,.321,brass,.19,.185,0);
  box(receiver,.225,.06,.014,brass,.042,.17,.168);
  cylinder(receiver,.021,.038,dark,.042,.17,.181,12).rotation.x=half;
  batchRigid(receiver);
  // A blued feed bed below a freshly turned lip. Keep the relief inside
  // the die's existing clearance throughout the return stroke.
  const bedSteel=finish(0x25333b,.67,.68);
  bedSteel.userData.alloy='iron';
  const stockFace=finish(0xf0bd71,.71,.29);
  stockFace.userData.alloy='brass';
  const milled=finish(0xffdaa2,.82,.21);
  const relief=finish(0xbc5724,.57,.39);
  relief.userData.alloy='copper';
  box(rig,1.53,.006,.248,bedSteel,0,.2049,.066);
  const coins=Array.from({length:5},()=>{
    const slug=group(rig,0,.222,.066);
    slug.name='Mint · travelling blank';
    turned(slug,[[0,-.014],[.112,-.014],[.116,-.013],[.119,-.01],[.119,.01],
      [.116,.013],[.114,.014],[0,.014]],stockFace,0,0,0,96);
    const die=group(slug,0,.014);
    const edgeMill=group(slug);
    if(highDetail()){
      for(let j=0;j<96;j++){
        const a=turn*j/96;
        box(edgeMill,.0027,.017,.0012,milled,.119*Math.sin(a),0,.119*Math.cos(a)).rotation.y=a;
      }
      batchDetails(edgeMill,0);
    }
    rim(die,.101,.005,relief,0,.003,0).rotation.x=half;
    rim(die,.043,.006,relief,0,.003,0).rotation.x=half;
    for(let j=0;j<12;j++){
      const a=turn*j/12;
      box(die,.011,.009,j%2?.018:.038,relief,.071*Math.sin(a),.004,.071*Math.cos(a)).rotation.y=a;
    }
    if(highDetail()){
      for(let j=0;j<36;j++){
        const a=turn*j/36;
        cylinder(die,.002,.006,relief,.112*Math.sin(a),.003,.112*Math.cos(a),6);
      }
      for(let j=0;j<8;j++)box(die,.004,.006,.064,relief,0,.003).rotation.y=j*turn/16;
      cylinder(die,.013,.009,relief,0,.0045,0,12);
    }
    batchDetails(die,0);
    return {slug,die,edgeMill};
  });
  benchSound(rig.parent??rig).mint={ram,blank:coins[2].slug};
  return (u:number)=>{
    // Bottom dead centre at half a turn. The 350 mm rod never stretches.
    const angle=u*turn+half;
    crank.rotation.z=angle;
    const dx=.126*Math.cos(angle), dy=Math.sqrt(.35**2-dx**2);
    const pinY=.84+.126*Math.sin(angle);
    rod.position.set(dx/2,pinY-dy/2,.389);
    rod.rotation.z=-Math.atan2(dx,dy);
    ram.position.y=pinY-dy-.126;
    const feed=ease(u,.71,.985);
    const drop=ease(feed,.804,1);
    for(const [i,blank] of blanks.entries())blank.position.y=.25+.028*(i-drop);
    for(const [i,{slug,die,edgeMill}] of coins.entries()){
      slug.position.x=(i-2+feed)*.297;
      slug.position.y=.222;
      slug.visible=slug.position.x<.756;
      // Reveal the relief underneath the retreating face of the die.
      // At bottom dead centre the blank still fills the entire gap.
      const lift=ram.position.y-.238;
      die.visible=edgeMill.visible=i>2 || (i===2 && u>.5&&lift>.0001);
      die.scale.y=i===2?Math.min(.62,Math.max(0,lift/.0095)):.62;
    }
  };
}

// The same length of copper leaves the lower drum and lands on the upper.
// Opposite lays keep the two guides aligned even after the turret indexes.
export function winder(rig:Object3D,enamel:Material,drive?:ManualDrive) {
  const centre=.531,offset=.225,radius=.1171,turns=32,steps=turns*(highDetail()?72:32),span=traverse;
  const eyeY=1.001,eyeZ=-.138,dy=eyeY-centre-offset;
  const tangent=Math.atan2(eyeZ,dy)-Math.acos(radius/Math.hypot(dy,eyeZ));
  const returnY=.56,returnZ=-.455,rise=returnY-centre+offset;
  const lowerTangent=Math.atan2(returnZ,rise)-Math.acos(radius/Math.hypot(rise,returnZ));
  const top=new Vector3(0,eyeY,eyeZ),bottom=new Vector3(0,returnY,returnZ);
  const contact=(angle:number,step:number)=>new Vector3(0,centre+step+radius*Math.cos(angle),radius*Math.sin(angle));
  const high=contact(tangent,offset),low=contact(lowerTangent,-offset);
  // Round the changes of direction over two grooved idlers. A sharp
  // turn at the eye would fold the incoming wire through its own tail.
  function idler(before:Vector3,corner:Vector3,after:Vector3){
    const a=corner.clone().sub(before).normalize(),b=after.clone().sub(corner).normalize();
    const angle=Math.atan2(a.y*b.z-a.z*b.y,a.dot(b)),r=.022;
    const hub=corner.clone().addScaledVector(b.clone().sub(a).normalize(),r/Math.cos(angle/2));
    const start=corner.clone().addScaledVector(a,-r*Math.tan(Math.abs(angle)/2)).sub(hub);
    const axis=new Vector3(1,0,0);
    const arc=Array.from({length:13},(_,j)=>start.clone().applyAxisAngle(axis,angle*j/12).add(hub));
    return {hub,arc};
  }
  const entry=idler(low,bottom,top),exit=idler(bottom,top,high);
  const supports=group(rig);
  for(const x of [-.483,.483]){
    casting(supports,.136,.64,.32,.021,enamel,x,.41,-.015);
    journal(supports,x,centre,.143,.061,brass);
    for(const h of [.23,.61,.68])casting(supports,.159,.024,.334,.007,brass,x,h,-.015);
    shaft(supports,.15,.161,brass,x,centre,0);
    shaft(supports,.097,.167,dark,x,centre,0);
    cylinder(supports,.023,.55,edge,x,.794,-.11,12);
    const side=Math.sign(x);
    casting(supports,.039,.045,.243,.007,enamel,side*.42,.142,-.363);
    cylinder(supports,.018,.411,brass,side*.42,.331,-.455,16);
    shaft(supports,.034,.045,brass,side*.42,.502,-.455);
    casting(supports,.06,.077,.172,.011,enamel,side*.353,.141,.35);
    cylinder(supports,.014,.032,brass,side*.353,.18,.301,6);
  }
  // The housing sits outside the complete 405 mm turnover radius, also
  // at mid-swap when a flange passes in front of the lower mandrel.
  casting(supports,.774,.305,.035,.012,enamel,0,.264,.431);
  for(const height of [.13,.403])casting(supports,.793,.02,.048,.005,brass,0,height,.431);
  shaft(supports,.023,1.065,brass,0,1.061,-.11);
  shaft(supports,.016,.843,edge,0,.502,-.455);
  batchRigid(supports);
  const guide=group(rig,0,1.061,-.11);
  guide.name='Winder · traverse';
  turned(guide,[[.024,-.058],[.039,-.058],[.044,-.05],[.044,.05],[.039,.058],
    [.024,.058],[.024,-.058]],dark).rotation.z=half;
  for(const side of [-1,1])box(guide,.009,.098,.012,brass,side*.027,-.062,exit.hub.z+.11);
  const tension=group(guide,0,.012,.062);
  rim(tension,.044,.008,brass,0,0,0);
  for(let j=0;j<3;j++)box(tension,.083,.007,.009,steel).rotation.z=j*Math.PI/3;
  cylinder(tension,.014,.033,gold,0,0,0,10).rotation.x=half;
  batchDetails(tension,0);
  const shuttle=group(rig);
  shuttle.name='Winder · traverse return';
  turned(shuttle,[[.017,-.046],[.03,-.046],[.03,.046],[.017,.046],[.017,-.046]],
    dark,0,.502,returnZ).rotation.z=half;
  for(const s of [-1,1])box(shuttle,.009,.055,.022,brass,s*.023,.551,returnZ+.012);
  for(const {hub} of [entry,exit]){
    // The cheeks guide the wire without pinching its 16.4 mm section.
    turned(shuttle,[[.0073,-.016],[.026,-.016],[.027,-.014],[.027,-.011],
      [.022,-.010],[.017,-.008],[.0143,-.005],[.0134,-.002],[.0134,.002],
      [.0143,.005],[.017,.008],[.022,.010],[.027,.011],[.027,.014],[.026,.016],
      [.0073,.016],[.0073,-.016]],gold,0,hub.y,hub.z,36).rotation.z=half;
    shaft(shuttle,.007,.065,steel,0,hub.y,hub.z);
  }
  batchDetails(shuttle,0);
  const A=entry.arc[12],B=exit.arc[0];
  const leads=[...entry.arc,A.clone().lerp(B,.02),A.clone().lerp(B,.98),...exit.arc];
  // Adjacent turns read as a broader, darker highlight. The isolated
  // feed has a narrow warm reflection against both copper and black core.
  const woundCopper=finish(0x934321,.74,.55);
  woundCopper.userData.alloy='copper';
  const brightWire=finish(0xffb56b,.62,.194);
  brightWire.userData.alloy='copper';
  const supply=place(shuttle,new Mesh(new TubeGeometry(new CatmullRomCurve3(leads),108,.0082,highDetail()?12:8),brightWire));
  supply.name='Winder · continuous lead';
  const turret=group(rig,0,centre);
  turret.name='Winder · turret';
  const windFraction=(u:number)=>ease(u,.015,.84);
  const indexing=(u:number)=>ease(u,.867,.967);
  drive?.bind(turret,.5,'x',0,backdrive(indexing,false,.091))
    .bind(tension,-8,'z',0,backdrive(windFraction));
  for(const x of [-.377,.377])box(turret,.044,.57,.074,brass,x,0,0);
  const reels=[-1,1].map(s=>{
    const path=new CatmullRomCurve3(Array.from({length:steps+1},(_,i)=>{
      const u=i/steps,a=u*turns*turn;
      return new Vector3(s*span*(u-.5),radius*Math.cos(a),radius*Math.sin(a));
    }));
    path.arcLengthDivisions=steps;
    const coil=new TubeGeometry(path,steps,.0083,highDetail()?10:6,false);
    const reel=group(turret,0,offset*s);
    reel.name='Winder · mandrel '+s;
    drive?.bind(reel,-s*turns,'x',0,backdrive(windFraction,true,.009));
    shaft(reel,.1085,.616,black,0,0,0);
    for(const side of [-1,1]){
      const flange=group(reel,side*.308);
      flange.rotation.z=-side*half;
      turned(flange,[[.021,0],[.165,0],[.176,.003],[.18,.009],[.18,.026],
        [.176,.03],[.163,.03],[.157,.024],[.155,.015],[.071,.015],[.064,.021],
        [.062,.03],[.052,.033],[.021,.033],[.021,0]],enamel,0,0,0,96);
      machinedEnd(flange,.1805,.175,.006,brass,0,.018);
      machinedEnd(flange,.05,.021,.009,edge,0,.037);
      cylinder(flange,.0206,.045,steel,0,.0225,0,24);
      for(let i=0;i<6;i++){
        const a=i*turn/6;
        cylinder(flange,.007,.006,brass,.137*Math.cos(a),.018,.137*Math.sin(a),6);
      }
    }
    batchRigid(reel);
    const wire=place(reel,new Mesh(coil,woundCopper));
    wire.name='Winder · winding';
    // Keep the tip tangent between sampled rings as well. Upload only
    // the two rows that changed, including when seeking backwards.
    const attr=coil.getAttribute('position') as BufferAttribute,points=attr.array.slice();
    const normal=coil.getAttribute('normal') as BufferAttribute,normals=normal.array.slice();
    const sides=coil.parameters.radialSegments,row=3*(sides+1);
    let tail=0,prior=NaN;
    const wind=(wound:number)=>{
      if(prior===wound)return;
      prior=wound;
      const end=wound*steps,n=Math.ceil(end);
      if(attr.updateRanges.length>16){
        // Off-screen a renderer may not have consumed preceding ranges.
        attr.clearUpdateRanges();normal.clearUpdateRanges();
        attr.addUpdateRange(0,points.length);normal.addUpdateRange(0,normals.length);
      }
      if(tail){
        attr.array.set(points.subarray(tail,tail+row),tail);
        normal.array.set(normals.subarray(tail,tail+row),tail);
        attr.addUpdateRange(tail,row);normal.addUpdateRange(tail,row);
      }
      tail=n*row;
      if(tail){
        // Slide down the helix, not across its chord. Rotate the cut
        // ring and its shading frame together to land at the exact tangent.
        const da=(end-n)*turns*turn/steps,c=Math.cos(da),sn=Math.sin(da);
        for(let j=tail;j<tail+row;j+=3){
          attr.array[j]=points[j]+s*span*(end-n)/steps;
          attr.array[j+1]=c*points[j+1]-sn*points[j+2];
          attr.array[j+2]=sn*points[j+1]+c*points[j+2];
          normal.array[j+1]=c*normals[j+1]-sn*normals[j+2];
          normal.array[j+2]=sn*normals[j+1]+c*normals[j+2];
        }
        attr.addUpdateRange(tail,row);normal.addUpdateRange(tail,row);
      }
      attr.needsUpdate=normal.needsUpdate=true;
      coil.setDrawRange(0,n*6*sides);
    };
    const thread=cylinder(rig,.0082,1,brightWire,0,0,0,highDetail()?16:8);
    thread.name='Winder · feed';
    return {wind,reel,thread};
  });
  const from=new Vector3(),to=new Vector3(),up=new Vector3(0,1,0);
  const winding=benchSound(rig.parent??rig).winding={mandrel:reels[1].reel,guide,turret,engaged:0,indexing:0};
  return (u:number,cycle:number)=>{
    const f=windFraction(u),swap=indexing(u);
    const parity=MathUtils.euclideanModulo(cycle,2);
    turret.rotation.x=(parity+swap)*Math.PI;
    tension.rotation.z=-turn*f*8;
    const x=guide.position.x=shuttle.position.x=guideTravel(u,cycle);
    const taut=1-ease(u,.84,.862)+ease(u,.97,1);
    winding.mandrel=reels[1-parity].reel;
    winding.engaged=taut;
    winding.indexing=swap;
    for(const [i,{wind,reel,thread}] of reels.entries()){
      const active=i===1-parity;
      const amount=active?f:1-f;
      wind(amount);
      const angle=active?tangent:lowerTangent;
      const change=(active?lowerTangent:tangent)-angle-Math.PI;
      reel.rotation.x=angle-turns*turn*amount-parity*Math.PI+swap*Math.atan2(Math.sin(change),Math.cos(change));
      // Cut both leads before indexing. Reseat them only after the swap.
      thread.visible=taut>.001;
      if(!thread.visible)continue;
      from.copy(active?exit.arc[12]:entry.arc[0]);from.x=x;
      to.copy(active?high:low);to.x=x;
      to.lerp(from,1-taut);
      thread.position.lerpVectors(from,to,.5);
      thread.scale.y=from.distanceTo(to);
      thread.quaternion.setFromUnitVectors(up,to.sub(from).normalize());
    }
  };
}

export function mill(rig:Object3D,enamel:Material,drive?:ManualDrive) {
  const lift=.119,lower=.16+lift,upper=.522+lift;
  // Scale travels with the billet. Only the temperature depends on where
  // the stock is in the mill, so the dark flakes don't swim as it stretches.
  const iron=finish(0x733725,.47,.63);
  const table=document.createElement('canvas');
  table.width=768;table.height=256;
  const heat=table.getContext('2d')!;
  heat.fillStyle='#ffd4a1';heat.fillRect(0,0,768,256);
  let fleckSeed=6179;
  const fleck=()=>((fleckSeed=(Math.imul(fleckSeed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<9600;i++){
    const x=fleck()*768,y=fleck()*256;
    const r=.44+fleck()**6*9.7;
    heat.fillStyle=i%9?i%3?'#32180b42':'#29120768':'#fff2c6a8';
    heat.beginPath();heat.ellipse(x,y,r,r*(.18+.46*fleck()),fleck()*.88-.44,0,turn);heat.fill();
  }
  const scale=new CanvasTexture(table);
  scale.colorSpace=SRGBColorSpace;scale.anisotropy=8;
  iron.map=iron.emissiveMap=scale;
  iron.userData.liveFinish=true;
  iron.emissive.setHex(0xff852f);iron.emissiveIntensity=.96;
  iron.customProgramCacheKey=()=> 'rolling-scale-endgrain';
  iron.onBeforeCompile=shader=>{
    shader.vertexShader='varying float vHeat;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        float edgeLoss=smoothstep(.052,.091,abs(position.z));
        float crust=max(step(.999,abs(normal.x)),1.-smoothstep(.0,.043,min(uv.x,1.-uv.x)));
        vHeat=(1.-.64*edgeLoss)*(1.-.67*crust)*(1.-.831*smoothstep(-.47,.68,position.x));`);
    shader.fragmentShader='varying float vHeat;\n'+shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        // The dark oxide islands scatter the key more than bare hot steel.
        roughnessFactor=mix(.49,.89,1.-smoothstep(.22,.93,sampledDiffuseColor.r));`
      ).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance*=mix(vec3(.102,.025,.005),vec3(1.23,.93,.55),vHeat);
        diffuseColor.rgb*=.51+.49*vHeat;
      `);
  };
  const firstCold=finish(0x827669,.73,.298);
  firstCold.userData.liveFinish=true;firstCold.emissive.setHex(0xf35f1e);
  firstCold.customProgramCacheKey=()=> 'cold-roll-return';
  firstCold.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec3 rollNormal=inverseTransformDirection(normal,viewMatrix);
      totalEmissiveRadiance*=pow(max(0.,rollNormal.y),7.);`);
  };
  const heatLamp=rig.getObjectByName('Mill · radiant heat');
  let temp=1,air=NaN;
  for(const s of [-1,1]){
    // Drop the bed under the live roller table, leaving an open channel
    // between the two stringers and beneath each conveyor roller.
    box(rig,.617,.076,.43,steel,s*.478,.201+lift,.034);
    for(const x of [.247,.666])casting(rig,.136,.183,.309,.014,enamel,s*x,.19,.034);
    for(const z of [-.164,.232]){
      casting(rig,.63,.079,.048,.007,brass,s*.48,.27+lift,z);
      if(z>0){
        casting(rig,.585,.047,.009,.004,enamel,s*.48,.27+lift,z+.024);
        for(let j=0;j<6;j++)cylinder(rig,.011,.008,brass,s*(.219+.104*j),.27+lift,z+.031,6).rotation.x=half;
      }
    }
    // Bore the standards in one setup. Both trunnions pass through to
    // the outside, where a cap can be lifted without pulling the housing.
    const frame=new Shape();
    frame.moveTo(-.128,.086);frame.lineTo(.128,.086);
    frame.lineTo(.128,.139);frame.quadraticCurveTo(.103,.153,.103,.191);
    frame.lineTo(.103,.846);frame.quadraticCurveTo(.103,.912,.086,.918);
    frame.lineTo(-.086,.918);frame.quadraticCurveTo(-.103,.912,-.103,.846);
    frame.lineTo(-.103,.191);frame.quadraticCurveTo(-.103,.153,-.128,.139);frame.closePath();
    for(const y of [lower,upper]){
      const port=new Path();port.absarc(0,y,.048,0,turn,true);frame.holes.push(port);
    }
    section(rig,frame,.088,enamel,0,0,.034+s*.253,.0035);
    const fixed=group(rig);
    for(const x of [-.087,.087])casting(fixed,.012,.668,.012,.003,brass,x,.495,.034+s*.302);
    cylinder(fixed,.044,.22,brass,0,.861+lift,.034+s*.253,16);
    for(const y of [lower,upper]){
      const z=.034+s*.319;
      machinedEnd(fixed,.044,.033,.108,steel,0,y,.034+s*.263).rotation.x=half;
      machinedEnd(fixed,.076,.035,.042,brass,0,y,z).rotation.x=half;
      const cap=group(rig,0,y,.034+s*.345);
      turned(cap,[[0,-.002],[.078,-.002],[.081,.001],[.081,.009],[.075,.014],
        [.053,.014],[.049,.017],[.047,.028],[.038,.033],[0,.033]],enamel,0,0,0,68).rotation.x=s*half;
      cylinder(cap,.023,.019,brass,0,0,s*.037,6).rotation.x=half;
      for(let i=0;i<6;i++){
        const a=i*turn/6;
        cylinder(cap,.007,.012,edge,.064*Math.sin(a),.064*Math.cos(a),s*.018,6).rotation.x=half;
      }
      batchRigid(cap);
      mount({name:'Mill · bearing cap',acoustic:'bearing'},null,cap);
    }
    batchRigid(fixed);
  }
  const oilers=group(rig,0,lift);
  for(const z of [-.219,.287]){
    turned(oilers,[[.058,.878],[.058,.900],[.041,.908],[.041,.956],[.073,.962],[.073,.982],
      [.053,.986],[.045,1.015],[0,1.015]],brass,0,0,z,20);
    bead(oilers,.108,.011,dark,0,1.02,z).rotation.x=half;
    for(let i=0;i<3;i++)box(oilers,.213,.014,.012,brass,0,1.02,z).rotation.y=i*turn/6;
  }
  batchRigid(oilers);
  casting(rig,.326,.102,.693,.016,enamel,0,.803+lift,.034);
  box(rig,.34,.019,.707,gold,0,.862+lift,.034);
  const rolls=[lower,upper].map(y=>{
    const wheel=group(rig,0,y,.034);
    wheel.name='Mill · '+(y<.3?'lower':'upper')+' roll';
    turned(wheel,[[0,-.338],[.031,-.338],[.031,-.208],[.061,-.205],
      [.147,-.205],[.158,-.201],[.16255,-.19],[.16255,.19],[.158,.201],
      [.147,.205],[.061,.205],[.031,.208],[.031,.338],[0,.338]],edge,0,0,0,108).rotation.x=half;
    for(const s of [-1,1]){
      machinedEnd(wheel,.157,.142,.0014,steel,0,0,s*.202).rotation.x=half;
      for(let j=0;j<12;j++){
        const a=j*turn/12;
        box(wheel,.011,.003,.0024,brass,.133*Math.sin(a),.133*Math.cos(a),s*.205).rotation.z=-a;
      }
    }
    batchDetails(wheel,0);
    return wheel;
  });
  // Refractory inlet and cooling hood. Neither stock endpoint is
  // exposed to the camera. Both apertures are clear all the way through.
  const conveyors:Array<{drum:Object3D;inlet:boolean}>=[];
  for(const side of [-1,1]){
    const inlet=side<0;
    const hood=group(rig,side*.671,lift,.034);
    hood.name=inlet?'Mill · furnace throat':'Mill · cooling hood';
    const roof=inlet?.423:.38;
    const width=inlet?.197:.246;
    const floor=inlet?.296:.323;
    for(const z of [-1,1]){
      box(hood,.264,roof-floor,.031,enamel,0,(roof+floor)/2,z*width/2);
      box(hood,.029,roof-floor,.035,brass,-side*.12,(roof+floor)/2,z*width/2);
    }
    casting(hood,.272,.054,width+.034,.008,enamel,0,roof+.027,0);
    casting(hood,.276,.012,width+.042,.004,brass,0,roof+.056,0);
    box(hood,.025,roof-.282,width+.03,dark,side*.122,(roof+.31)/2,0);
    for(let j=0;j<5;j++)box(hood,.013,.008,width*.72,dark,(j-2)*.04,roof+.065,0);
    if(inlet){
      cylinder(hood,.046,.121,steel,0,roof+.119,0,18);
      cylinder(hood,.055,.021,brass,0,roof+.181,0,18);
      cylinder(hood,.042,.003,black,0,roof+.193,0,18);
    }
    casting(hood,.253,.057,.287,.004,steel,0,floor-.0285,0);
    batchDetails(hood,0);
    for(let i=0;i<6;i++){
      const drum=group(rig,side*(.19+i*.064),floor+lift-.021,.034);
      drum.name='Mill · conveyor';
      cylinder(drum,.021,.245,!inlet&&i===0?firstCold:edge,0,0,0,32).rotation.x=half;
      cylinder(drum,.012,.291,dark,0,0,0,8).rotation.x=half;
      box(drum,.016,.005,.003,brass,0,0,.147);
      conveyors.push({drum,inlet});
    }
  }
  // One watertight mesh per billet. Invert the integral of the section
  // area to obtain both endpoints, accounting for the changing thickness
  // in the nip. Each roller turns at the surface speed of its own side.
  const profile=(x:number)=>{
    const gap=Math.sqrt(Math.max(0,.1629**2-x*x));
    const lo=x>=0?.3234:Math.max(.2964,.16+gap+.0005);
    const hi=x>=0?.3586:Math.min(.3914,.522-gap-.0005);
    const width=.135+.058*ease(.095-(hi-lo),0,.0598);
    return {lo,hi,width};
  };
  const area=.095*.135,stretch=area/(.0352*.193);
  // The pressure footprint extends upstream from x=0. The incremental
  // reduction along each visible billet is zero in both clear sections.
  function reduction(x:number){
    const {lo,hi}=profile(x);
    return MathUtils.clamp((.095-(hi-lo))/.0598,0,1);
  }
  const mill=benchSound(rig.parent??rig).mill={roll:rolls[0],pressure:0};
  const pitch=.162*turn/stretch;
  drive?.bind(rolls[0],-1).bind(rolls[1]);
  for(const {drum,inlet} of conveyors)drive?.bind(drum,-pitch*(inlet?1:stretch)/(.021*turn));
  const distances=[0];
  for(let i=0;i<180;i++){
    const {lo,hi,width}=profile((i-179.5)*.001);
    distances.push(distances[i]+.001*(hi-lo)*width/area);
  }
  const length=distances.at(-1)!;
  const extent=(p:number)=>{
    if(p>=0)return p*stretch;
    if(p<=-length)return p+length-.18;
    let a=0,b=180;
    while(b-a>1){
      const mid=(a+b)>>1;
      if(distances[mid]<p+length)a=mid;else b=mid;
    }
    return .001*(a+(p+length-distances[a])/(distances[b]-distances[a])-180);
  };
  const billetSection=new Shape();
  billetSection.moveTo(-.461,0);
  for(const [x,y] of [[.461,0],[.5,.067],[.5,.933],[.461,1],[-.461,1],[-.5,.933],[-.5,.067]])billetSection.lineTo(x,y);
  billetSection.closePath();
  const raw=new ExtrudeGeometry(billetSection,{depth:1,steps:84,bevelEnabled:false});
  raw.rotateY(half);
  const template=mergeVertices(raw);
  raw.dispose();
  // ExtrudeGeometry splits end and wall normals. Preserve those seams
  // when advecting the walls, and project each cut end in its own YZ plane.
  // A longitudinal UV here collapses every end triangle to a single stripe.
  const end=new Uint8Array(template.attributes.position.count);
  for(let j=0;j<end.length;j++)end[j]=Number(Math.abs(template.attributes.normal.getX(j))>.999);
  const bars=Array.from({length:4},()=>{
    const geometry=template.clone();
    const bar=place(rig,new Mesh(geometry,iron),0,lift,.034);
    bar.name='Mill · heated billet';
    geometry.boundingSphere=new Sphere(new Vector3(0,.341,0),.792);
    const {position,uv}=geometry.attributes;
    return {bar,geometry,position,uv,pattern:position.clone()};
  });
  let lastFeed=NaN;
  return (u:number,cycle=0)=>{
    rolls[0].rotation.z=-u*turn; rolls[1].rotation.z=u*turn;
    for(const {drum,inlet} of conveyors)drum.rotation.z=-(cycle+u)*pitch*(inlet?1:stretch)/.021;
    // In a dwell there is no advection. The exposed strip keeps shedding
    // heat in real time. Feeding cooler stock out restores the fresh glow.
    const now=Number(rig.parent?.parent?.userData.airTime??0);
    if(now<air||!Number.isFinite(air))temp=1;
    else if(now>air)temp=MathUtils.damp(temp,lastFeed===u?.033:1,lastFeed===u?.337:1.7,now-air);
    air=now;
    rig.userData.heat=temp;
    iron.emissiveIntensity=.96*temp;
    firstCold.emissiveIntensity=.32*temp;
    if(heatLamp&&'intensity' in heatLamp)heatLamp.intensity=.57*temp;
    if(lastFeed===u)return;
    lastFeed=u;
    mill.pressure=0;
    for(const [i,{bar,geometry,position,uv,pattern}] of bars.entries()){
      const x=(i-2+u)*pitch,a=Math.max(-.77,extent(x-.425)),b=Math.min(.77,extent(x));
      bar.visible=b>a;
      if(!bar.visible)continue;
      mill.pressure+=reduction(b)-reduction(a);
      for(let j=0;j<position.count;j++){
        const px=MathUtils.lerp(a,b,pattern.getX(j));
        const {lo,hi,width}=profile(px);
        position.setXYZ(j,px,MathUtils.lerp(lo,hi,pattern.getY(j)),pattern.getZ(j)*width);
        if(end[j]){
          uv.setXY(j,.5+.48*pattern.getZ(j),.06+.88*pattern.getY(j));
          continue;
        }
        const materialX=px>=0?px/stretch:px<=-.18?px+.18-length:distances[Math.round((px+.18)*1000)]-length;
        uv.setXY(j,1+(materialX-x)/.425,.25+.5*pattern.getY(j)+.48*pattern.getZ(j));
      }
      position.needsUpdate=uv.needsUpdate=true;
      updateNormals(geometry);
    }
  };
}

// The unprinted stock enters the nip from the rear. The engraved web and
// take-up cylinder advance by the same surface distance.
export function printer(rig:Object3D,enamel:Material,drive?:ManualDrive) {
  const lower=.269, nip=-.066, paper=.378, radius=paper-lower;
  const outlet=.449, pickup=.198, core=.067, supply=-.295, pitch=turn*.134;
  const rails=group(rig);
  const cheeks:Mount[]=[];
  const spindleSteel=finish(0x99a0a1,.83,.28);
  spindleSteel.userData.machined=true;spindleSteel.userData.alloy='steel';
  const endGrain=finish(0xd0ac75,.028,.84);
  const paperEdge=finish(0x997042,.015,.88);
  const backing=finish(0x50321d,.09,.72);
  for(const x of [-.47,.47]){
    const support=mount('Printer · upright',null,casting(rails,.112,.69,.19,.024,enamel,x,.395,-.095));
    cheeks.push(support);
    const lowerPost=rails.children.length;
    journal(rails,x,lower,.008,.058,brass);
    for(const s of [-1,1])cylinder(rails,.008,.452,brass,x+s*.047,.474,-.003,8);
    mount('Printer · guides',support,...rails.children.slice(lowerPost));
    const screwStart=rails.children.length;
    casting(rails,.151,.039,.234,.005,brass,x,.762,-.095);
    casting(rails,.144,.005,.228,.001,steel,x,.742,-.095);
    machinedEnd(rails,.064,.0346,.008,steel,x,.7855,-.095);
    machinedEnd(rails,.051,.0344,.0045,gold,x,.79175,-.095);
    turned(rails,[[0,.743],[.032,.743],[.034,.746],[.034,.892],
      [.032,.896],[.032,.904],[.038,.907],[0,.907]],spindleSteel,x,0,-.095,56);
    thread(rails,.034,.0125,7.1,spindleSteel,x,.799,-.095);
    // Rounded palm rim and an inset, flush-faced cap on a smooth neck.
    turned(rails,[[0,.901],[.039,.901],[.047,.905],[.064,.905],
      [.07,.907],[.074,.912],[.075,.919],[.074,.926],[.071,.93],
      [.066,.932],[.044,.932],[.041,.929],[0,.929]],brass,x,0,-.095,64);
    machinedEnd(rails,.039,.019,.003,dark,x,.93,-.095);
    cylinder(rails,.017,.008,spindleSteel,x,.932,-.095,6);
    for(const side of [-1,1]){
      const bx=x+side*.048;
      for(const z of [-.18,-.009]){
        cylinder(rails,.013,.003,steel,bx,.783,z,highDetail()?32:22);
        cylinder(rails,.009,.007,spindleSteel,bx,.788,z,6);
      }
    }
    mount('Printer · pressure screw',support,...rails.children.slice(screwStart));
    const bearings=rails.children.length;
    casting(rails,.112,.234,.406,.005,enamel,x,.222,.071);
    casting(rails,.118,.014,.394,.003,steel,x,.111,.066);
    casting(rails,.103,.026,.331,.005,brass,x,.124,.074);
    // The end of each support terminates in a split journal.
    const side=Math.sign(x);
    for(const [by,bz,bore,outer] of [[pickup,outlet,.0285,.042],[.471,supply,.0285,.039],
      [lower,nip,.0285,.048],[.531,nip,.0396,.054]]){
      machinedEnd(rails,outer,bore,.019,brass,.423*side,by,bz).rotation.z=half;
      machinedEnd(rails,outer*.96,bore,.013,steel,x+side*(bz===supply?.028:.058),by,bz,56).rotation.z=half;
    }
    casting(rails,.012,.168,.267,.003,steel,x+side*.054,.234,.111);
    casting(rails,.005,.119,.23,.002,enamel,x+side*.061,.235,.111);
    for(const y of [.165,.302])for(const z of [.012,.21])
      shaft(rails,.011,.008,brass,x+side*.064,y,z);

    casting(rails,.083,.093,.373,.02,enamel,x,.173,.307);
    casting(rails,.067,.067,.221,.014,steel,x,.467,-.222);
    shaft(rails,.058,.107,brass,x,pickup,outlet,56);
    shaft(rails,.028,.111,steel,x,pickup,outlet,40);
    shaft(rails,.041,.087,brass,x*.975,.471,supply,56);
    shaft(rails,.021,.087,dark,x*.975,.471,supply,40);
    for(const s of [-1,1])screw(rails,x+s*.023,.159,.496,.009,x+s);
    mount({name:'Printer · reel bearings',acoustic:'bearing'},support,...rails.children.slice(bearings));
  }
  mount('Printer · bridge',cheeks,casting(rails,1.08,.072,.163,.012,steel,0,.722,-.1));
  batchRigid(rails);
  const carriage=group(rig,0,.532,nip);
  carriage.name='Printer · upper journals';
  for(const x of [-.47,.47]){
    casting(carriage,.066,.132,.038,.012,dark,x,0,.097);
    journal(carriage,x,0,.119,.049,brass);
    cylinder(carriage,.015,.089,edge,x,.101,.088,12);
  }
  batchRigid(carriage);
  const seats=mount({name:'Printer · journal set',acoustic:'bearing'},cheeks,carriage);
  seats.requiresAll=true;
  const drawing=drawingPaper();
  drawing.map!.wrapT=RepeatWrapping;
  drawing.side=DoubleSide;
  drawing.roughness=.848;
  // Ink moves through a stationary mesh. Flag the moving print in the
  // HDR material channel so camera-only reprojection cannot erase a line
  // with the blank paper from the previous exposure.
  const feeding={value:0};
  let printed=NaN;
  drawing.customProgramCacheKey=()=> 'letterpress-web';
  drawing.onBeforeCompile=shader=>{
    shader.uniforms.webTravel=feeding;
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      // Pigment lies between the fibres and stays matt at grazing angles.
      float ink=1.-smoothstep(.13,.42,diffuseColor.r);
      float paperFade=1.-smoothstep(.00048,.0022,length(fwidth(vMapUv)));
      float fibres=sin(2341.*vMapUv.x+4.*sin(18.*vMapUv.y));
      roughnessFactor=min(.978,.739+.208*ink+.024*paperFade*fibres);
      diffuseColor.rgb*=1.+paperFade*.021*fibres;
    `);
    shader.fragmentShader='uniform float webTravel;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=1.+2.*webTravel;');
  };
  const plate=copper.clone();
  // Shallow, reversed etching. Two impressions per revolution.
  const engraving=drawing.map!.clone();
  engraving.wrapS=RepeatWrapping;
  engraving.repeat.set(2,-1);
  engraving.offset.y=1;
  engraving.needsUpdate=true;
  plate.bumpMap=engraving;plate.bumpScale=.00076;
  plate.roughnessMap=engraving;
  const roller=group(carriage);
  roller.name='Printer · engraved roller';
  shaft(roller,.133,.781,plate,0,0,0);
  for(const s of [-1,1])shaft(roller,.134,.009,brass,s*.396,0,0);
  shaft(roller,.039,.826,edge,0,0,0);
  for(let i=0;i<2;i++)box(roller,.778,.0016,.009,gold,0,(i?1:-1)*.133,0);
  batchDetails(roller,0);
  const engraved=mount({name:roller.name,acoustic:'roller'},seats,roller);
  const driven=(name:string,y:number,z:number,r:number,m:Material)=>{
    const roll=group(rig,0,y,z);
    roll.name='Printer · '+name;
    if(m===stock){
      machinedEnd(roll,r,.032,.798,m,0,0,0,80).rotation.z=half;
    }else shaft(roll,r,.798,m,0,0,0);
    shaft(roll,.028,.826,edge,0,0,0);
    for(const s of [-1,1]){
      if(m===stock){
        if(s>0)machinedEnd(roll,.033,.0282,.821,backing).rotation.z=half;
        machinedEnd(roll,r-.0003,.033,.0016,endGrain,s*.3998,0,0,80).rotation.z=half;
        machinedEnd(roll,.039,.0279,.004,brass,s*.404).rotation.z=half;
        for(let i=1;i<=7;i++){
          const fold=.039+(r-.039)*(i+.12*Math.sin(8*i))/8;
          machinedEnd(roll,fold,fold-(i%3?.00052:.00091),.00034,paperEdge,s*.40073,0,0,fold>.06?76:64).rotation.z=half;
        }
      }else{
        shaft(roll,r+.002,.007,brass,s*.402,0,0);
        shaft(roll,.008,.009,edge,s*.407,r*.68,0);
      }
    }
    batchDetails(roll,0);
    return roll;
  };
  const intake=driven('supply',.471,supply,.092,stock);
  const drum=driven('feed roller',lower,nip,.107,black);
  const takeup=driven('take-up',pickup,outlet,core-.0015,stock);
  const reels=[intake,drum,takeup].map(roll=>{
    const link=mount({name:roll.name,acoustic:roll===drum?'roller':'paperRoll'},cheeks,roll);
    link.requiresAll=true;
    return link;
  });
  // Two common tangents and an arc around each drum. The web has one
  // continuous material coordinate measured along its actual length.
  const input=place(rig,new Mesh(new PlaneGeometry(.781,nip-supply),stock),0,paper,(supply+nip)/2);
  input.name='Printer · web in';
  input.rotation.x=-half;
  const dy=pickup-lower,dz=outlet-nip;
  const angle=Math.asin((radius-core)/Math.hypot(dy,dz))-Math.atan2(dy,dz);
  const path:[number,number][]=[];
  function arc(y:number,z:number,r:number,start:number,sweep:number,count:number){
    for(let i=0;i<=count;i++){
      const a=start+sweep*i/count;
      path.push([y+r*Math.cos(a),z+r*Math.sin(a)]);
    }
  }
  arc(lower,nip,radius,0,angle,9);
  arc(pickup,outlet,core,angle,turn-.006,64);
  const page=new PlaneGeometry(.781,1,1,path.length-1);
  const {position,uv}=page.attributes;
  let length=0;
  path.forEach(([y,z],i)=>{
    if(i)length+=Math.hypot(y-path[i-1][0],z-path[i-1][1]);
    for(let k=i*2;k<i*2+2;k++){
      position.setY(k,y);position.setZ(k,z);
      uv.setY(k,1-length*2/pitch);
    }
  });
  page.computeVertexNormals();
  const web=place(rig,new Mesh(page,drawing));
  web.name='Printer · web out';
  // Either end of a span can slacken it. The sheet must stop travelling
  // in mid-air if the feed or take-up roller is lifted out of its seats.
  const spans=[
    mount({name:input.name,acoustic:'paper'},[reels[0],reels[1],engraved],input),
    mount({name:web.name,acoustic:'paper'},[reels[1],reels[2],engraved],web),
  ];
  for(const span of spans)span.requiresAll=true;
  benchSound(rig.parent??rig).print={roller,carriage,web:input,spans,shaft:engraved};
  const feed=(u:number)=>ease(u,.255,.715);
  const cam=backdrive(feed);
  drive?.bind(roller,-1,'x',0,cam).bind(drum,pitch/(radius*turn),'x',0,cam)
    .bind(intake,-pitch/(.093*turn),'x',0,cam).bind(takeup,pitch/(core*turn),'x',0,cam);
  return (u:number,cycle=0)=>{
    // Brake before lifting the pressure roller. The supply roll and
    // the take-up reel are geared to surface speed, not to one another.
    const turns=cycle+feed(u);
    feeding.value=Math.abs(turns-printed)>.00018?1:0;
    printed=turns;
    drawing.map!.offset.y=turns*2;
    carriage.position.y=.531-.018*stroke(7,u);
    roller.rotation.x=-turns*turn;
    drum.rotation.x=turns*pitch/radius;
    intake.rotation.x=-turns*pitch/.093;
    takeup.rotation.x=turns*pitch/core;
  };
}

export function lathe(rig:Object3D,enamel:Material,drive?:ManualDrive) {
  const y=.456;
  const cast=group(rig);
  cast.name='Lathe · split bearings and oil feed';
  const chuck=group(rig,-.344,y,0);
  chuck.name='Lathe · drive dogs';
  const journalBore=(part:Object3D,x:number,r:number,length:number,m:Material)=>
    machinedEnd(part,r,.041,length,m,x,y).rotateZ(half);
  const faceBronze=finish(0xae7843,.57,.58);
  const blued=finish(0x283b43,.61,.54);
  blued.userData.alloy='iron';
  const carbide=finish(0xe4ece5,.51,.216);
  carbide.userData.alloy='steel';
  const face=group(chuck,-.021);
  face.rotation.z=-half;
  turned(face,[[.041,-.012],[.119,-.012],[.124,-.01],[.126,-.007],[.126,.007],
    [.123,.011],[.119,.012],[.113,.012],[.112,.0106],[.109,.0106],[.108,.012],
    [.078,.012],[.076,.009],[.052,.009],[.051,.012],[.041,.012],[.041,-.012]],
    faceBronze,0,0,0,100);
  machinedEnd(face,.093,.089,.0015,steel,0,.012);
  machinedEnd(face,.075,.053,.0023,dark,0,.0102);
  for(let i=0;i<3;i++){
    const jaw=group(chuck);
    jaw.rotation.x=i*turn/3;
    casting(jaw,.004,.066,.053,.0012,black,-.007,.089,0);
    casting(jaw,.018,.06,.039,.0028,blued,.004,.089,0);
    for(const side of [-1,1])casting(jaw,.011,.066,.006,.0014,brass,-.001,.089,side*.023);
    casting(jaw,.024,.035,.029,.0019,dark,.023,.086);
    casting(jaw,.0036,.019,.021,.00055,edge,.03605,.075);
    cylinder(jaw,.008,.017,brass,.005,.124,0,6);
    for(let j=0;j<4;j++)box(jaw,.002,.0014,.027,edge,.015+.0043*j,.1037);
  }
  batchRigid(chuck);
  for(const s of [-1,1]){
    const x=s*.56;
    const top=s<0?.693:.518;
    casting(cast,.205,s<0?.604:.428,.334,.023,enamel,x,s<0?.391:.304,0);
    casting(cast,.226,.044,.362,.011,enamel,x,top);
    casting(cast,.225,.009,.36,.004,gold,x,top-.021);
    journal(cast,x,.357,.169,.087,steel);
    for(const z of [-.13,.13])for(const dx of [-.07,.07])
      cylinder(cast,.014,.021,brass,x+dx,top+.029,z,6);
    for(let i=0;i<4;i++)casting(cast,.014,.11,.022,.005,steel,x-.056+i*.037,.21,.167);
    for(const d of [.384,.419,.449])bead(cast,.14,.006,gold,s*d,y,0).rotation.y=half;
    turned(cast,[[.034,0],[.034,.023],[.022,.03],[.022,.054],[.039,.073],[.039,.104],[.027,.112],[0,.112]],brass,x,top,.044);
    bend(cast,[[x,top+.04,.049],[x+.074*s,top+.04,.073],[x+.108*s,top-.015,.169],[x+.095*s,.388,.195],[x+.059*s,.372,.19]],.009,copper);
    casting(rig,.248,.053,.402,.004,brass,x,.16,0);
    journalBore(rig,s*.464,.141,.172,steel);
    if(s>0)journalBore(rig,s*.357,.104,.046,gold);
    // The retractable centres release the finished part before the carriage returns.
    shaft(rig,.019,1.32,edge,0,.164,s*.094);
  }
  batchRigid(cast);
  const centres=[-1,1].map(s=>{
    const centre=turned(rig,[[.003,-.056],[.012,-.048],[.04,-.026],[.04,.056],[0,.056]],
      black,s*.3622,y);
    centre.name='Lathe · spindle centre';
    centre.rotation.z=-s*half;
    return centre;
  });
  // The cradle leads across the front edge into an enclosed receiver.
  // Both shoulders of the finial ride the two rails during the release.
  const tray=group(rig);
  tray.name='Lathe · receiving cradle';
  casting(tray,.748,.029,.193,.004,black,0,.072,.325);
  for(const x of [-.36,.36]){
    casting(tray,.031,.13,.193,.004,enamel,x,.06,.325);
    cylinder(tray,.021,.015,brass,x,.125,.31,8);
  }
  const run=.42, drop=.225, incline=Math.atan2(drop,run);
  // Offset the runway along its normal, so the full blank clears the
  // upper end and the two large shoulders pick up the finished part.
  for(const x of [-.285,.285]){
    const slide=casting(tray,.029,.016,.465,.0018,brass,x,y-drop/2-.12*Math.cos(incline),run/2-.12*Math.sin(incline));
    slide.rotation.x=incline;
  }
  const pitch=Math.atan2(.30,.494);
  const chute=group(tray,0,.105,.419);
  chute.rotation.x=pitch;
  const length=Math.hypot(.494,.30);
  foldedSheet(chute,.75,.087,length,.006,enamel,0,-.007,length/2);
  for(const x of [-.285,.285])casting(chute,.032,.011,length,.0014,brass,x,.0045,length/2);
  for(const x of [-.375,.375])cylinder(chute,.007,length,steel,x,.08,length/2,18).rotation.x=half;
  // Two lateral escapement pins pull out of the way. A flap swinging
  // down on this slope would cut through the rolling workpiece.
  const catchBar=group(tray,0,y-drop,run);
  catchBar.rotation.x=pitch;
  const stops=[-1,1].map(s=>{
    const latch=group(catchBar,0,0,.1045);
    latch.name='Lathe · escapement';
    // The rod retracts inside a closed socket beside the sleeve.
    // Its outer end never moves into the space behind the feed handle.
    shaft(latch,.011,1,gold,0,0,0);
    shaft(catchBar,.019,.009,black,s*.395,0,.1045);
    turned(catchBar,[[.012,-.024],[.024,-.024],[.024,.024],[.012,.024],[.012,-.024]],
      brass,s*.37,0,.1045).rotation.z=half;
    box(catchBar,.043,.046,.048,enamel,s*.37,-.039,.1045);
    return latch;
  });
  const receiver=group(tray,0,-.143,.902);
  receiver.name='Lathe · stock receiver';
  box(receiver,.768,.024,.233,black,0,-.085);
  box(receiver,.767,.368,.027,enamel,0,.098,.146);
  for(const x of [-.368,.368])box(receiver,.027,.368,.265,enamel,x,.098);
  box(receiver,.78,.024,.236,enamel,0,.293,.018);
  box(receiver,.76,.014,.028,brass,0,.203,.127);
  casting(receiver,.23,.034,.045,.004,brass,0,.047,.142);
  // Cast cover with inset ribs, a brass lip and two hinged inspection doors.
  for(const s of [-1,1]){
    casting(receiver,.335,.207,.018,.009,steel,s*.177,.091,.166);
    casting(receiver,.316,.187,.014,.007,enamel,s*.177,.091,.177);
    for(let i=0;i<5;i++){
      const x=s*(.176+.03*i);
      casting(receiver,.012,.101,.009,.004,black,x,.089,.185);
      casting(receiver,.006,.104,.007,.003,brass,x+s*.006,.09,.19);
    }
    for(const y of [.018,.158])for(const x of [.041,.322])screw(receiver,s*x,y,.187,.01,s*y*21);
    for(const z of [-.076,.103])for(const x of [.042,.342])
      cylinder(receiver,.012,.009,brass,x*s,.308,z,6);
    for(const z of [-.059,-.02,.019,.058])box(receiver,.253,.007,.013,steel,s*.181,.307,z);
  }
  casting(receiver,.756,.029,.03,.008,brass,0,.284,.143);
  casting(receiver,.746,.028,.028,.007,brass,0,-.059,.15);
  casting(receiver,.211,.039,.045,.009,brass,0,.089,.204);
  for(const x of [-.094,.094])screw(receiver,x,.088,.228,.009,x*8);
  batchRigid(receiver);
  batchDetails(chute,0);
  batchDetails(tray,0);
  const rows=highDetail()?208:86, segments=highDetail()?96:40;
  const blank=new LatheGeometry([new Vector2(0,-.305),
    ...Array.from({length:rows+1},(_,i)=>new Vector2(.111,.61*(i/rows-.5))),new Vector2(0,.305)],segments);
  const polished=gold.clone();
  polished.userData.machined=true;
  const spindle=place(rig,new Mesh(blank,polished),0,y);
  spindle.name='Lathe · live stock';
  const spin=(u:number)=>(u<.04?u*u/.08:u<.74?u-.02:u<.78?.74-(.78-u)**2/.08:.74)/.74;
  const cam=backdrive(spin);
  drive?.bind(chuck,7,'x',0,cam).bind(spindle,7,'x',0,cam);
  spindle.rotation.z=-half;
  const resurface=turningSurface(blank);
  const carriage=group(rig,0,.305,.206);
  carriage.name='Lathe · cross slide';
  const block=group(carriage);
  casting(block,.132,.063,.094,.006,enamel);
  castRib(block,.095,.071,.061,steel,0,.029);
  casting(block,.129,.036,.092,.004,steel,0,.108,0);
  casting(block,.104,.006,.082,.0012,brass,0,.129,.001);
  for(const dx of [-.044,.044]){
    machinedEnd(block,.016,.006,.003,dark,dx,.133);
    cylinder(block,.011,.017,brass,dx,.143,0,6);
  }
  // Adjustable gib on the accessible side. The bearing slides over the
  // bright rail with a single millimetre of running clearance.
  casting(block,.121,.023,.009,.0016,brass,0,.003,.0515);
  for(const dx of [-.048,0,.048])screw(block,dx,.003,.057,.006,dx*61);
  for(let i=-6;i<=6;i++)box(block,.001,i%3?.004:.007,.001,dark,i*.006,.011,.0564);
  const rail=group(rig);
  shaft(rail,.017,1.05,edge,0,.441,.309);
  for(const side of [-1,1]){
    casting(rail,.049,.054,.193,.005,enamel,side*.51,.441,.233);
    machinedEnd(rail,.028,.0171,.059,brass,side*.51,.441,.309).rotation.z=half;
    shaft(rail,.025,.009,steel,side*.544,.441,.309);
    shaft(rail,.014,.011,brass,side*.552,.441,.309);
  }
  batchRigid(rail);
  casting(block,.072,.039,.04,.003,enamel,0,.131,.061);
  machinedEnd(block,.03,.018,.096,brass,0,.136,.103).rotation.z=half;
  for(const dx of [-.044,.044])machinedEnd(block,.031,.018,.006,steel,dx,.136,.103).rotation.z=half;
  // A split clamp bridges the fixed-height, sliding tool bar.
  for(const side of [-1,1])casting(block,.014,.039,.052,.002,steel,.016*side,.151,.002);
  casting(block,.049,.008,.05,.0015,brass,0,.173,.002);
  cylinder(block,.009,.013,steel,0,.181,0,6);
  batchRigid(block);
  const cutter=group(carriage,0,.15,0);
  cutter.name='Lathe · cutting edge';
  const insert=new Shape();
  insert.moveTo(-.003,0);insert.lineTo(.003,0);insert.lineTo(.0026,.013);
  insert.lineTo(0,.016);insert.lineTo(-.0026,.013);insert.closePath();
  section(cutter,insert,.011,carbide,0,.001,0,.00018).rotation.x=half;
  const seat=group(cutter);
  casting(seat,.0059,.004,.012,.0007,brass,0,-.0068,.011);
  cylinder(seat,.00165,.0016,dark,0,.007,.009,12);
  batchRigid(seat);
  // Constant-width nose on a tapered steel holder, only the shank slides.
  const taper=new Shape();
  taper.moveTo(-.0028,0);taper.lineTo(.0028,0);taper.lineTo(.0028,.018);taper.lineTo(.008,.037);
  taper.lineTo(.008,.041);taper.lineTo(-.008,.041);taper.lineTo(-.008,.037);taper.lineTo(-.0028,.018);taper.closePath();
  section(cutter,taper,.014,steel,0,0,.014,.00028).rotation.x=half;
  const shank=casting(carriage,.016,.014,1,.0013,steel,0,.15);
  batchRigid(cutter);
  // Thin, flattened brass ribbons. Each strand has its own curl pitch,
  // break length and tumble, with its first vertex at the tool tip.
  const pan=group(rig,0,.229,.094);
  pan.name='Lathe · swarf pan';
  foldedSheet(pan,.124,.022,.526,.004,black,0,-.004-(highDetail()?.00034*.64:0)).rotation.y=half;
  for(const side of [-1,1]){
    shaft(pan,.0031,.526,brass,0,.018,side*.06);
    casting(pan,.005,.017,.109,.001,steel,side*.26,.007);
  }
  batchDetails(pan,0);
  const curls=Array.from({length:4},(_,i)=>{
    const curl=new CatmullRomCurve3(Array.from({length:57},(_,j)=>{
      const t=j/56,a=t*turn*(2.17+.36*i),r=.006+.0009*i;
      return new Vector3(-t*(.024+i*.004),r*(1-Math.cos(a))+.017*t,.014*t+r*Math.sin(a));
    }));
    const ribbon=new TubeGeometry(curl,56,.00313+.00019*i,6,false);
    const pos=ribbon.attributes.position;
    for(let j=0;j<pos.count;j++){
      const c=curl.getPointAt(Math.floor(j/7)/56);
      pos.setX(j,c.x+.28*(pos.getX(j)-c.x));
    }
    ribbon.computeVertexNormals();
    return ribbon;
  });
  const chips=Array.from({length:17},(_,i)=>{
    const chip=place(rig,new Mesh(curls[i%4].clone(),i%2?gold:brass));
    chip.name='Lathe · brass shaving';
    // Split at roughly equal *distances* along the job. At the ends
    // of the stroke this leaves time for the previous curl to fall.
    const spacing=.03325*(i-8);
    chip.userData.cutAt=.04+.71*(.5+Math.sin(Math.asin(2*spacing/.646)/3));
    return chip;
  });
  // Matched parting cuts on the collar and both shoulders. The tool,
  // bearing dies, live stock and dispatched part all read this profile.
  const profile=(f:number)=>{
    const d=Math.abs(f-.5);
    const radius=.047+.019*Math.cos(f*4*Math.PI)**2+.039*(1-ease(d,.03,.11))+.027*ease(d,.37,.43);
    const groove=Math.min(Math.abs(d-.021),Math.abs(d-.451),Math.abs(d-.471));
    return radius-.0046*(1-ease(groove,.002,.009))-.004*ease(d,.493,.5);
  };
  const contour=Array.from({length:rows+1},(_,j)=>profile(j/rows));
  const lengths=contour.map((_,j)=>.61*(j/rows-.5));
  const radii=contour.map(()=>NaN);
  // Gravity feed. The hidden end of the rails sits inside a closed hopper.
  // Normal offset equals the stock radius plus half the rail thickness.
  const hopper=group(rig);
  hopper.name='Lathe · stock hopper';
  const slope=Math.atan2(.32,.239);
  for(const x of [-.24,.24]){
    box(hopper,.032,.029,.68,brass,x,y+.246*Math.sin(slope)-.126*Math.cos(slope),
      -.246*Math.cos(slope)-.126*Math.sin(slope)).rotation.x=slope;
    box(hopper,.055,y+.185,.066,enamel,x,(y+.185)/2,-.343);
    for(const h of [.134,y+.134])cylinder(hopper,.032,.078,brass,x,h,-.343,8).rotation.x=half;
  }
  const bin=group(hopper,0,y+.446,-.333);
  bin.rotation.x=slope;
  casting(bin,.72,.033,.356,.009,enamel,0,.14,0);
  casting(bin,.72,.033,.356,.009,enamel,0,-.14,0);
  casting(bin,.72,.293,.029,.009,enamel,0,0,-.182);
  for(const sign of [-1,1]){
    casting(bin,.036,.279,.36,.009,enamel,sign*.334,0,0);
    box(bin,.718,.019,.027,brass,0,sign*.14,.177);
    for(const x of [-.335,.335])cylinder(bin,.013,.012,gold,x,sign*.1,.18,6).rotation.x=half;
  }
  batchRigid(hopper);
  // Snapshot both ends of the cutting pass from the same stock. The
  // queue changes meshes at the cycle boundary, in full view. Matching
  // geometry, normals, UV seam and finish keeps the highlights continuous.
  resurface(contour.map(()=>.111),0,rows);
  const incoming=place(rig,new Mesh(blank.clone(),polished),0,y,-.235);
  incoming.name='Lathe · incoming stock';
  const tools=makeLatheTools(rig,spindle,hopper,enamel,profile,drive);
  resurface(contour,0,rows);
  const finished=place(rig,new Mesh(blank.clone(),polished),0,y-drop,run);
  finished.name='Lathe · finished stock';
  // Fractions along the infeed, cradle and delivery chute. Keep the true
  // rolling and rebound distances for both the cam and the manual job.
  const runs=rig.userData.railProgress=new Float32Array(3);
  const lathe=benchSound(rig.parent??rig).lathe={
    rig,chuck,edge:cutter,stock:[incoming,spindle,finished],clearance:Infinity,
  };
  incoming.rotation.z=finished.rotation.z=-half;
  // Carry the same centre punch and short scoring marks through both
  // mesh swaps. They make rotation visible on a rotationally symmetric part.
  for(const piece of [incoming,spindle,finished]){
    const ends=group(piece);
    for(const sign of [-1,1]){
      const face=sign*.305;
      cylinder(ends,.009,.0018,brass,0,face,0,16);
      cylinder(ends,.004,.0021,black,0,face,0,12);
      for(const r of [.049,.073]){
        place(ends,new Mesh(new TorusGeometry(r,.00082,5,48),brass),0,face,0).rotation.x=half;
      }
      for(let i=0;i<3;i++){
        const line=box(ends,.003-i*.00055,.0014,.022-i*.004,brass,.014+i*.004,face,.057+i*.002);
        line.rotation.y=.31;
      }
    }
    batchDetails(ends,0);
  }
  return (u:number,cycle=0)=>{
    // The operator can leave the stock resting on its two ways before
    // closing the centres. Keep them withdrawn until the lever is pulled.
    const retract=rig.userData.centreOpen??(ease(u,.79,.825)-ease(u,.965,1));
    tools(u,1-retract,rig.userData.dispatch);
    centres.forEach((centre,i)=>centre.position.x=(i?1:-1)*(.3622+.024*retract));
    // Park beyond the right end before opening the centres. Traverse
    // back only once the workpiece is completely past the tool post.
    const advance=cutTravel(u);
    const nose=MathUtils.clamp(advance,-.305,.31);
    carriage.position.x=nose+.07*ease(u,.75,.804)-.685*ease(u,.938,1);
    const seconds=u*5.6;
    const feedStart=4.80+.086*variation(cycle,173);
    const remaining=.557-rollOnRail(seconds-feedStart,.557,slope,cycle,0,.062);
    incoming.visible=rig.userData.cutPhase===undefined||rig.userData.cutPhase<0;
    incoming.position.z=-remaining*Math.cos(slope);
    incoming.position.y=y+remaining*Math.sin(slope);
    incoming.rotation.x=-remaining/.111;
    // Sample the same cross-sections as the stock. Include the two
    // corners of the cutting edge and any crest between them.
    let surface=0,first=rows+1,last=-1;
    for(let i=0;i<radii.length;i++){
      const radius=MathUtils.lerp(.111,contour[i],ease(advance-lengths[i],-.017,-.005));
      if(radius!==radii[i]){
        first=Math.min(first,i);last=i;
        radii[i]=radius;
      }
      if(Math.abs(lengths[i]-nose)<=.003)surface=Math.max(surface,radii[i]);
    }
    for(const dx of [-.003,.003]){
      const t=MathUtils.clamp(((nose+dx)/.61+.5)*rows,0,rows);
      const i=Math.min(Math.floor(t),rows-1);
      surface=Math.max(surface,MathUtils.lerp(radii[i],radii[i+1],t-i));
    }
    // The rear end slides inside the bronze tool post.
    const retracted=.1276+.032*(1-ease(u,.949,1));
    const insert=surface+.0006+.016*(1-ease(u,.026,.057));
    const tip=MathUtils.lerp(insert,retracted,ease(u,.75,.795));
    cutter.position.z=tip-carriage.position.z;
    cutter.userData.contactRadius=surface;
    lathe.clearance=tip-surface;
    const heel=tip+.0549;
    shank.position.z=(.225+heel)*.5-carriage.position.z;
    shank.scale.z=.225-heel;
    for(const [i,chip] of chips.entries()){
      // Retain the previous curl until its slot is reused. The pan holds
      // a bounded layer of swarf, including when playback wraps or seeks.
      const born=chip.userData.cutAt;
      const batch=u<born?cycle-1:cycle;
      const seed=batch*41+i;
      const age=(u-born+(u<born?1:0))*5.6;
      const split=.089+.024*variation(seed,24);
      const at=ease(born+Math.min(age,split)/5.6,.04,.75);
      const x=.646*(at-.5)-.0053;
      chip.geometry.setDrawRange(0,Math.ceil(56*Math.min(1,age/split))*36);
      const t=Math.max(0,age-split);
      const kick=.18+.25*variation(seed,33);
      const fall=.226;
      const impact=(kick+Math.sqrt(kick*kick+19.62*fall))/9.81;
      const flight=Math.min(1,t/impact);
      const slide=1-Math.exp(-16*Math.max(0,t-impact));
      const landingX=.017+.054*((i>>1)-4)+.003*(variation(seed,13)-.5);
      const landingZ=.094+.026*(i%2?1:-1);
      const spin=(i%2?1:-1)*(2.7+2.8*variation(seed,15));
      chip.rotation.set(spin*(flight+.11*slide),.1*Math.sin(i)*flight,.56*flight);
      // Project the lowest vertex of the tumbling ribbon onto the tray.
      const points=chip.geometry.attributes.position;
      chip.updateMatrix();
      const m=chip.matrix.elements;
      let bottom=0;
      if(flight>.68)for(let j=0;j<points.count;j++)
        bottom=Math.min(bottom,m[1]*points.getX(j)+m[5]*points.getY(j)+m[9]*points.getZ(j));
      // The reference trajectory ends at the chip centre. Compensate
      // for its changing support radius before the first impact.
      let height=y+.008+kick*t-4.905*t*t+
        ease(flight,.69,1)*(pan.position.y-bottom-(y+.008-fall));
      if(t>=impact){
        let dt=t-impact,speed=(9.81*impact-kick)*(.17+.13*variation(seed,18));
        for(let n=0;n<3 && dt>2*speed/9.81;n++){
          dt-=2*speed/9.81;
          speed*=.32;
        }
        height=pan.position.y-bottom+Math.max(0,dt*(speed-4.905*dt));
      }
      // The curled strand slides down the finished flank before it can
      // drop into the pan. Let the moving tool get ahead of it first.
      const right=MathUtils.lerp(x,landingX,ease(flight,.41,1))+.0015*slide*Math.sin(seed);
      const up=Math.max(height,pan.position.y-bottom);
      const z=flight===0?tip+.003:profile((x+.0053)/.61+.5)+.004;
      let front=MathUtils.lerp(z,landingZ,flight);
      if(flight<.81){
        const count=Math.min(points.count,(1+chip.geometry.drawRange.count/36)*7);
        for(let j=0;j<count;j++){
          const px=points.getX(j),py=points.getY(j),pz=points.getZ(j);
          const u=MathUtils.clamp(((right+m[0]*px+m[4]*py+m[8]*pz)/.61+.5)*rows,0,rows);
          const k=Math.min(Math.floor(u),rows-1),r=MathUtils.lerp(radii[k],radii[k+1],u-k)+.0015;
          const h=up-y+m[1]*px+m[5]*py+m[9]*pz;
          if(r>Math.abs(h))front=Math.max(front,Math.sqrt(r*r-h*h)-m[2]*px-m[6]*py-m[10]*pz);
        }
      }
      chip.position.set(right,up,front);
    }
    // The chuck coasts to a stop before release. A quadratic ramp on
    // each end leaves a constant cutting speed between the two shoulders.
    chuck.rotation.x=spindle.rotation.x=spin(u)*turn*7;
    const release=4.621+.072*variation(cycle,124);
    const runway=Math.hypot(run,drop);
    const travel=rollOnRail(seconds-release,runway,incline,cycle,1,.143);
    spindle.position.y=y-travel*Math.sin(incline);
    spindle.position.z=travel*Math.cos(incline);
    spindle.rotation.x+=travel/.09;
    // The stop opens before the previous finial starts moving. At the
    // cycle boundary the live stock and the queued part share one pose.
    const gate=3.74+.135*variation(cycle,18);
    const sending=rig.userData.dispatch as number|undefined;
    const open=sending!==undefined?ease(sending,.05,.43):ease(seconds,gate-.21,gate)-ease(seconds,4.58,4.81);
    stops.forEach((stop,i)=>{
      stop.scale.x=.118-open*.053;
      stop.position.x=(i?1:-1)*(.39-stop.scale.x*.5);
    });
    const distance=rollOnRail(seconds-gate,length,pitch,cycle,2,0);
    runs[0]=incoming.visible?1-remaining/.557:0;
    runs[1]=spindle.visible?travel/runway:0;
    runs[2]=rig.userData.cutPhase===undefined?distance/length:0;
    finished.position.z=run+distance*Math.cos(pitch);
    finished.position.y=y-drop-distance*Math.sin(pitch);
    finished.rotation.x=(runway+distance)/.09;
    finished.visible=rig.userData.cutPhase===undefined&&distance<length;
    spindle.visible=!(rig.userData.cutPhase<0);
    if(sending!==undefined){
      const onRail=rollOnRail(sending-.84,length,pitch,0,2,0);
      runs[2]=onRail/length;
      spindle.position.z+=onRail*Math.cos(pitch);
      spindle.position.y-=onRail*Math.sin(pitch);
      spindle.rotation.x+=onRail/.09;
      spindle.visible=onRail<length;
    }
    if(last>=first)resurface(radii,first,last);
  };
}
