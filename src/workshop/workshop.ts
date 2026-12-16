import { attachTransport } from '../render/baked-light';
import { benchTimber } from './joinery';
import { fitting } from './parts-index';
import { Euler, MathUtils, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { makeOptics } from './optics';
import { box, darkWood, group } from './parts';
import { makeRoom } from './room';
import { stationFocus } from './machine-clock';
import { makePlacards, projectiveTransform } from './placards';
import { workSignCorners } from './work-sign';
import { sight } from './placard-light';
import { entryStand, floorAt, frameStation, portraitWeight, radial, views } from './views';

const { lerp, smoothstep } = MathUtils;

export function makeWorkshop(camera: PerspectiveCamera, lite: boolean, options?: Parameters<typeof makeRoom>[1] & {
  lighting?: ArrayBuffer | null;
  stills?: boolean;
}) {
  const { scene, animateSky, animateMachine, animateStations, workBenchStation } = makeRoom(lite, options);
  const transport=options?.lighting && !lite ? attachTransport(scene,options.lighting) : undefined;
  scene.add(camera);
  const placards = makePlacards(scene);
  const benchLamp=scene.getObjectByName('Bench light 5')!;
  const entryAngle = views[0].angle;
  const tableRadius = entryStand.radius;
  const tablePoint = radial(entryStand.bearing, tableRadius, floorAt(tableRadius));
  const table = group(scene, tablePoint.x, tablePoint.y, tablePoint.z);
  table.name='Optics stand';
  table.rotation.y = entryAngle;
  box(table, 1.72, .12, .68, benchTimber(10,!lite), 0, .66, 0);
  box(table, 1.63, .16, .093, darkWood, 0, .55, .30);
  for (const x of [-.70, .70]) box(table, .081, .64, .16, darkWood, x, .32, .23);
  fitting('support',table);

  // The lenses stay in camera space; the tower and workstations share one scene.
  const { goggles, seat, lever, carrier, magazine, temples } = makeOptics(camera, lite);
  if(options?.stills)goggles.visible=false;
  const cameraTarget = new Vector3();
  const signPoint = new Vector3();
  const restPosition = table.localToWorld(new Vector3(-.14, .789, .025));
  const restOrientation = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, entryAngle));
  const heldScale = .36;
  const heldPosition = new Vector3();
  const heldAngles = new Euler();
  const heldOrientation = new Quaternion();

  const benchEye = new Vector3(), benchTarget = new Vector3();
  const work = views[5];
  const vertical = new Vector3(0,1,0);
  function pose(position: number, intro: number, time: number, _legacyNarrow = false,
    pointerX = 0, pointerY = 0, detail = 0) {
    if(scene.userData.ruined){
      goggles.visible=false;
      placards.pose(position,0,time,0);
      scene.userData.airTime=time;
      return;
    }
    const index = Math.min(views.length - 2, Math.floor(position));
    const progress = position - index;
    const sweep = smoothstep(progress, .2, .82);
    const lift = MathUtils.smootherstep(intro, .21, .84);
    const settle = 1 - smoothstep(intro, .81, .97);
    const glance = 1 - smoothstep(intro, .40, .92);
    const narrow=portraitWeight(camera.aspect);
    const bearing=frameStation(camera.position,cameraTarget,camera.aspect,index,sweep,glance);
    cameraTarget.lerp(restPosition, glance);
    // Dolly round the near end of the bench, keeping the calibration jig in view.
    detail *= 1-smoothstep(Math.abs(position-5),.02,.35);
    const close = MathUtils.smootherstep(detail,.025,1);
    // The title leaves during inspection. Return the optical axis to the
    // middle of the viewport, keeping the projection and its inverse in sync.
    const view=camera.view;
    if(view?.enabled && view.width===view.fullWidth) {
      const centre=2*view.offsetX/view.width*(1-close);
      if(camera.projectionMatrix.elements[8]!==centre){
        camera.projectionMatrix.elements[8]=centre;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
    }
    if (close > 0) {
      const portrait = 1-smoothstep(camera.aspect,1.02,1.22);
      const halfSpan=1/camera.projectionMatrix.elements[0];
      const distance = lerp(.67+1.50/Math.min(1.21,halfSpan),1.42+.51*(1-smoothstep(halfSpan,.31,.535)),portrait);
      benchEye.set(lerp(-.77,-1.126,portrait),1.81,distance).applyAxisAngle(vertical,work.stationBearing).add(work.platform);
      benchTarget.set(lerp(-.63,-1.50,portrait),lerp(1.53,1.48,portrait),lerp(.39,.32,portrait))
        .applyAxisAngle(vertical,work.stationBearing).add(work.platform);
      // Round the corner of the table before the camera settles on the work surface.
      const arc = Math.sin(close*Math.PI)*lerp(.255,.10,portrait);
      camera.position.lerp(benchEye,close);
      camera.position.y += .136*Math.sin(close*Math.PI);
      camera.position.x -= arc*Math.cos(work.stationBearing);
      camera.position.z += arc*Math.sin(work.stationBearing);
      cameraTarget.lerp(benchTarget,close);
      // Lead the dolly towards the jig before settling back on the whole bench.
      const lead = Math.sin(close*Math.PI)*lerp(.105,.055,portrait);
      cameraTarget.x -= lead*Math.cos(work.stationBearing);
      cameraTarget.z += lead*Math.sin(work.stationBearing);
      cameraTarget.y -= .082*Math.sin(close*Math.PI);
    }
    const sway = smoothstep(intro,.9,1);
    camera.position.x += Math.cos(bearing)*pointerX*.068*sway;
    camera.position.z -= Math.sin(bearing)*pointerX*.068*sway;
    camera.position.y += pointerY*.038*sway;
    camera.lookAt(cameraTarget);
    camera.userData.focusDistance=camera.position.distanceTo(cameraTarget);

    const latch = smoothstep(progress, .72, .785) - smoothstep(progress, .785, .86);
    const bridge = Math.sin(Math.PI * smoothstep(progress, .12, .86));
    const fitting = smoothstep(intro, .60, .81) * settle;
    const projection = camera.projectionMatrix.elements;
    const worn = MathUtils.smootherstep(intro,.73,1);
    const align = smoothstep(intro,.54,.92);
    // The circular mounting stays rigid. Bring it along the centre ray
    // until the aperture encloses the diagonal. Interpolate inverse depth
    // so its apparent diameter eases without a last-frame rush to the eye.
    const changing = smoothstep(progress,.065,.105)*(1-smoothstep(progress,.91,.955));
    const field = 2.23 + .43*changing;
    const reach = heldScale*(2.05-.29*fitting);
    const diagonal = heldScale*Math.SQRT2/(field*Math.hypot(1/projection[0],1/projection[5]));
    // The lower lip of the folded magazine is .59 above and .34
    // behind the rim. Clear it above the upper ray on tall screens too.
    const axisY=projection[9]+lerp(-.045,.175,narrow);
    const clearance=heldScale*(.59*projection[5]-.34*1.04)/(1.04-axisY);
    const seatDepth=Math.min(diagonal,clearance/(1+.18*changing));
    const depth = 1/lerp(1/reach,1/seatDepth,worn);
    heldPosition.set(
      depth*lerp((.015+.058*bridge)*heldScale/reach,projection[8]/projection[0],align),
      depth*lerp((lerp(-.49,-.64,narrow)+.14*fitting)*heldScale/reach,axisY/projection[5],align),
      -depth,
    );
    goggles.position.copy(restPosition);
    camera.worldToLocal(goggles.position);
    goggles.position.lerp(heldPosition, lift);
    heldAngles.set(.030 * latch - .08 * fitting, .045 * bridge, -.047 * bridge + .11 * fitting);
    heldOrientation.setFromEuler(heldAngles);
    goggles.quaternion.copy(camera.quaternion).invert().multiply(restOrientation).slerp(heldOrientation, lift);
    goggles.scale.setScalar(heldScale);
    const opening=MathUtils.smootherstep(intro,.47,.83);
    for(const {hinge,sign} of temples)hinge.rotation.y=sign*(.18-2.23*opening);
    seat.rotation.z = .047 * latch;
    magazine.pose(position,worn);
    lever.rotation.z = -.37 + .79 * smoothstep(progress, 0, .20) * (1 - smoothstep(progress, .67, .86));
    carrier.rotation.z = -.058 * bridge + .05 * latch;

    const walking=!!scene.userData.walking;
    const free=walking||!!scene.userData.crafting||!!scene.userData.cascade;
    goggles.visible=!options?.stills&&!free;
    placards.pose(position, options?.stills||free?0:intro * (1-smoothstep(detail,0,.62)),time,smoothstep(detail,0,.3));
    animateSky(time);
    const ready = smoothstep(intro, .36, .86)*(walking?scene.userData.walkLight:1);
    const zone=walking?scene.userData.walkFocus:position;
    animateMachine(time,ready*stationFocus(zone,0));
    animateStations(time,zone,ready);
    // A compact carrier keeps the enamel rim inside a tall phone viewport.
    // Its HTML projection follows the same local transform, including the hinge.
    workBenchStation.sign.scale.x = MathUtils.clamp(camera.aspect/.50,.86,1);
    const fold=1-smoothstep(scene.userData.cascadeClock??0,0,.68);
    const travel=options?.stills?0:fold*smoothstep(position, 4.84, 5) * (1 - smoothstep(position, 5.2, 5.68));
    workBenchStation.pose(travel);
  }

  function projectWorkSign(position: number, width: number, height: number,detail=0) {
    // Dissolve the inscription as the carrier folds, still projecting its
    // real moving corners. Do not leave a clickable box on the way out.
    const opacity=(1-smoothstep(Math.abs(position-5),.02,.071))*
      (camera.aspect<1.22?1-smoothstep(detail,.015,.10):1);
    if(opacity<.01)return null;
    const sign = workBenchStation.sign;
    sign.updateWorldMatrix(true, false);
    const quad = workSignCorners.map((corner) => {
      signPoint.copy(corner).applyMatrix4(sign.matrixWorld).project(camera);
      return { x: (signPoint.x + 1) * width / 2, y: (1 - signPoint.y) * height / 2 };
    });
    const transform=projectiveTransform(quad,360,184);
    if(!transform)return null;
    // Project the existing front light into the hinged face's own frame.
    // The work sign changes width on narrow screens.
    sign.worldToLocal(benchLamp.getWorldPosition(signPoint));
    const [a,b,c]=workSignCorners;
    const lamp={x:360*(signPoint.x-a.x)/(b.x-a.x),y:184*(signPoint.y-a.y)/(a.y-c.y)};
    return {transform,opacity,lamp,sight:sight(sign,camera,signPoint,.3065)};
  }

  return { scene, pose, placards, projectWorkSign, transport };
}
