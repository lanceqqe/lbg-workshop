import { bend } from './foundry';
import { glassWear } from './glass-wear';
import { opticalBezel } from './engraving';
import { textureMaterial } from './material-maps';
import { CapsuleGeometry, Mesh, Shape, SphereGeometry, type Object3D } from 'three';
import { makeLensMagazine } from './lenses';
import { box, brass, cylinder, dark, edge, finish, group, place, ring, steel } from './parts';

export function makeOptics(parent: Object3D, lite: boolean) {
  const goggles = group(parent);
  goggles.name = 'goggles';
  const seat = group(goggles);
  const radius = .61;
  const frame = finish(0x29302a, .63, .39);
  ring(seat, radius + .035, .052, frame);
  ring(seat, radius + .052, .018, edge, 0, 0, .04);
  ring(seat, radius + .09, .029, frame, 0, 0, -.048);
  ring(seat, radius + .081, .012, steel, 0, 0, -.071);
  ring(goggles, radius + .04, .052, frame, -1.42, 0, -.035);
  ring(goggles, radius + .065, .018, edge, -1.42, 0, -.001);
  bend(goggles,[[-.795,.09,.005],[-.74,.115,.02],[-.68,.115,.02],[-.63,.09,.005]],.032,frame,12);
  const temples=[];
  for (const [x, sign] of [[-.66, -1], [.66, 1]]) {
    box(seat, .114, .117, .088, steel, x, .13, .027);
    cylinder(seat, .041, .16, edge, x, .13, .07, 8).rotation.x = Math.PI / 2;
    // The temples open towards the wearer. Leaving a folded end in
    // front of the glass would mask the right side of a panoramic view.
    const hinge=group(goggles,sign>0?.733:-2.153,.10,-.045);
    hinge.name='Temple hinge '+sign;
    box(hinge,.125,.095,.38,dark,0,0,-.19);
    cylinder(hinge,.032,.118,brass,0,0,0,18);
    temples.push({hinge,sign});
  }

  const clearGlass = new Shape();
  clearGlass.absarc(0,0,.61,0,Math.PI*2,false);
  const left = glassWear(goggles,clearGlass,.61,.61,17);
  left.position.set(-1.42,0,-.018);
  left.material.opacity = .19;
  opticalBezel(goggles,-1.42,.012,lite);
  opticalBezel(seat,0,.052,lite);
  for (const x of [-.66,.66]) {
    ring(seat,.041,.007,brass,x,.13,.15);
    box(seat,.055,.006,.006,dark,x,.13,.152).rotation.z=x;
  }
  const carrier = group(seat, .65, .60, .028);
  box(carrier, .069, .51, .142, steel, .008, .22, -.046).rotation.z = -.34;
  box(carrier, .115, .085, .57, dark, .11, .466, -.21);
  cylinder(carrier, .044, .50, brass, .12, .427, -.23, 12).rotation.x = Math.PI / 2;
  for (const depth of [.06, -.25, -.53]) {
    cylinder(carrier, .059, .028, edge, .123, .434, depth, 10).rotation.x = Math.PI / 2;
  }
  const magazine = makeLensMagazine(seat, lite);
  const lever = group(seat, .665, .27, .12);
  box(lever, .28, .056, .055, steel, .125, 0, 0);
  cylinder(lever, .058, .097, brass, .27, 0, 0, 12).rotation.x = Math.PI / 2;
  cylinder(seat, .079, .09, frame, .665, .27, .06, 10).rotation.x = Math.PI / 2;
  return { goggles, seat, lever, carrier, magazine, temples };
}

export function makeHand(parent: Object3D) {
  const hand = group(parent);
  const glove = textureMaterial(finish(0x75422b,.06,.8),'leather',2,2,.012);
  const seam = finish(0x9a6541,.08,.73);
  const sleeve = textureMaterial(finish(0x394356,.02,.95),'wool',3,2,.014);
  const arm = group(hand,.30,-.31,.22);
  arm.rotation.set(-.35,0,.70);
  cylinder(arm,.14,.70,sleeve,0,0,0,24);
  cylinder(arm,.126,.115,glove,0,.317);
  cylinder(arm,.14,.024,seam,0,.273);
  cylinder(arm,.135,.012,brass,0,.29);
  cylinder(arm,.021,.018,brass,0,.33,.128,12).rotation.x=Math.PI/2;
  const palm = place(hand,new Mesh(new SphereGeometry(1,24,14),glove),.097,-.045,.08);
  palm.scale.set(.155,.114,.087);
  palm.rotation.z=-.44;
  const fingers = [.142,.153,.135,.108].map((length,n) => {
    const digit = group(hand,-.014+n*.059,.015-.009*n,.088);
    const r = n === 3 ? .026 : .032;
    place(digit,new Mesh(new CapsuleGeometry(r,length*.56,5,12),glove),0,length*.29,0);
    const tip = group(digit,0,length*.58,0);
    tip.rotation.x = -.72;
    place(tip,new Mesh(new CapsuleGeometry(r*.95,length*.46,5,12),glove),0,length*.23,0);
    cylinder(tip,r*.97,.005,seam,0,length*.11);
    return digit;
  });
  const thumb = place(hand,new Mesh(new CapsuleGeometry(.044,.12,6,12),glove),-.035,-.037,.086);
  thumb.rotation.z = .84;
  return { hand, fingers, thumb };
}
