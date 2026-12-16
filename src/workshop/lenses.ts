import { liftOff, seated as seatAt } from './lens-motion';
import { lensScale } from './lens-scale';
import {
  DoubleSide, ExtrudeGeometry, MathUtils, Mesh, MeshBasicMaterial, Path, RingGeometry,
  Shape, ShapeGeometry, Vector2, type Object3D,
} from 'three';
import { glassWear } from './glass-wear';
import { brass, cylinder, finish, group, place, ring } from './parts';

type Lens = {
  glass: number;
  metal: number;
  sides: number;
  corners: number;
  width: number;
  height: number;
  trim: number;
};

const lenses: Lens[] = [
  { glass: 0x7ab693, metal: 0x698b78, sides: 0, corners: 0, width: .60, height: .60, trim: 1 },
  { glass: 0xe7a567, metal: 0xb88052, sides: 8, corners: 1, width: .64, height: .64, trim: 2 },
  { glass: 0x80e0e9, metal: 0x5e9198, sides: 0, corners: 0, width: .62, height: .50, trim: 2 },
  { glass: 0xb0a5ec, metal: 0x827c9c, sides: 6, corners: .94, width: .64, height: .60, trim: 3 },
  { glass: 0xe6cf72, metal: 0xac9f66, sides: 0, corners: 0, width: .56, height: .60, trim: 4 },
  { glass: 0x81d8aa, metal: 0x5d9c7e, sides: 4, corners: .48, width: .62, height: .62, trim: 3 },
  { glass: 0x79aee6, metal: 0x869bb4, sides: 12, corners: .88, width: .59, height: .59, trim: 4 },
  { glass: 0xe5a491, metal: 0x9e665c, sides: 9, corners: .9, width: .60, height: .55, trim: 5 },
  { glass: 0xc3e6ba, metal: 0x90a585, sides: 7, corners: .97, width: .60, height: .63, trim: 6 },
  { glass: 0xe0c2ae, metal: 0xbc9b87, sides: 0, corners: 0, width: .59, height: .56, trim: 7 },
];

function contour(spec: Lens, scale: number, segments: number) {
  return Array.from({ length: segments }, (_, index) => {
    const angle = 2 * Math.PI * index / segments;
    const wedge = spec.sides ? 2 * Math.PI / spec.sides : 0;
    const offset = wedge ? angle % wedge - wedge / 2 : 0;
    const chord = wedge ? Math.cos(wedge / 2) / Math.cos(offset) : 1;
    const radius = scale * MathUtils.lerp(1, chord, spec.corners);
    return new Vector2(Math.cos(angle) * radius * spec.width, Math.sin(angle) * radius * spec.height);
  });
}

export function makeLensMagazine(parent: Object3D, lite: boolean) {
  const members = lenses.map((spec, index) => {
    const leaf = group(parent);
    leaf.name = `lens-${String(index + 1).padStart(2, '0')}`;
    const segments = (spec.sides || 8) * 12;
    const outer = new Shape(contour(spec, 1, segments));
    outer.holes.push(new Path(contour(spec, .938, segments).reverse()));
    const rim = finish(spec.metal, .57, .41);
    const bevel = new ExtrudeGeometry(outer, {
      depth: .018, bevelEnabled: !lite, bevelSize: .007, bevelThickness: .005, bevelSegments: 1,
    });
    place(leaf, new Mesh(bevel, rim), 0, 0, -.008);
    const opticalFace = new MeshBasicMaterial({
      color: spec.glass, transparent: true, opacity: .20, depthWrite: false, side: DoubleSide, toneMapped: false,
    });
    const face = new Shape(contour(spec,.94,segments));
    place(leaf, new Mesh(new ShapeGeometry(face), opticalFace));
    const wear = glassWear(leaf,face,spec.width,spec.height,index);
    lensScale(leaf,contour(spec,1,segments),spec.metal,index);
    const etching = new MeshBasicMaterial({
      color: spec.glass, transparent: true, opacity: .29, depthWrite: false, side: DoubleSide,
    });
    const traceRadius = Math.min(spec.width, spec.height) * (.77 + spec.trim * .012)
      * MathUtils.lerp(1,Math.cos(Math.PI/(spec.sides || 8)),spec.corners);
    const trace = new RingGeometry(traceRadius, traceRadius + .004, lite ? 16 : 28, 1, .42 * index, Math.PI * (.17 + spec.trim * .11));
    place(leaf, new Mesh(trace, etching), 0, 0, .009);
    const fasteners = contour(spec,.972,segments);
    for (const offset of [0,Math.floor(segments/2)]) {
      const {x,y} = fasteners[(Math.round(index*.36*segments/(2*Math.PI))+offset)%segments];
      cylinder(leaf,.022+spec.trim*.001,.026,rim,x,y,.014,8).rotation.x = Math.PI/2;
      cylinder(leaf,.011,.009,brass,x,y,.031,10).rotation.x = Math.PI/2;
    }
    const loop = fasteners[Math.round(segments/8)];
    ring(leaf,.028,.007,brass,loop.x,loop.y,.012);
    // Keep the diagonal field of view clear even on the most angular glass.
    const diagonal = contour(spec,1,72)[9];
    const fit = (index===3?.614:.594) / diagonal.length();
    return { leaf, opticalFace, wear, fit, etching };
  });

  function pose(position: number, worn: number) {
    for (const [index, { leaf, opticalFace, wear, fit, etching }] of members.entries()) {
      // The incoming and outgoing blades overlap over part of the hinge travel.
      const distance = position - index;
      const seated = distance < 0
        ? MathUtils.smoothstep(distance + 1, .20, seatAt)
        : 1 - MathUtils.smoothstep(distance, liftOff, .61);
      const parked = 1 - seated;
      leaf.visible = worn < 1 || seated > 0;
      const swing = Math.sin(seated * Math.PI);
      const direction = index % 2 ? 1 : -1;
      // Raise the upper arc clear of the placard, keeping the engraved lower edge in place.
      const lift = [0,.024,.014,0,.014,0,0,.024,.029,0][index]*worn*seated;
      leaf.position.set(
        (.33 + index * .015) * parked + direction * .11 * swing,
        (.63 + index * .036) * parked + .052 * swing + .064*worn*seated + lift,
        MathUtils.lerp(.056 + index * .009*(1-worn), -.27 - index * .026, parked),
      );
      leaf.rotation.set(-1.43 * parked, direction * .24 * swing, direction * .055 * parked);
      const scale = MathUtils.lerp(1,fit,worn)+lift/lenses[index].height;
      leaf.scale.set(scale,scale,1);
      etching.opacity = MathUtils.lerp(.29,.032,worn);
      wear.visible = seated > .08;
      wear.material.opacity = (.28-.19*worn)*seated;
      opticalFace.opacity = MathUtils.lerp(.025,MathUtils.lerp(lite ? .17 : .25,lite ? .016 : .008,worn),seated);
    }
  }

  return { pose };
}
