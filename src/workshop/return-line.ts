import { airCylinder } from './sight-glass';
import { MathUtils, Mesh, type Object3D } from 'three';
import { type ManualDrive } from './manual-drive';
import { batchRigid, box, brass, cylinder, dark, finish, group, ring, steel } from './parts';
import { bend, casting, screw, turned } from './foundry';
import { returnLine } from './views';

// The pressure governor occupies the free bay between two of the tower's
// banks, immediately behind the last lathe. The vertical tube has a
// 270 mm bore for the two 210 mm shoulders of the machined spindle.
export function makeReceiver(machine:Object3D,line:ManualDrive,lite:boolean) {
  const support=group(machine);
  support.rotation.y=returnLine.bearing;
  const tower=group(support,0,0,returnLine.radius/1.48);
  tower.scale.set(1/1.48,1/1.54,1/1.48);
  tower.name='Return · pressure governor';
  const housing=group(tower);
  const gold=finish(0xdeae6f,.87,.29),iron=finish(0x304945,.61,.52);
  const sight=airCylinder(.147,1.49,.83);
  const lamp=finish(0xcb8440,.23,.26);
  lamp.emissive.setHex(0xff9f40);
  turned(housing,[[.169,.144],[.197,.209],[.179,.313],[.161,.355],
    [.149,1.51],[.176,1.57],[.176,1.667],[.153,1.716]],iron,0,0,0,48);
  cylinder(housing,.147,1.49,sight,0,2.43,0,48).renderOrder=1;
  for(const [i,h] of [.35,1.18,1.56,1.705,2.03,2.331,3.027,3.14].entries()){
    const pad=i===3||i===5||i===6;
    ring(housing,.15,pad?.021:.012,i%2?gold:brass,0,h).rotation.x=Math.PI/2;
    if(pad)ring(housing,.147,.009,steel,0,h+.029).rotation.x=Math.PI/2;
  }
  for(const sign of [-1,1]){
    cylinder(housing,.016,1.49,brass,.163*sign,2.429,-.006);
    cylinder(housing,.013,1.49,steel,.108*sign,2.429,-.125);
    casting(housing,.031,1.28,.021,.005,iron,sign*.138,2.44,-.086);
    for(const h of [1.73,2.332,3.04]){
      casting(housing,.065,.052,.054,.007,iron,.161*sign,h);
      if(!lite)screw(housing,.16*sign,h,.029,.012,sign*h);
    }
  }
  cylinder(housing,.179,.104,iron,0,3.213);
  cylinder(housing,.182,.029,lamp,0,3.196);
  // A short return loop runs down the outboard side of the gear train.
  // Long radial braces here would pass through the swept teeth of all
  // three gears. Two saddles tie the receiver to its own floor riser.
  casting(housing,.46,.104,.643,.022,iron,0,.05,-.102);
  cylinder(housing,.21,.072,steel,0,.128);
  const rear=-.374;
  bend(housing,[[0,3.245,0],[0,3.375,0],[0,3.461,-.064],[0,3.485,-.188],
    [0,3.461,-.31],[0,3.375,rear],[0,3.218,rear]],.068,iron,48);
  cylinder(housing,.068,3.14,iron,0,1.661,rear);
  for(const h of [.141,.245,1.137,1.296,3.161,3.275])
    cylinder(housing,.087,.04,gold,0,h,rear,32);
  for(const h of [1.216,3.241]){
    casting(housing,.135,.108,.274,.017,steel,0,h,-.246);
    casting(housing,.121,.014,.195,.004,gold,0,h+.054,-.244);
  }
  if(!lite)for(let k=0;k<23;k++){
    const y=1.77+k*.053;
    box(housing,k%5?.016:.031,.003,.006,gold,-.136,y,.068);
  }
  batchRigid(housing);
  const sleeve=group(tower,0,2.69,0);
  sleeve.name='Return · governor spindle';
  // The lower socket is also the elevator. Two independent pistons
  // would pass through the blank as it rises through the glass.
  const lift=group(sleeve);
  lift.name='Return · lifting collar';
  const cap=group(sleeve);
  for(const s of [-1,1]){
    const support=s<0?lift:cap;
    cylinder(support,.086,.041,steel,0,s*.331,0,32);
    cylinder(support,.079,.047,dark,0,s*.359,0,32);
    for(let i=0;i<6;i++)cylinder(support,.009,.009,gold,.061*Math.sin(i*Math.PI/3),s*.311,.061*Math.cos(i*Math.PI/3),8);
  }
  ring(lift,.081,.004,brass,0,-.35).rotation.x=Math.PI/2;
  batchRigid(cap);batchRigid(lift);
  line.bind(sleeve,-2.62,'y');
  const part=group(sleeve);
  part.name='Return · delivered stock';
  return (angle:number)=>{
    sleeve.rotation.y=-angle*2.62;
    const travel=machine.userData.delivery??0;
    lift.position.y=part.position.y=-1.405*(1-travel);
    const seated=MathUtils.smootherstep(travel,.88,1);
    lamp.emissiveIntensity=.08+MathUtils.smootherstep(travel,0,.18)*(2.16-1.01*seated);
  };
}

// The blank changes topology during the cut. Snapshot its final ring
// positions, normals and stamped ends only after it has left the chuck.
export function handOff(source:Mesh,carrier:Object3D){
  const piece=source.clone();
  piece.name='Installed · brass spool';
  piece.position.set(0,0,0);
  piece.rotation.set(0,0,0);
  piece.geometry=source.geometry.clone();
  piece.geometry.computeBoundingSphere();
  piece.visible=true;
  const prior=carrier.children[0] as Mesh|undefined;
  if(prior){
    prior.geometry.dispose();
    prior.removeFromParent();
  }
  carrier.add(piece);
  return piece;
}
