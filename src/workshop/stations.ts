import { flowReading, meterScale, pressureReading, readings } from './meter-scale';
import { benchSound } from './sound-events';
import { ManualDrive, onLine, pressureTime, runningTime } from './manual-drive';
import { fixedPanel } from './casework';
import { fitting } from './parts-index';
import { respond } from './interaction';
import { benchTimber, cutBoard } from './joinery';
import { bead, bend, casting, screw, trestle, turned, vise, weights } from './foundry';
import { governor as governorSpec } from './governor-motion';
import { governors } from './instrument-cases';
import { makeSteam, makeSteamTexture } from './steam';
import { draftingDesk, drawingPaper } from './drafting';
import { lampHalo } from './gallery';
import { dialGlass, dialHand, pressureDial } from './instrument';
import { Box3, Vector3, MathUtils, Sprite, PlaneGeometry, CylinderGeometry, Mesh, MeshBasicMaterial, PointLight, SpotLight, type Group, type Object3D } from 'three';
import { makeDrive } from './machines';
import { makeWorkSignBench } from './work-sign';
import { isTrade, makeBenchMechanism, type Machine } from './bench-mechanism';
import { batchDetails, batchRigid, box, brass, cylinder, dark, darkWood, edge, finish, green, group, place, ring, steel } from './parts';
import { machineClock, stationFocus } from './machine-clock';
import { equipStation } from './equipment';
import { toolFinishes } from './bench-tools';
import { views } from './views';
type Update = (time:number, focus:number, now:number) => void;
export type StationOptions = {
  clock?: ReturnType<typeof machineClock>;
  // Offline studies can attach their own instruments to the same drive.
  equip?: (station:Group, index:number, mechanism?:Machine) => Update | undefined;
};

