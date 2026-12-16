import { operateHandle, outfit, trades } from './artisans';
import type { Machine } from './bench-mechanism';
import { CapsuleGeometry, LatheGeometry, Mesh, SphereGeometry, Vector2, type Material, type Object3D } from 'three';
import { box, brass, cylinder, finish, group, place } from './parts';
import { textureMaterial } from './material-maps';

function capsule(parent: Object3D, radius: number, length: number, material: Material, x = 0, y = 0, z = 0) {
  return place(parent, new Mesh(new CapsuleGeometry(radius, length, 6, 12), material), x, y, z);
}

function silhouette(parent: Object3D, profile: [number, number][], material: Material, y: number, depth: number) {
  const shape = profile.map(([radius, elevation]) => new Vector2(radius, elevation));
  const mesh = place(parent, new Mesh(new LatheGeometry(shape, 24), material), 0, y);
  mesh.scale.z = depth;
  return mesh;
}

export function makeWorkerFactory() {
  const slate = textureMaterial(finish(0x46534c, .04, 1), 'wool', 1, 1, .014);
  const brown = slate.clone();
  brown.color.setHex(0x6a4e37);
  const blue = slate.clone();
  blue.color.setHex(0x344c59);
  const shirt = slate.clone();
  shirt.color.setHex(0xccb791);
  const leather = textureMaterial(finish(0x473126, .07, .81), 'leather', 1, 1, .015);
  const bootLeather = leather.clone();
  bootLeather.color.setHex(0x312c29);
  const skin = finish(0xb98767, .02, .76);
  const hair = finish(0x322722, .02, .92);
  const lip = finish(0x705048, .02, .82);
  const seam = finish(0x947858, .04, .91);

  return function makeWorker(parent: Object3D, x: number, z: number, heading: number, variant: number, machine?:Machine) {
    const worker = group(parent, x, 0, z);
    worker.rotation.y = heading;
    const coat = [slate, brown, blue, blue][variant].clone();
    if(machine) coat.color.setHex(trades[machine.id].coat);
    for (const sign of [-1, 1]) {
      const shoe = group(worker, sign * .104, 0, .048);
      shoe.rotation.y = sign * .085;
      const toe = capsule(shoe, .074, .126, bootLeather, 0, .066, .059);
      toe.rotation.x = Math.PI / 2;
      toe.scale.z = .73;
      box(shoe, .148, .023, .265, bootLeather, 0, .027, .050);
      capsule(shoe, .066, .099, leather, 0, .131);
      capsule(worker, .075, .262, blue, sign * .104, .314, .005).rotation.z = sign * -.080;
      capsule(worker, .090, .286, slate, sign * .104, .635, .012).rotation.z = sign * -.032;
    }

    const body = group(worker, 0, .78, 0);
    silhouette(body, [[0, -.055], [.187, -.047], [.181, .042], [.154, .143],
      [.159, .245], [.185, .387], [.220, .461], [.205, .502], [.113, .527], [.073, .547], [0, .547]],
    coat, 0, .62);
    const vest = capsule(body, .118, .211, leather, 0, .286, .100);
    vest.scale.set(.93, 1, .39);
    const chest = capsule(body, .066, .113, shirt, 0, .45, .099);
    chest.scale.z = .62;
    for (const sign of [-1, 1]) {
      const lapel = box(body, .071, .192, .019, coat, sign * .075, .434, .132);
      lapel.rotation.z = sign * -.34;
      box(body, .094, .019, .025, seam, sign * .115, .181, .104).rotation.z = sign * -.11;
    }
    for (const y of [.196, .252, .309]) {
      cylinder(body, .011, .012, brass, 0, y, .152, 8).rotation.x = Math.PI / 2;
    }
    if (variant === 3) {
      const apron = silhouette(body, [[0, 0], [.179, 0], [.176, .036], [.148, .27], [.135, .30], [0, .3]], leather, -.165, .16);
      apron.position.z = .143;
      box(body, .335, .031, .019, seam, 0, .152, .145);
      box(body, .115, .105, .021, leather, -.073, .054, .176).rotation.z = -.04;
    }

    const head = group(body, 0, .539, .015);
    cylinder(head, .056, .087, skin, 0, .026, 0, 14);
    silhouette(head, [[0, .054], [.055, .056], [.073, .079], [.084, .103],
      [.096, .155], [.098, .200], [.087, .245], [.060, .272], [0, .278]], skin, 0, 1.03);
    const nose = capsule(head, .019, .040, skin, 0, .139, .095);
    nose.rotation.x = -.35;
    for (const sign of [-1, 1]) {
      const ear = capsule(head, .018, .035, skin, sign * .094, .148, -.005);
      ear.scale.z = .71;
      box(head, .035, .009, .011, hair, sign * .042, .178, .086).rotation.z = -.11 * sign;
      box(head, .027, .008, .010, lip, sign * .043, .162, .086);
    }
    box(head, .044, .008, .011, lip, 0, .103, .080);
    const brim = cylinder(head, .112, .020, leather, 0, .218, .008, 20);
    brim.scale.z = 1.23;
    const cap = place(head, new Mesh(new SphereGeometry(.112, 22, 10, 0, 2 * Math.PI, 0, Math.PI / 2), coat), 0, .227, -.017);
    cap.scale.set(1, .64, .98);

    let drape:ReturnType<typeof outfit>;
    if(machine){
      cap.removeFromParent();
      brim.removeFromParent();
      drape=outfit(worker,head,body,machine.id,true);
    }
    const arms = [-1, 1].map((sign) => {
      const shoulder = group(body, sign * .199, .446, 0);
      capsule(shoulder, .076, .175, coat, 0, -.116);
      shoulder.rotation.z = sign * .16;
      const elbow = group(shoulder, 0, -.245, 0);
      capsule(elbow, .058, .152, coat, 0, -.096);
      cylinder(elbow, .056, .029, shirt, 0, -.202, 0, 12);
      const hand = capsule(elbow, .044, .065, leather, 0, -.245, .013);
      hand.scale.z = .65;
      capsule(elbow, .016, .035, leather, -sign * .035, -.238, .030).rotation.z = -sign * .29;
      return { shoulder, elbow, hand };
    });

    const feedSide=Math.sign(x*z);
    const feed=arms[feedSide===1?1:0];
    const solve=machine && arms.map(arm=>operateHandle(worker,arm.shoulder,arm.elbow,arm.hand,
      arm===feed?machine.knob:machine.support,arm===feed?feedSide:-feedSide,true,machine.id));
    return (time: number) => {
      const beat = machine ? (time/machine.period+machine.id*.173)*Math.PI*2 : time * (variant === 3 ? 1.25 : 1.6) + variant * 2.5;
      body.rotation.x = .18 - Math.cos(beat+.52) * .045;
      body.rotation.z = feedSide*.027*(1-Math.cos(beat+.52));
      head.rotation.x = .19 - Math.cos(beat) * .067;
      head.rotation.y = machine?.id===2 || machine?.id===9 ? -.21*Math.cos(beat) : -.052*feedSide;
      if(!solve) for (const [index, arm] of arms.entries()) {
        arm.shoulder.rotation.x = -.65 + Math.sin(beat + index * 2.3) * .13;
        arm.elbow.rotation.x = -.84 + Math.sin(beat + index * 2.3) * .25;
      }
      drape?.(time);
      solve?.forEach(update=>update());
    };
  };
}
