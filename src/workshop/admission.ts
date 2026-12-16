import { Mesh, type Object3D } from 'three';
import { batchRigid, brass, cylinder, dark, edge, finish, group, ring, steel } from './parts';
import { bead, bend, casting, machinedEnd, turned } from './foundry';
import { dialGlass, dialHand, pressureDial } from './instrument';
import { fitting } from './parts-index';
import { followInput } from './manual-drive';
import { copper, marine, type Inlet } from './steam-main';

const half=Math.PI/2;
const oxide=finish(0x991d0e,.24,.46);
oxide.userData.alloy='enamel';
const chrome=finish(0xb1b9ba,.89,.3);
chrome.userData.machined=true;
chrome.userData.alloy='steel';

// A live material can be dark on the first frame. Never decide whether
// to clone it by its initial RGB, or later changes reach only the blank.
function pilot(parent:Object3D,r:number,x:number,y:number,z:number){
  const jewel=finish(0x653523,.084,.238);
  jewel.name='Line · pilot glasses';
  jewel.userData.liveFinish=true;
  jewel.emissive.setHex(0xffb44e);
  const seat=group(parent,x,y,z);
  seat.rotation.x=half;
  machinedEnd(seat,r*1.24,r*.96,r*.68,brass);
  cylinder(seat,r,r*.32,dark,0,-r*.14);
  const p=(a:number,b:number)=>[r*a,r*b];
  const bulb=turned(seat,[p(0,0),p(.98,0),p(.98,.27),p(.92,.43),p(.67,.562),p(.31,.63),p(0,.649)],jewel);
  // Record the source before the socket is flattened into the bench.
  // The hood is thicker at the rim. A small hot loop remains visible
  // behind the coloured diffuser without saturating the whole enamel.
  const glass=bulb.geometry=bulb.geometry.clone();
  const {position,uv}=glass.attributes;
  for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/r,position.getZ(i)/r);
  jewel.customProgramCacheKey=()=> 'admission-jewel';
  jewel.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 pilotSite;\n'+shader.vertexShader
      .replace('#include <uv_vertex>',`#include <uv_vertex>
        pilotSite=uv;`);
    shader.fragmentShader='varying vec2 pilotSite;\n'+shader.fragmentShader
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        float radius2=dot(pilotSite,pilotSite);
        float centre=exp(-radius2*3.8);
        float filament=length((pilotSite+vec2(.0,.021))*vec2(1.23,2.38));
        float coil=exp(-305.*pow(abs(filament-.42),2.));
        float ruby=1.-step(.03,emissive.g/max(emissive.r,.01));
        float profile=mix(.086,1.,1.-smoothstep(.15,1.,radius2));
        totalEmissiveRadiance*=profile*mix(.67,.296,ruby)*(.47+.68*centre);
        totalEmissiveRadiance+=emissive*vec3(.45,.38,.22)*coil;
        diffuseColor.rgb*=.32+.61*profile;`);
  };
  const lens=finish(0xe1ece6,.088,.14);
  lens.transparent=true;lens.depthWrite=false;lens.opacity=.095;
  turned(seat,[p(1,.28),p(.94,.465),p(.68,.592),p(.32,.664),p(0,.683)],lens).renderOrder=3;
  return (power:number,trip:number,time:number)=>{
    jewel.emissive.setHex(trip>.5?0xff0701:trip>.12?0xff6e12:0xffae42);
    jewel.emissiveIntensity=.012+power*.79+trip*(1.85+.437*Math.sin(time*6.82));
    jewel.color.setHex(trip>.5?0x9c220c:power<.13?0x32221b:0x754729);
  };
}

// Double-acting cylinder, crosshead and crank throw. The clutch and crank
// sample the already posed axle, including every manual cam correction.
export function fitMotor(run:Inlet,lite:boolean){
  const {station,id,axle,axis,centre,side}=run;
  const frame=group(station,centre.x,centre.y,centre.z);
  frame.name='Line · bench takeoff '+id;
  const castingSet=group(frame);
  castingSet.name='Line · cylinder '+id;
  const nose=id===1?-.317:id===2?-.507:-.459;
  const gap=nose-centre.z;
  // The free clutch dogs slide on the keyed shaft. Its forward end
  // remains seated against the actual pulley, hub or duplex input face.
  const spindle=(id===1?-.31705:axis.z-(id===2?.11355:.06505))-centre.z;
  // A saddle carries the barrel off the back of the bed. The admission
  // from the common main seats radially, the trap exits through the foot.
  const edgeZ=id===1?-.417:-.382;
  const arm=edgeZ-centre.z;
  const foot=1.086-axis.y;
  for(const s of [-1,1])casting(castingSet,.031,.035,arm+.08,.004,marine,.037*s,foot,arm*.5);
  machinedEnd(castingSet,.045,.0165,-.381-foot,steel,0,(foot-.381)/2);
  turned(castingSet,[[.014,-.384],[.049,-.384],[.054,-.378],[.054,-.367],
    [.046,-.361],[.046,-.217],[.056,-.21],[.056,-.196],[.05,-.192],[.012,-.192],
    [.012,-.216],[.034,-.219],[.034,-.36],[.014,-.367],[.014,-.384]],marine,0,0,0,lite?36:44);
  for(const y of [-.371,-.337,-.27,-.214])machinedEnd(castingSet,.051,.045,.009,copper,0,y);
  machinedEnd(castingSet,.024,.011,.013,brass,0,-.187);
  for(const s of [-1,1]){
    cylinder(castingSet,.004,.188,edge,s*.041,-.29,.032,10);
    cylinder(castingSet,.008,.007,brass,s*.041,-.193,.032,6);
    casting(castingSet,.012,.216,.014,.002,marine,s*.055,-.111,.039);
    casting(castingSet,.034,.03,.013,.002,marine,s*.044,-.008,.042);
  }
  machinedEnd(castingSet,.032,.023,.02,brass,.052*side,-.304).rotation.z=half;
  // Outboard bearing is carried on the stay, with the shaft left in
  // place when the operator takes the flywheel off its key.
  machinedEnd(castingSet,.033,.0145,.014,brass,0,0,.042).rotation.x=half;
  batchRigid(castingSet);fitting('support',castingSet);

  const crank=group(frame);
  crank.name='Admission · crank '+id;
  const radius=.034,L=.132;
  cylinder(crank,.0139,spindle-.026,chrome,0,0,(spindle+.026)/2,32).rotation.x=half;
  if(id!==1)machinedEnd(crank,.033,.014,.0014,steel,0,0,spindle-.0007).rotation.x=half;
  casting(crank,.074,.024,.012,.004,copper,.012,0,.024);
  cylinder(crank,.023,.013,brass,-.015,0,.024).rotation.x=half;
  cylinder(crank,.008,.045,chrome,radius,0,.007,20).rotation.x=half;
  cylinder(crank,.011,.005,brass,radius,0,-.016,6).rotation.x=half;
  batchRigid(crank);
  const rod=group(frame);
  rod.name='Admission · connecting rod '+id;
  casting(rod,.013,L-.017,.009,.002,chrome);
  for(const sign of [-1,1])machinedEnd(rod,.014,.00825,.015,brass,0,sign*L/2).rotation.x=half;
  batchRigid(rod);
  const stem=group(frame);
  stem.name='Admission · piston '+id;
  cylinder(stem,.009,.122,chrome,0,-.078);
  cylinder(stem,.0079,.035,edge).rotation.x=half;
  for(const sign of [-1,1])casting(stem,.019,.021,.005,.002,marine,0,-.004,sign*.011);
  batchRigid(stem);
  const collar=group(frame);
  collar.name='Admission · clutch '+id;
  machinedEnd(collar,.034,.014,.011,copper).rotation.x=half;
  for(let i=0;i<4;i++){
    const a=i*half;
    const tab=casting(collar,.012,.009,.014,.0015,brass,.026*Math.cos(a),.026*Math.sin(a));
    tab.rotation.z=a;
  }
  batchRigid(collar);
  for(const part of [rod,stem,crank,collar])followInput(part,axle);

  // A mechanical telltale is readable from the work side as well as
  // from the engine side. Only this branch's pawl can lift its flag.
  const x=id===1?1.037:side*.75;
  const front=id===1?.401:.389;
  const standard=group(station,x,1.105,front);
  // The press is approached across the left corner. Face the complete
  // socket and pivot toward that aisle, keeping the flag on its axle.
  if(id===8)standard.rotation.y=-.63;
  const base=group(standard);
  base.name='Line · trip case '+id;
  casting(base,.106,.11,.056,.006,marine);
  casting(base,.108,.012,.065,.002,brass,0,-.045);
  casting(base,.091,.014,.081,.003,steel,0,.044,-.018);
  const signal=pilot(base,.0255,0,0,.037);
  casting(base,.034,.016,.024,.002,brass,0,.054,-.01);
  machinedEnd(base,.018,.0126,.017,marine,0,.074,-.01).rotation.x=half;
  batchRigid(base);fitting('support',base);
  const flag=group(standard,0,.074,.009);
  flag.name='Line · trip flag '+id;
  if(id===8){
    // Double-sided enamel vane. A dark perimeter keeps the warning visible
    // against the lamp and the stock without closing off the rear sightline.
    const vermilion=finish(0xea3817,.1,.44);
    const stripe=finish(0xffedbe,.09,.54);
    casting(flag,.016,.132,.011,.002,brass,0,.064);
    casting(flag,.123,.097,.013,.005,marine,0,.152);
    for(const s of [-1,1]){
      casting(flag,.112,.086,.003,.0013,vermilion,0,.152,s*.0079);
      casting(flag,.081,.017,.002,.0008,stripe,0,.152,s*.0103);
    }
  }else{
    casting(flag,.012,.083,.01,.002,brass,0,.038);
    casting(flag,.077,.064,.012,.005,oxide,0,.103);
    casting(flag,.051,.011,.002,.00076,brass,0,.103,.0066);
  }
  cylinder(flag,.011,.041,steel,0,0,-.009,16).rotation.x=half;
  batchRigid(flag);fitting('support',flag);
  const valve=group(frame,side*.138,-.366);
  valve.name='Line · admission seat '+id;
  machinedEnd(valve,.034,.0252,.034,marine);
  machinedEnd(valve,.036,.0252,.006,brass,0,.012);
  machinedEnd(valve,.016,.007,.018,brass,0,0,-.04).rotation.x=half;
  batchRigid(valve);fitting('support',valve);
  const shaft=group(frame,side*.138,-.366,-.056);
  shaft.name='Line · admission valve '+id;
  cylinder(shaft,.006,.027,edge,0,0,.004,16).rotation.x=half;
  cylinder(shaft,.016,.007,brass,0,0,-.011,20).rotation.x=half;
  batchRigid(shaft);fitting('support',shaft);

  for(const part of [frame,base,flag])part.traverse(n=>{
    if(!(n instanceof Mesh)||n.material.transparent)return;
    n.castShadow=n.receiveShadow=!lite;n.layers.enable(2);
  });
  return {run,frame,crank,stem,rod,collar,flag,base,pose(time:number,pressure:number,trip:number,stress:number){
    const a=axle.rotation.z;
    const x=radius*Math.cos(a),y=radius*Math.sin(a),height=Math.sqrt(L*L-x*x);
    crank.rotation.z=collar.rotation.z=a;
    rod.rotation.z=-Math.atan2(x,height);rod.position.set(x*.5,y-height*.5,0);
    stem.position.y=y-height;
    const open=Math.min(1,(station.userData.clutch??1)*pressure*(1-trip));
    collar.position.z=gap-.00765-Math.min(.032,Math.max(.003,gap-.065))*(1-open);
    shaft.position.z=-.056-.011*open;
    flag.rotation.z=-side*(1-Math.max(trip,.67*stress))*1.51;

    signal(open,Math.max(trip,stress*.69),time);
  }};
}

// The pressure gauges are repeaters of one spring-loaded cut-off. They
// look out between the dial and the right-hand riser on all three banks.
export function cutOff(tower:Object3D,lite:boolean){
  const dials:{needle:Object3D;trip:Object3D;glow:ReturnType<typeof pilot>}[]=[];
  for(let i=0;i<3;i++){
    const unit=group(tower);
    unit.name='Line · governor '+i;
    unit.scale.set(1/tower.scale.x,1/tower.scale.y,1/tower.scale.z);
    unit.rotation.y=i*2*Math.PI/3;
    const shell=group(unit,1.331,2.589,1.621);
    const gauge=group(shell);
    turned(gauge,[[0,-.078],[.147,-.078],[.18,-.054],[.18,.049],[.167,.06],[0,.06]],marine).rotation.x=half;
    cylinder(gauge,.152,.012,pressureDial(true,'BAR'),0,0,.065,52).rotation.x=half;
    bead(gauge,.16,.012,brass,0,0,.064);
    const needle=group(shell,0,0,.075);
    needle.name='Line · pressure needle '+i;
    dialHand(needle,.143);
    dialGlass(gauge,.145,.088);
    // The gauge stand dog-legs outside the plinth bead.
    bend(gauge,[[0,-.394,0],[0,-.412,0],[.018,-.43,.024],
      [.049,-.461,.062],[.053,-.482,.067],[.053,-.51,.067]],.025,copper,16);
    cylinder(gauge,.025,1.544,copper,.053,-1.282,.067,28);
    bend(gauge,[[.053,-2.054,.067],[.053,-2.08,.067],[.039,-2.101,.051],
      [.021,-2.116,.024],[.006,-2.129,.006]],.025,copper,12);
    for(const y of [-2.069,-1.954,-1.1,-.474])
      cylinder(gauge,.039,.046,brass,.053,y,.067,24);
    machinedEnd(gauge,.061,.016,.116,marine,0,-.339);
    machinedEnd(gauge,.046,.021,.018,steel,0,-.288);
    const glow=pilot(gauge,.049,0,-.343,.069);
    const trip=group(shell,0,-.239,0);
    trip.name='Line · cut-off stem '+i;
    cylinder(trip,.013,.086,chrome);
    cylinder(trip,.045,.016,brass,0,.041);
    batchRigid(trip);batchRigid(gauge);
    fitting('support',unit);
    unit.traverse(n=>{if(n instanceof Mesh&&!n.material.transparent)n.receiveShadow=n.castShadow=!lite;});
    dials.push({needle,trip,glow});
  }
  return (time:number,pressure:number,guard:number,load:number)=>{
    for(const {needle,trip,glow} of dials){
      needle.rotation.z=2.24-3.12*Math.min(1.42,pressure+.4*load);
      trip.position.y=-.239-.059*guard;
      glow(pressure,guard,time);
    }
  };
}
