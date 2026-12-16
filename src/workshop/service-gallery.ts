import { fixedPanel, folio, storeIndex, toolCase } from './casework';
import { cutBoard } from './joinery';
import { casting } from './foundry';
import { fitting, mount, type Mount } from './parts-index';
import { panelBay } from './interlock';
import { runningTime } from './manual-drive';
import { toolFinishes, toolRack } from './bench-tools';
import { galleryPump, instrumentCases } from './instrument-cases';
import { utilityBays } from './utility-bays';
import { makeSteam, makeSteamTexture, releaseValve } from './steam';
import { Mesh, TorusGeometry, type Object3D } from 'three';
import { batchRigid, box, brass, cylinder, dark, darkWood, finish, group, place, steel, wood } from './parts';
import { radial, towerRadius } from './views';

// Store bays occupy the outermost half metre, behind the camera path.
export function serviceGallery(parent:Object3D,lite:boolean) {
  const patina=finish(0x36514d,.44,.56), copper=finish(0xa9643b,.63,.41);
  const vellum=finish(0xdec398,.04,.87), shadow=finish(0x151b1c,.14,.81);
  const index=storeIndex();
  const bindings=[finish(0x873c28,.06,.66),finish(0x244b51,.08,.73),finish(0x875831,.07,.74),
    finish(0x374965,.06,.68),finish(0x4d5533,.05,.67),finish(0x632933,.09,.7)];
  const vitrine=instrumentCases(lite);
  const bays=utilityBays(lite,copper,patina);
  const tools=toolFinishes();
  const steam=makeSteamTexture(), vents:Array<(t:number)=>void>=[];
  const pumps:Array<(t:number)=>void>=[];
  const sectors=Array.from({length:7},()=>group(parent));
  for(let i=0;i<28;i++){
    const angle=(i+.5)*Math.PI/14, p=radial(angle,towerRadius-.37,1.92);
    const bay=group(sectors[Math.floor(i/4)],p.x,p.y,p.z);
    bay.rotation.y=angle+Math.PI;
    // Adjacent tangents meet on the pier axis, with a sleeve across the mitre.
    for(const x of [-1.08,1.08]){
      box(bay,.085,.44,.065,steel,x,1.82,-.28);
      for(const y of [1.77,1.93]) box(bay,.066,.052,.42,steel,x,y-.065,-.07);
    }
    for(const y of [1.77,1.93]){
      cylinder(bay,y>1.8?.047:.071,2*(towerRadius-.49)*Math.tan(Math.PI/28),copper,0,y,.12,12).rotation.z=Math.PI/2;
      cylinder(bay,.089,.14,copper,(towerRadius-.49)*Math.tan(Math.PI/28),y,.12,12).rotation.z=Math.PI/2;
      for(const x of [-1.08,1.08]) cylinder(bay,.09,.075,brass,x,y,.12,12).rotation.z=Math.PI/2;
    }
    if(i===panelBay)continue;
    if(i%4===1){
      const chimney=group(bay,.68,2.13,.14);
      cylinder(chimney,.056,.40,copper,0,-.20,0,10);
      cylinder(chimney,.093,.07,brass,0,-.015,0,10);
      // Keep the live particles outside the rigid geometry batches.
      const outlet=group(parent);
      chimney.getWorldPosition(outlet.position);
      outlet.rotation.y=angle;
      outlet.scale.setScalar(.76);
      vents.push(makeSteam(outlet,steam,lite,i/28,.37,lite?1:.64));
      const risers:Mount[]=[];
      for(let j=-2;j<=2;j++){
        const x=j*.34;
        const riser=mount('Gallery · riser',null,cylinder(bay,.101,1.72,copper,x,.90,.14,12));
        riser.handling='fixed';
        risers.push(riser);
        cylinder(bay,.128,.083,brass,x,1.694,.14,12);
        cylinder(bay,.143,.095,steel,x,.048,.14,12);
        for(const y of [.18,1.48,1.64]) cylinder(bay,.131,.066,steel,x,y,.14,12);
        for(const sleeve of bay.children.slice(-5))mount('Gallery · pipe sleeve',riser,sleeve).handling='fixed';
      }
      for(const x of [-.34,.34]){
        cylinder(bay,.056,.25,brass,x,.96,.27,12).rotation.x=Math.PI/2;
        place(bay,new Mesh(new TorusGeometry(.186,.024,6,lite?24:32),patina),x,.96,.404);
        for(let j=0;j<3;j++)box(bay,.377,.022,.032,patina,x,.96,.403).rotation.z=j*Math.PI/3;
        mount('Gallery · stop wheel',risers[x<0?1:3],...bay.children.slice(-5)).handling='fixed';
      }
      continue;
    }
    if([6,15,20,27].includes(i)){
      // Separate roots keep each working rotor out of the static batches.
      const mount=group(parent,p.x,p.y,p.z);
      mount.rotation.y=angle+Math.PI;
      mount.name='Gallery drive · extractor '+i;
      pumps.push(bays.ventilator(mount,i));
      continue;
    }
    if([0,11,19].includes(i)){bays.condenser(bay,i);continue;}
    if([2,14,22].includes(i)){bays.chart(bay,i);continue;}
    if([4,16,24].includes(i)){bays.switchboard(bay,i);continue;}
    // Leave a service recess between the valve bank and the next store.
    if(i%4===2) {
      // A wall-mounted set of keys next to the valve bank. Leave the floor
      // and the adjacent service opening entirely clear.
      if(!lite){
        for(const x of [-.79,.79]){
          const rack=toolRack(bay,tools,x,.734,-.262,lite);
          rack.scale.setScalar(1.67);
          for(const y of [.68,1.405])box(bay,.871,.035,.194,brass,x,y,-.235);
        }
      }
      continue;
    }
    if(i%4===0 || i%7===3){
      const casework=vitrine(bay,i,2);
      casework.position.y=.145;
      box(bay,2.28,.145,.435,darkWood,0,.072,.132);
      continue;
    }
    const shelves=i%3!==0;
    box(bay,2.27,1.48,.25,shadow,0,.79,-.011);
    casting(bay,2.32,.0395,.448,.003,darkWood,0,.01975,.084);
    for(const x of [-1.12,0,1.12])cutBoard(casting(bay,.073,1.496,.43,.002,darkWood,x,.7875,.07),17*i+x);
    const shelvesByRow:Mount[]=[];
    for(const y of [.085,.76,1.49]) {
      cutBoard(casting(bay,2.36,.091,.48,.0027,wood,0,y,.09),13*i+y);
      box(bay,2.31,.015,.025,brass,0,y+.026,.337);
      const shelf=mount('Store · shelf',null,...bay.children.slice(-2));
      shelf.shelf=true;
      shelvesByRow.push(shelf);
    }
    for(let j=0;j<4;j++){
      const x=(j-1.5)*.56;
      const series=(i+j)%3;
      let under=shelvesByRow[0];
      for(let k=0;k<(shelves?2:4);k++){
        if(k===2)under=shelvesByRow[1];
        const y=(k>=2?.8055:.1305)+.144+.288*(k%2);
        const unit=toolCase(bay,x,y,series?patina:darkWood,lite,index,series,j*2+k);
        under=mount({name:'Store · case',acoustic:'case'},under,unit);
        under.handling='carry';
      }
      if(!shelves)continue;
      for(let n=0;n<(lite?3:5);n++){
        const h=.32+.21*(.5+.5*Math.sin(i*7+j*5+n*14));
        const dx=x+(n-(lite?1:2))*.091;
        const book=folio(bay,dx,.8055,h,bindings[(i+j*3+n*5)%bindings.length],vellum,i*17+j*5+n,lite,index,series,j*2+n%2);
        mount({name:'Store · book',acoustic:'book'},shelvesByRow[1],book).handling='carry';
      }
    }
  }
  // Additional freestanding instrument banks on the far side of the upper walk.
  for(const [i,degrees] of [32,55,78,101,124,166,191,215,42,69,98,125].entries()){
    const angle=degrees*Math.PI/180;
    const p=i<8?radial(angle,10.99,1.92):radial(angle,8.19,1.24);
    const stand=group(sectors[Math.floor(degrees/360*7)],p.x,p.y,p.z);
    stand.rotation.y=angle+Math.PI;
    const foot=box(stand,2.31,.49,.49,darkWood,0,.245,.138);
    const pedestal=mount('Gallery · pedestal',null,foot);
    pedestal.shelf=true;
    const beadwork=group(stand);
    for(const [y,h] of [[.029,.058],[.461,.058]])
      casting(beadwork,2.346,h,.524,.003,darkWood,0,y,.138);
    for(const x of [-1.127,-.563,0,.563,1.127])box(beadwork,.023,.375,.023,brass,x,.245,.3945);
    mount('Gallery · trim',pedestal,beadwork).handling='fixed';
    for(let n=0;n<4;n++){
      const x=(n-1.5)*.563;
      fixedPanel(stand,'Gallery · cabinet front',pedestal,x,.245,.383,.522,.351,patina,i*4+n);
    }
    const upper=group(stand,0,.49,.032);
    if([1,6,9].includes(i))bays.switchboard(upper,i,pedestal);
    else if([3,10].includes(i))bays.chart(upper,i,pedestal);
    else if([0,4,11].includes(i))bays.condenser(upper,i,pedestal);
    else vitrine(stand,i+1,i%3===0?2:3,pedestal).position.y=.521;
    if(i>=8)stand.scale.setScalar(.86);
  }
  for(const [i,degrees] of [55,83,112,164].entries()){
    const angle=degrees*Math.PI/180;
    const p=radial(angle,8.10,1.24);
    const mount=group(parent,p.x,p.y,p.z);
    mount.rotation.y=angle+Math.PI;
    mount.name='Gallery drive '+i;
    const pump=galleryPump(mount,lite);
    const riser=group(mount,.52,0,-.196);
    cylinder(riser,.049,1.937,copper,0,.97,0,12);
    for(const h of [.23,1.54,1.89])cylinder(riser,.079,.075,brass,0,h,0,10);
    batchRigid(riser);
    fitting('support',riser);
    const vent=group(riser,0,1.94);
    vent.scale.setScalar(.54);
    vents.push(makeSteam(vent,steam,lite,i*.17,.61,lite?1:.59,t=>
      Math.min(1,mount.userData.pumpSpeed??1)*releaseValve(t,i*3.06,10.6+2.7*Math.cos(i*2.55))));
    pumps.push(time=>pump(runningTime(mount,time)+i*1.72));
  }
  for(const sector of sectors){sector.name='Pattern stores and steam manifold';batchRigid(sector);}
  return (time:number)=>{for(const vent of vents)vent(time);for(const pump of pumps)pump(time);};
}
