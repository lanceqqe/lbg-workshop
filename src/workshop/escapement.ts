import { type Object3D } from 'three';
import { gear,meshPhase } from './machines';
import { batchDetails, box, brass, cylinder, dark, edge, finish, group, ring, steel } from './parts';

// A working inset in the Work placard. Counter-scale the dial to keep it circular
// on the physical plate, including the more compact portrait layout.
export function makeEscapement(parent: Object3D) {
  const dial = group(parent,.253,0,.079);
  dial.name = 'Work · escapement';
  const gold = finish(0xe1af62,.58,.37);
  cylinder(dial,1,.024,dark).rotation.x = Math.PI/2;
  ring(dial,.984,.038,brass,0,0,.041);
  ring(dial,.927,.009,gold,0,0,.054);
  ring(dial,.797,.013,steel,0,0,.043);
  for (let i=0;i<60;i++) {
    const a=i*Math.PI/30;
    box(dial,i%5 ? .045 : .097,i%5 ? .009 : .021,.009,gold,.864*Math.cos(a),.864*Math.sin(a),.05).rotation.z=a;
  }
  for (const side of [-1,1]) cylinder(dial,.048,.04,edge,side*.962,0,.072,8).rotation.x=Math.PI/2;
  batchDetails(dial,0);
  const train = group(dial,0,0,.026);
  const pitch=Math.hypot(.577,.411)/(23+14);
  const large = gear(train,-.22,-.139,23*pitch,23,brass);
  const small = gear(train,.357,.272,14*pitch,14,gold);
  const pointer = group(dial,0,0,.205);
  box(pointer,.027,1.06,.02,gold,0,.245);
  cylinder(pointer,.071,.034,steel,0,0,.022,16).rotation.x=Math.PI/2;
  cylinder(pointer,.039,.042,gold,0,0,.034,8).rotation.x=Math.PI/2;
  return (time:number,active:number) => {
    const scale = Math.min(.146*parent.scale.x,.337*parent.scale.y);
    dial.scale.set(scale / parent.scale.x, scale / parent.scale.y, scale*.58);
    const angle = time*.36+active*.74;
    large.rotation.z=angle;
    small.rotation.z=meshPhase(angle,23,14,.577,.411);
    pointer.rotation.z=-.6-.47*Math.sin(time*1.05)-active*1.35;
  };
}
