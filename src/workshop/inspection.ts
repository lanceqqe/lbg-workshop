import { palmPitch } from './glove-last';
import { MathUtils, Vector3, type Object3D } from 'three';
import { batchDetails, box, brass, cylinder, dark, edge, finish, group, ring, steel } from './parts';
import { itinerary, type Role } from './rounds';
import { pressureDial } from './instrument';
import { assignment, draw } from './shift';
import { views } from './views';
import { reachPhase, type ServiceStep } from './service-walk';

// Dimensions in metres from the final footprints. The samples stay on
// the respective QC desks, so the operator does not mime carrying anything.
// Name, hand X/Z, hand height, enamel, approach and release times.
const jobs={
  1:['Medal · relief comparator',-.159,.555,1.343,0x346458,1.09,1.14],
  2:['Copper · continuity tester',.169,.502,1.265,0x305874,1.29,1.21],
  4:['Strip · thickness micrometer',.277,.579,1.351,0x72402c,1.25,1.16],
  5:['Governor · zero adjustment',-.177,.532,1.328,0x335361,1.28,1.27],
  7:['Proof · registration seal',.211,.504,1.293,0x674139,1.13,1.14],
  9:['Finial · sliding caliper',-.248,.507,1.352,0x315b58,1.19,1.13],
} as const;
const ease=MathUtils.smoothstep;
const vertical=new Vector3(0,1,0);
const gold=finish(0xdeab55,.66,.29);
const copper=finish(0xb76638,.7,.33);
const ink=finish(0x753623,.04,.94);
const paperStock=finish(0xdfc79e,.01,.92);

type Visit=ReturnType<typeof assignment>['visit'];
function assay(id:Role,at:number,visit:Visit){
  const {repeat,cycle,dwell}=visit;
  const reach=jobs[id][5]*(.964+.073*draw(id,cycle,173));
  const leave=jobs[id][6]*(.962+.087*draw(id,cycle,174));
  // Start folding the arm on the braking step. The final grip and the
  // mechanism stay on the original timeline, with both boots grounded.
  const ready=.11+.10*draw(id,cycle,181);
  const reachIn=(at+ready)/(reach+ready);
  const release=reachPhase(1-MathUtils.clamp(Math.min(reachIn,(dwell-at)/leave),0,1),id);
  // Close the fingers before the tool moves. A short proof impression
  // has a different rhythm from easing a micrometer onto the strip.
  const span=dwell-leave-reach;
  const u=MathUtils.clamp((at-reach)/span,0,1);
  const stroke=id===7?.31:id===5?.49:id===4?.44:.376;
  const down=repeat?.263:stroke+.039*draw(id,cycle,175);
  const up=repeat?.774:id===7?.47:.638+.065*draw(id,cycle,176);
  const verify=repeat?ease(u,.316,.489)-ease(u,.55,.709):0;
  const contact=ease(u,.046,down)-ease(u,up,id===7?.81:.953);
  const force=contact-(id===5?.28:id===2?.76:.44)*verify;
  const reading=ease(force,id===2?.946:id===4?.56:.35,1);
  const glance=(t:number)=>ease(t,reach+span*.07,reach+span*.48+.11)
    *(1-ease(t,dwell-leave*.95,dwell-leave*.36));
  const mark=ease(at,reach+span*.89,dwell-leave*.23);
  const locate=1-ease(at,reach*.38,reach+.06);
  return {release,locate,force,verify,reading,mark,stamped:u>=down&&mark<1,look:glance(at-.115),eyes:glance(at)};
}

// The instrument on the selected panel and the handle share the same
// analytical clock. Neither depends on which station gets updated first.
export function panelReading(id:4|5,time:number){
  const {visit}=assignment(id,time);
  const at=(time-visit.start)/visit.duration-visit.departure-visit.route.out.length;
  return assay(id,at,visit).reading;
}
export const panelX={4:-.37,5:.24};