// Width and depth in metres. The trimmed edge is the datum for each bed.
export const worktops=[
  [3.04,.98],[2.36,.957],[2.48,.989],[2.21,.94],[2.29,.95],
  [2.836,1.17],[2.25,.99],[2.23,.972],[1.96,.947],[2.23,.949],
];
export function makeStations(parent: Object3D, lite: boolean, options: StationOptions = {}) {
  const steam=makeSteamTexture();
  const paint = finish(0x697f73, .22, .58);
  const paper = drawingPaper();
  const finishes=toolFinishes();
  const stations: Array<(shaft:number,focus:number,now:number)=>void> = [];
  const clock = options.clock ?? machineClock();
  // One fill follows the lit bench. Its intensity reaches zero before
  // changing anchors, so a jump or a reverse seek cannot sweep the room.
  const fill = place(parent,new SpotLight(0xffd5a5,0,3.54,.99,.8,2));
  parent.add(fill.target);
  fill.castShadow=!lite;
  fill.shadow.camera.layers.set(2);
  fill.shadow.camera.near=.12;
  fill.shadow.camera.far=3.54;
  fill.shadow.mapSize.set(1536,1536);
  fill.shadow.normalBias=.0019;
  fill.shadow.bias=-.00024;
  fill.shadow.radius=1.6;
  fill.name='Reflected task light';
  const rim=lite?null:place(parent,new PointLight(0xa6cde5,0,3.55,2));
  if(rim)rim.name='Moving bench rim';
  let workBenchStation!: ReturnType<typeof makeWorkSignBench>;

  for (const [index, { platform, stationBearing }] of views.entries()) {
    const station = group(parent, platform.x, platform.y, platform.z);
    station.rotation.y = stationBearing;
    station.name = `station-${index + 1}`;
    const updates: Update[] = [];
    let mechanism: Machine | undefined;
    const lampGlow = new MeshBasicMaterial({ color: 0xffd88f });
    const [width,depth]=worktops[index];
    const offset=index===5?.025:index===7?depth/2-.404:.436-depth/2;
    const timber=benchTimber(index);
    const top = .96;
    const slab=cutBoard(casting(station,width,.145,depth,.016,timber,0,top,offset),index,true);
    const sound=benchSound(station);
    sound.screens.push(new Box3().setFromCenterAndSize(slab.position,new Vector3(width,.145,depth)));
    slab.name='Worktop '+index;
    const lip=offset+depth/2;
    const binding=finish([0x674d31,0x8a5828,0x9c6240,0x385755,0x494137,0x775135,
      0x656958,0x403536,0x7e663d,0x35464b][index],.59,.39);
    const thickness=index===4?.091:index===7?.042:.058;
    casting(station,width-.022,thickness,.024,.005,binding,0,.948,lip+.006);
    for(const sign of [-1,1]){
      casting(station,.036,.142,depth-.012,.006,binding,sign*(width/2-.014),.958,offset);
      if(!lite){
        for(const dx of [.065,.133,.207]){
          cylinder(station,.011,.011,brass,sign*(width/2-dx),.948,lip+.022,10).rotation.x=Math.PI/2;
        }
        box(station,.204,.006,.022,brass,sign*(width/2-.119),.995,lip+.004);
      }
    }
    for (const sign of [-1, 1]) {
      trestle(station,sign*(width/2-.18),lite);
    }
    box(station, width - .24, .12, .057, darkWood, 0, .824, lip-.037);
    box(station, width - .24, .045, .045, brass, 0, .838, lip+.001);
    if (!lite) {
      for (const sign of [-1, 1]) {
        const x=sign*(width/2-.15);
        cylinder(station,.047,.009,steel,x,1.034,.33,18);
        cylinder(station,.037,.021,edge,x,1.047,.33,6);
      }
    }

    // Keep the load-bearing structure out of the removable pieces, even
    // when a lip and a machine fitting share the same batched brass mesh.
    for(const part of station.children)fitting('support',part);
    if (index === 0) {
      updates.push(makeDrive(station));
    } else if (index === 5) {
      updates.push(vise(station,lite));
      workBenchStation = makeWorkSignBench(station, timber);
      const key = place(station, new SpotLight(0xffd196, 2, 2.4, .80, .76, 2), -1.13, 2.06, -.38);
      key.name = 'Work bench · warm key';
      key.shadow.camera.layers.set(2);
      place(station, key.target, -1.32, 1.24, .24);
      key.castShadow = !lite;
      key.shadow.mapSize.set(1536,1536);
      key.shadow.camera.near = .1;
      key.shadow.camera.far = 2.4;
      key.shadow.normalBias = .0012;
      key.shadow.bias = -.00035;
      key.shadow.radius = 2;
      const rim=place(station, new PointLight(0x76ceff, 2.45, 2.35, 2), -2.25, 2.04, -.17);
      rim.name = 'Work bench · cool rim';
      updates.push((_,focus)=>{
        key.intensity=.36+(lite?2.6:2.49)*focus;
        rim.intensity=.38+2.42*focus;
      });
      const shade = finish(0x665144, .45, .42);
      cylinder(station, .027, 1.21, steel, -.97, 1.64, -.45, 12);
      box(station, .21, .044, .11, brass, -1.05, 2.20, -.45);
      place(station, new Mesh(new CylinderGeometry(.061,.146,.11,28),shade),-1.13,2.164,-.45);
      ring(station,.143,.009,brass,-1.13,2.11,-.45).rotation.x=Math.PI/2;
      place(station,new Sprite(lampHalo()),-1.13,2.08,-.39).scale.setScalar(.58);
      cylinder(station, .102, .013, lampGlow, -1.13, 2.105, -.45, 20);
    } else {
      const cabinet = group(station, -.45, 0, -.024);
      const carcass=group(cabinet);
      casting(carcass,.62,.75,.61,.005,steel,0,.433);
      casting(carcass,.594,.058,.574,.004,dark,0,.029);
      for(const sign of [-1,1])box(carcass,.022,.741,.02,paint,.294*sign,.433,.315);
      fitting('support',carcass);
      for (const [j,y] of [.22,.43,.64].entries())
        fixedPanel(cabinet,'Sliding parts drawer',null,0,y,.305,.549,.158,j?paint:dark,index*3+j);
      batchRigid(cabinet);
      if (isTrade(index)) {
        mechanism = makeBenchMechanism(station,index,lite,clock,!!options.equip);
        const {animate,lamp}=mechanism;
        updates.push(animate,(_,focus)=>lamp(focus));
        const side=index===2 || index===4?-1:1;
        const stack=group(station,(width/2-.099)*side,1.033,index===7?-.31:-.412);
        cylinder(stack,.051,.623,paint,0,.313,0,12);
        cylinder(stack,.037,.245,brass,0,.722,0,12);
        for(const h of [.045,.56,.618,.835])cylinder(stack,.067,.036,brass,0,h,0,12);
        batchDetails(stack,0);
        fitting('support',stack);
        const vent=group(stack,0,.858);
        vent.rotation.y=side*1.45;
        vent.scale.setScalar(index===4?.68:.46);
        const plume=makeSteam(vent,steam,lite,index*.123,Math.max(.46,1.95/mechanism.period),1,mechanism.exhaust);
        updates.push(plume);
      } else if (index === 3 || index === 6) {
        // #stack compares three calibrated rotameters. #security shows
        // inlet flow, differential head and downstream flow past the valve.
        const ranges=index===3?Array(3).fill(meterScale.capacity):[30,600,30];
        const bank=readings(station);
        const centres=[-.37,-.065,.24];
        const dialHeight=(i:number)=>index===6?(i===1?1.448:1.308):1.32;
        const marks=index===3?['F · I','F · II','F · III']:['IN','ΔP','OUT'];
        draftingDesk(station,paper,index===3?-.054:-.154);
        const moulding = group(station);
        // Cast feet and capillaries carry the panel above the drawing.
        for(const x of [-.51,.51]){
          casting(moulding,.194,.028,.204,.008,steel,x,1.0465,-.177);
          cylinder(moulding,.053,.106,brass,x,1.096,-.177,12);
        }
        for(const y of [1.142,1.498]) {
          casting(moulding,1.268,.024,.262,.007,paint,0,y,-.18);
          casting(moulding,1.272,.005,.265,.0018,brass,0,y+.012,-.18);
        }
        for(const x of [-.592,.587]) {
          casting(moulding,.027,.364,.02,.004,brass,x,1.32,-.054);
          for(const y of [1.17,1.47])screw(moulding,x,y,-.043,.008,3.7*x+y);
        }
        if(index===6){
          // The raised, independently seated differential cell gives the
          // pressure case a stepped outline, even without lettering.
          const y=dialHeight(1),x=centres[1];
          turned(moulding,[[0,-.14],[.114,-.14],[.133,-.128],[.139,-.11],[.139,-.015],
            [.134,-.008],[.128,0],[0,0]],dark,x,y,-.044,52).rotation.x=Math.PI/2;
          ring(moulding,.128,.006,brass,x,y,-.045);
          for(const side of [-1,1])casting(moulding,.033,.128,.033,.005,steel,x+.119*side,y-.063,-.062);
        }
        for(const [i,x] of centres.entries()) {
          const y=dialHeight(i);
          for(let j=0;j<8;j++) {
            const a=j*Math.PI/4;
            cylinder(moulding,.005,.007,brass,x+.103*Math.sin(a),y+.103*Math.cos(a),-.004,8).rotation.x=Math.PI/2;
          }
          ring(moulding,.087,.002,edge,x,y,-.003);
        }
        // Countersunk corners, an inner sealing strip and rolled edges.
        // Leave the original sweep, centres and bearing depth of each hand.
        if(!lite){
          for(const x of [-.522,.4])for(const y of [1.2,1.44])
            screw(moulding,x,y,-.034,.0066,x*19.+y*11.);
          for(const y of [1.195,1.445])casting(moulding,.865,.0034,.002,.00083,
            edge,-.061,y,-.034);
          for(const x of [-.218,.087]){
            for(const y of [1.23,1.41])
              screw(moulding,x,y,-.034,.0054,x*17.+y*18.);
          }
        }
        batchDetails(moulding,0);
        casting(station,1.24,.39,.24,.011,dark,0,1.32,-.18);
        sound.screens.push(new Box3().setFromCenterAndSize(new Vector3(0,1.32,-.18),new Vector3(1.24,.39,.24)));
        casting(station,.98,.295,.022,.006,brass,-.061,1.32,-.052);
        casting(station,.955,.27,.023,.005,green,-.061,1.32,-.046);
        for (const [i,x] of centres.entries()) {
          const ivory=pressureDial(true,index===6&&i===1?'Pa':'L/min',ranges[i],marks[i],
            index===3?[.61,.39,.25][i]:[.63,.42,.52][i]);
          const dial = group(station,x,dialHeight(i),-.025);
          dial.name='Instrument · '+marks[i];
          turned(dial,[[0,-.0155],[.104,-.0155],[.108,-.013],[.109,-.01],
            [.109,.008],[.107,.014],[.104,.0155],[0,.0155]],dark).rotation.x=Math.PI/2;
          if(!lite){
            bead(dial,.107,.00165,brass,0,.012,0,64);
            bead(dial,.101,.0019,edge,0,.016,0,64);
          }
          cylinder(dial,.091,.008,ivory,0,0,.016).rotation.x = Math.PI/2;
          ring(dial,.095,.009,brass,0,0,.021);
          const role=index===3?4:5;
          const pointer=group(dial,0,0,.024);
          dialHand(pointer,.091);
          dialGlass(dial,.087,.031);
          pointer.name=i===(index===3?0:2)?'Test reading '+role:'Line pressure '+i;
          if(index===6)sound.meters.push({node:pointer});
          const check=respond(pointer,.119);
          const stop=meterScale.sweep*.5;
          const dialDrive=new ManualDrive('spring',stop).bind(pointer).bind(dial);
          updates.push((t,focus)=>{
            const data=station.userData,q=data.litresPerMinute??0;
            const valve=data.isolator??.93;
            const reading=index===3?flowReading(q,i):pressureReading(i,q,data.pumpHeadPa??0,valve);
            pointer.userData.reading=reading;
            const frac=Math.max(0,Math.min(1,reading/ranges[i]));
            // A spring test deflects the paired readouts together. Natural
            // pulsation already comes from the measured pump stroke.
            const angle=MathUtils.clamp((.5-frac)*meterScale.sweep-.046*check.value,-stop,stop);
            pointer.rotation.z=MathUtils.clamp(dialDrive.read(angle),-stop,stop);
            bank[i]=ranges[i]*Math.max(0,Math.min(1,.5-pointer.rotation.z/meterScale.sweep));
            ivory.emissiveIntensity=.08+.39*focus;
          });

          batchDetails(dial,0);
        }
        const bezel=group(station,.47,1.34,-.062);
        casting(bezel,.099,.321,.019,.008,steel);
        for (const [i,y] of [-.10,0,.09].entries()){
          turned(bezel,[[0,.0055],[.037,.0055],[.039,.009],[.039,.027],
            [.038,.029],[.036,.03],[.036,.037],[.034,.0425],[0,.0425]],brass,0,y,0,lite?36:44).rotation.x=Math.PI/2;
          if(!lite)bead(bezel,.034,.00175,edge,0,y,.04,44);
          cylinder(bezel,.031,.011,dark,0,y,.044,28).rotation.x=Math.PI/2;
          const lens=finish([0x52241a,0x275659,0x745225][i],.14,.195);
          lens.userData.liveFinish=true;
          const hood=finish([0xa03c24,0x377b7f,0xcb8331][i],.04,.124);
          hood.transparent=true;hood.opacity=.39;hood.depthWrite=false;
          turned(bezel,[[.027,.049],[.028,.054],[.026,.062],[.019,.068],[.008,.071],[0,.0714]],hood,0,y,0,36).rotation.x=Math.PI/2;
          lens.emissive.setHex([0xd1421d,0x3e9a94,0xffac49][i]);
          turned(bezel,[[.025,.046],[.025,.056],[.02,.06],[.01,.063],[0,.064]],lens,0,y,0,lite?28:36).rotation.x=Math.PI/2;
          updates.push((t,focus)=>{
            const running=Math.min(1,station.userData.pumpFlow??1);
            const active=i===0?1-running:i===(index===3?1:2)?running:.18*running;
            lens.emissiveIntensity=.062+active*(.68+.59*focus+.054*Math.sin(t*5.74+i));
          });
        }
        batchRigid(bezel);
      } else {
        updates.push(governors(station));
        casting(station,.774,.016,.52,.005,green,-.22,1.041,.059);
        weights(station,paint,lite);
        const engraving=place(station,new Mesh(new PlaneGeometry(.739,.456),paper),-.22,1.0495,.067);
        engraving.rotation.x=-Math.PI/2;
      }
      if (!isTrade(index)) {
        const pole=index===6?-.72:index===8?.922:.72;
        const shade=pole-Math.sign(pole)*.192;
        const hood=group(station,shade,1.75,-.25);
        const x=pole-shade;
        cylinder(hood,.023,.70,steel,x,-.367,-.03,12);
        for(const y of [-.664,-.113])cylinder(hood,.032,.054,brass,x,y,-.03,16);
        casting(hood,.481,.072,.237,.024,dark);
        casting(hood,.487,.012,.245,.006,brass,0,-.032);
        casting(hood,.432,.018,.181,.009,lampGlow,0,-.043,.005);
        if(!lite){
          casting(hood,.362,.033,.104,.016,steel,0,.04);
          for(let j=-4;j<=4;j++)casting(hood,.016,.009,.071,.004,dark,j*.032,.058);
          for(const s of [-1,1]){
            screw(hood,.215*s,.001,.119,.007,.39*s);
            casting(hood,.019,.052,.23,.009,steel,s*.186,.012);
          }
          bend(hood,[[x,-.154,-.03],[x,-.137,-.127],[x,-.014,-.156],[x*.74,.018,-.111]],.008,brass,14);
        }
        batchRigid(hood);
      }
    }
    if ([0, 3, 5, 6, 8].includes(index)) {
      const lamp = new PointLight(index===3?0x9fe5ef:0xffc68a,1, index===0?4.65:2.86, 2);
      lamp.name='Bench light '+index;
      if(index===0)place(station,lamp,-.18,2.49,.806);
      else if(index===5)place(station,lamp,.34,2.12,1.31);
      else {
        const pole=index===6?-.72:index===8?.922:.72;
        place(station,lamp,pole-Math.sign(pole)*.192,1.635,-.209);
      }
      const power=index===0?5.21:index===5?1.17:index===8?.62:.315;
      updates.push((_,focus)=>{lamp.intensity=power*(.16+.94*focus)});
    }
    const equipment = options.equip
      ? options.equip(station,index,mechanism)
      : equipStation(station,index,lite,paper,finishes);
    // Read the isolator before sampling the differential, and the flow
    // panel before its bobbins. Both instruments respond in the same pose.
    if(equipment){
      if(index===6)updates.unshift(equipment);
      else updates.push(equipment);
    }
    const governor=station.getObjectByName('Governor · rotating weights');
    const boost=governor?respond(governor,.306,0,-.213):null;
    const regulator=governor?new ManualDrive().bind(governor,1,'y'):null;
    const drum=station.getObjectByName('Recorder · paper');
    if(drum)regulator?.bind(drum,1/governorSpec.gear,'y');
    const aim=group(station, index===5?-1.27:index===9?-.81:index===2||index===4||index===6?.69:index===1||index===7||index===3?-.79:-.48,
      index===5?1.89:2.27,index===5?.82:index===7?.69:1.155);
    const target=group(station,index===5?-1.42:0,1.36,-.047);
    const rear=group(station,index===5?-.49:aim.position.x>0?-.914:.928,index===8?1.95:2.37,-.678);
    stations.push((shaft,focus,now)=>{
      const time=onLine(station)?runningTime(station,shaft+(station.userData.shaftOffset??0)):now;
      station.userData.focus=focus;
      if(focus>0){
        aim.getWorldPosition(fill.position);
        target.getWorldPosition(fill.target.position);
        fill.color.setHex(index===3||index===6?0xffdda8:index===2||index===4?0xb3d4ff:0xffd2a0);
        const intensity=[3.04,3.19,3.94,3.82,3.28,1.46,3.79,2.51,3.42,3.65][index];
        fill.intensity=focus*intensity;
        fill.shadow.needsUpdate=true;
        if(rim){
          rear.getWorldPosition(rim.position);
          rim.intensity=focus*[3.29,1.98,2.38,1.96,2.47,1.86,2.2,1.92,1.73,2.01][index];
        }
      }
      lampGlow.color.setHex(0xffda92).multiplyScalar(.36+.92*focus);
      // Recorder and governor run on one shaft, including on hover.
      const rate=governorSpec.shaftRate;
      const local=regulator && boost ? regulator.read(rate*(time+boost.advance*.83))/rate
        : pressureTime(station,time);
      if(regulator)station.userData.machinePhase=local*rate/(Math.PI*2);
      for(const update of updates)update(local,focus,now);
    });
    batchDetails(station,0);
    if (!lite) station.traverse((object) => {
      if (!(object instanceof Mesh) || object.material instanceof MeshBasicMaterial) return;
      object.castShadow = !object.material.transparent;
      object.receiveShadow = true;
      if(object.castShadow)object.layers.enable(2);
    });
  }

  return {
    animateStations(time:number, position:number, ready:number, now=time) {
      fill.intensity=0;
      if(rim)rim.intensity=0;
      for(let i=0;i<stations.length;i++)stations[i](time,ready*stationFocus(position,i),now);
    },
    workBenchStation,
  };
}