export function inspection(parent:Object3D,id:Role){
  const [name,x,z,y,color]=jobs[id];
  const {job,out}=itinerary(id),stop=out.path(out.count);
  const pos=new Vector3(x,0,z).applyAxisAngle(vertical,stop.yaw);
  const station=group(parent,job.home[0]+stop.x+pos.x,1.033,job.home[1]+stop.z+pos.z);
  station.name=name;
  station.rotation.y=stop.yaw;
  const enamel=finish(color,.53,.39);
  const side=Math.sign(x),height=y-station.position.y;
  const slide=id===2||id===9;
  const range=slide?.061:id===7?.071:id===1?.042:.056;
  const moving=group(station);
  const plinth=group(station);
  const port=side*.103;
  const depth=id===4||id===7?.117:.123;
  const baseZ=id===5?.04:id===4?.097:.082;
  const length=id===5?.147:id===4?.219:.233;
  const width=id===5?.174:.249;
  box(plinth,width,.021,length,dark,0,.011,baseZ);
  box(plinth,width-.003,.006,length-.003,gold,0,.023,baseZ);
  box(plinth,width-.01,.015,length-.011,enamel,0,.033,baseZ);
  for(const a of [-1,1])for(const b of [-1,1])
    cylinder(plinth,.006,.003,brass,a*(width*.5-.014),.042,baseZ+b*(length*.5-.015),8);
  const dial=group(station);
  const needle=group(dial);
  const lamp=finish(0xd59030,.23,.26);
  if(id===1){
    dial.position.set(.047,height+.002,.17);
    dial.rotation.set(.19,Math.PI,0);
    cylinder(dial,.064,.043,enamel,0,0,0,32).rotation.x=Math.PI/2;
    cylinder(dial,.055,.005,pressureDial(true,'mm'),0,0,.022,32).rotation.x=Math.PI/2;
    ring(dial,.058,.005,gold,0,0,.024);
    cylinder(plinth,.011,height,brass,.05,height*.5,.176,12);
    needle.position.z=.026;
    box(needle,.003,.051,.002,dark,0,.015);
    cylinder(needle,.005,.004,brass,0,0,0,12).rotation.x=Math.PI/2;
  }else if(id===2){
    // Twin ceramic terminals stay low enough for the other operator
    // to withdraw her bracing hand at the far end of this table.
    dial.position.set(0,.154,.172);
    for(const k of [-1,1]){
      const x=.052*k;
      cylinder(plinth,.015,.075,dark,x,.106,.166,12);
      for(let j=0;j<3;j++)cylinder(plinth,.019,.008,paperStock,x,.112+.014*j,.166,16);
      cylinder(plinth,.011,.029,copper,x,.158,.166,12);
    }
    box(plinth,.129,.015,.035,brass,0,.174,.166);
    box(plinth,.064,.035,.031,dark,0,.183,.166);
    box(dial,.051,.019,.005,lamp,0,.03,-.023);
    lamp.emissive.setHex(0xfbbc56);
  }else if(id===4||id===5){
    const desk=views[job.desk],home=views[id];
    const focus=new Vector3(panelX[id],1.32,0).applyAxisAngle(vertical,desk.stationBearing)
      .add(desk.platform).sub(home.platform).applyAxisAngle(vertical,-home.stationBearing);
    dial.position.copy(focus).sub(station.position).applyAxisAngle(vertical,-stop.yaw);
  }
  const handle=group(moving,0,height,0);
  handle.name='Inspection grip '+id;
  const point=group(station,0,.061,depth);
  const proof=group(station);
  const pad=group(moving);
  if(id===5){
    cylinder(plinth,.042,.101,enamel,0,.091,0,24);
    cylinder(plinth,.014,height-.065,brass,0,.04+(height-.065)/2,0);
    cylinder(plinth,.052,.022,steel,0,.145,0,32);
    cylinder(plinth,.049,.004,gold,0,.157,0,32);
    for(let i=-9;i<=9;i++){
      const a=i*.142;
      box(plinth,.002,.001,i%3?.006:.012,dark,.041*Math.sin(a),.16,-.041*Math.cos(a)).rotation.y=-a;
    }
    cylinder(handle,.026,.109,dark,0,0,0,28);
    for(const sign of [-1,1])cylinder(handle,.029,.006,gold,0,.056*sign,0,24);
    box(handle,.042,.003,.004,steel,0,.06,0);
    cylinder(handle,.024,.016,enamel,0,.17-height,0,24);
    box(handle,.005,.005,.049,gold,0,.166-height,-.024);
    point.position.copy(handle.position);
  }else{
    cylinder(handle,.021,.165,dark,0,0,0,28).rotation.z=Math.PI/2;
    for(const sign of [-1,1])cylinder(handle,.024,.009,gold,.077*sign,0,0,20).rotation.z=Math.PI/2;
    cylinder(moving,.011,.041,brass,port*.91,height,0,12).rotation.z=Math.PI/2;
    if(slide){
      // A sliding jaw closes on the turned sample. On the winding bench
      // the same travel brings a contact shoe up against the copper coil.
      box(plinth,.026,.022,.205,steel,port,.053,.077);
      box(moving,.034,.031,.042,enamel,port,.072,0);
      cylinder(moving,.012,height-.072,brass,port,(height+.072)/2,0,12);
      const radius=id===9?.037:.027;
      const centre=.078+radius;
      cylinder(plinth,radius-.003,.14,id===9?gold:dark,0,.041+radius,centre,28).rotation.z=Math.PI/2;
      for(let j=-5;j<=5;j++){
        cylinder(plinth,radius,id===2?.009:.004,id===2?copper:brass,j*.012,.041+radius,centre,24).rotation.z=Math.PI/2;
      }
      box(plinth,.145,.05,.011,enamel,0,.041+radius,centre+radius+.0055);
      box(pad,.191,.044,.014,brass,.012*side,.041+radius,.010);
      point.position.set(0,.045+radius,.084);
      if(id===9){
        box(plinth,.029,.022,.204,gold,.102,.056,.076);
        box(pad,.03,.009,.021,steel,.092,.071,.008);
        for(let j=0;j<29;j++)box(plinth,j%5?.011:.022,.001,.001,dark,.102,.067,j*.006);
        box(pad,.023,.002,.003,gold,.092,.076,.008);
        dial.position.set(.099,.077,.068);
      }
    }else{
      const paper=id===7;
      const top=paper?.046:id===1?.056:.059;
      if(paper){
        // Feed the sealed ticket under the exit cover while the die is up.
        // Show the ink only when the die fully covers the impression.
        box(plinth,.238,.005,.101,paperStock,0,.0435,depth);
        box(plinth,.08,.019,.123,dark,-.132,.058,depth);
        box(plinth,.063,.006,.093,brass,-.132,.069,depth);
        for(const s of [-1,1])box(plinth,.058,.012,.011,brass,.085,.047,depth+.059*s);
        ring(proof,.033,.0017,ink,0,top+.001,depth).rotation.x=Math.PI/2;
        ring(proof,.028,.001,ink,0,top+.001,depth).rotation.x=Math.PI/2;
        for(let i=0;i<8;i++)box(proof,.046,.001,.002,ink,0,top+.001,depth).rotation.y=i*Math.PI/8;
        dial.position.set(-.073,.055,depth);
      }else if(id===1){
        cylinder(plinth,.057,.015,gold,0,.0485,depth,40);
        ring(plinth,.049,.002,brass,0,.056,depth).rotation.x=Math.PI/2;
        for(let j=0;j<16;j++){
          const a=j*Math.PI/8;
          box(plinth,.004,.002,.012,brass,.038*Math.sin(a),.056,.038*Math.cos(a)).rotation.y=a;
        }
      }else{
        box(plinth,.162,.018,.087,edge,0,.05,depth);
        for(let i=0;i<7;i++)box(plinth,.002,.001,.012,brass,.021*(i-3),.059,depth-.033);
      }
      // A post outboard of the fingers and the bridge *behind* their
      // extension arc leave room to uncurl on both sides of the bar.
      cylinder(plinth,.015,height-.016,steel,port,height/2+.033,depth,16);
      cylinder(moving,.02,.042,enamel,port,height,depth,16);
      box(moving,.017,.017,depth,gold,port,height,depth*.5);
      box(moving,.111,.019,.017,enamel,port*.5,height,depth);
      const base=top+range;
      cylinder(pad,.011,height-base,brass,0,(height+base)/2,depth,16);
      cylinder(pad,paper?.041:id===4?.012:.021,.016,dark,0,base+.008,depth,24);
      if(id===4){
        cylinder(pad,.022,.066,brass,0,base+.056,depth,24);
        for(let j=0;j<6;j++)cylinder(pad,.023,.003,dark,0,base+.03+j*.009,depth,18);
      }
    }
  }
  batchDetails(plinth,0);batchDetails(moving,0);batchDetails(handle,0);batchDetails(proof,0);
  const wrist=group(handle);
  wrist.name='Inspection wrist '+id;
  if(id===5){
    // Approach the vertical wheel from the outside of the shoulder,
    // then turn towards the thumb. Keep the palm over the forearm.
    wrist.rotation.y=-Math.PI/2+.442;
    wrist.rotateZ(palmPitch(1));
    wrist.translateX(-.082);
  }
  const sample=point.position.clone();
  return (walk:ServiceStep)=>{
    const data=assay(id,walk.bench.at,walk.task.visit);
    const {force,verify,reading,mark,stamped}=data;
    if(id===5)handle.rotation.y=.371*force-.07*verify;
    else if(slide)moving.position.z=range*force;
    else moving.position.y=-range*force;
    // Sight the handle on the braking step, then the contact point.
    // A second reading is only warranted once the jaw has closed.
    point.position.copy(sample).lerp(handle.position,data.locate);
    needle.rotation.z=1.65-1.96*reading;
    lamp.emissiveIntensity=.08+reading*1.35;
    proof.visible=id===7&&stamped;
    proof.position.x=-.133*mark;
    if(id===7)dial.position.x=-.081*mark;
    return {side,handle,wrist,point,dial,...data};
  };
}
