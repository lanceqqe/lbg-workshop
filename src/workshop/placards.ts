import { makeEscapement } from './escapement';
import { enamelMap } from './engraving';
import { lampsFor, ruleFor, sight, type Sight } from './placard-light';
import { MathUtils, PointLight, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { textureMaterial } from './material-maps';
import { batchDetails, box, brass, cylinder, finish, group, place } from './parts';
import { frameStation, portraitWeight, views } from './views';

const width = 360;
const height = 222;
const aboutHeight = 282;
const beamHeight = 7.82;
export type PlacardLayout = { scale: number; insertWidth: number };
export type PlacardFrame = { index: number; transform: string; opacity: number; interactive: boolean; sight?:Sight; layout?:PlacardLayout };
export type WorkSignFrame = { transform: string; sight: Sight; opacity: number; lamp: Point };

type Point = { x: number; y: number };

export function projectiveTransform([top, right, bottom, left]: Point[], width: number, height: number) {
  const x1 = right.x - bottom.x;
  const x2 = left.x - bottom.x;
  const y1 = right.y - bottom.y;
  const y2 = left.y - bottom.y;
  const dx = top.x - right.x + bottom.x - left.x;
  const dy = top.y - right.y + bottom.y - left.y;
  const denominator = x1 * y2 - x2 * y1;
  if (Math.abs(denominator) < .001) return null;
  const g = (dx * y2 - x2 * dy) / denominator;
  const h = (x1 * dy - dx * y1) / denominator;
  const x = (right.x - top.x + g * right.x) / width;
  const y = (right.y - top.y + g * right.y) / width;
  const u = (left.x - top.x + h * left.x) / height;
  const v = (left.y - top.y + h * left.y) / height;
  return `matrix3d(${x},${y},0,${g / width},${u},${v},0,${h / height},0,0,1,0,${top.x},${top.y},0,1)`;
}

export const corners = [
  new Vector3(-.442, .440, .077), new Vector3(.442, .440, .077),
  new Vector3(.442, -.440, .077), new Vector3(-.442, -.440, .077),
];

export function makePlacards(parent: Object3D) {
  const frame = textureMaterial(finish(0x60584b, .40, .78), 'cast-iron', 2, 1, .014);
  const darkEnamel = finish(0xffffff, .13, .89);
  const faces=[0,1,2,3].map(style=>enamelMap(style));
  darkEnamel.normalMap = frame.normalMap;
  darkEnamel.roughnessMap = frame.roughnessMap;
  darkEnamel.normalScale.setScalar(.29);
  const led = finish(0xb28852, .43, .40);
  const rim = brass.clone();
  rim.emissive.setHex(0x3c2511);
  frame.emissive.setHex(0x1f150d);
  const bounce = place(parent, new PointLight(0xffbf77, 0, 2.8, 2));
  const captions = document.querySelectorAll<HTMLElement>('section.scene .scene-copy');
  const assemblies = views.map((_, index) => {
    const hanger = group(parent);
    const plate = group(hanger);
    plate.name = `placard-${index + 1}`;
    const enamel = darkEnamel.clone();
    const style=index===9?3:index%3;
    enamel.map=faces[style];
    enamel.emissive.setHex(0x6c5745);
    enamel.emissiveMap=enamel.map;
    const lamp = finish(0xd0a76e, .19, .35);
    lamp.emissive.setHex(0xffa64c);
    box(plate, 1, 1, .10, frame);
    box(plate, .970, .962, .023, rim, 0, 0, .051);
    box(plate, .931, .925, .030, enamel, 0, 0, .058);
    box(plate, .80, .024, .053, frame, 0, .468, .079);
    const lamps=lampsFor(index);
    for(const {x,y} of lamps){
      if(style===3){
        cylinder(plate,.021,.021,led,x,y,.095,20).rotation.x=Math.PI/2;
        cylinder(plate,.014,.016,lamp,x,y,.106,20).rotation.x=Math.PI/2;
      }else box(plate,.69/lamps.length,.013,.018,lamp,x,y,.098);
    }
    if(style===3){
      for(const side of [-1,1]){
        box(plate,.026,.73,.043,frame,.479*side,0,.066);
        for(let j=0;j<5;j++)box(plate,.031,.007,.048,led,.479*side,(j-2)*.135,.07);
        box(plate,.315,.009,.012,led,.214*side,-.409,.08);
      }
      box(plate,.026,.043,.012,led,0,-.409,.08).rotation.z=Math.PI/4;
    }
    for (const x of [-.40, .40]) box(plate, .036, .075, .035, brass, x, .475, .070);
    for (const x of [-.478, .478]) {
      for (const y of [-.469, .469]) cylinder(plate, .012, .012, led, x, y, .069, 7).rotation.x = Math.PI / 2;
    }
    for (const x of [-.34,.34]) {
      cylinder(plate,.021,.058,brass,x,.51,0,12);
      cylinder(plate,.031,.015,led,x,.512,0,12);
    }
    const caption = captions[index];
    if(caption){
      const {mid,bar,span,h}=ruleFor(index,caption);
      for(const side of [-1,1]){
        const x=(mid+side*(span+3)-180)*.884/360,y=.44-.88*bar/h;
        cylinder(plate,.011,.012,frame,x,y,.078,16).rotation.x=Math.PI/2;
        cylinder(plate,.007,.009,led,x,y,.086,8).rotation.x=Math.PI/2;
      }
    }
    batchDetails(plate,0);
    const rods = [-.34, .34].map(() => cylinder(hanger, .010, 1, brass, 0, 0, 0, 7));
    return { hanger, plate, rods, enamel, lamp, pitch: 0, deployed: 0, layout:{scale:1,insertWidth:0} };
  });
  const escapement = makeEscapement(assemblies[5].plate);
  const scratch = new Vector3();
  const attachment = new Vector3();

  function layout(camera: PerspectiveCamera, stageWidth: number, stageHeight: number) {
    const reference = camera.clone();
    const aspect=stageWidth/stageHeight;
    const portrait=portraitWeight(aspect);
    const compact=1-MathUtils.smoothstep(stageWidth,620,1110);
    const short=1-MathUtils.smoothstep(stageHeight,420,730);
    const inset = Math.max(10, stageWidth * .022);
    const phone = document.documentElement.hasAttribute('data-mobile') && Math.min(stageWidth,stageHeight)<=540;
    const upright = stageWidth<=stageHeight;
    const phoneWidth=upright ? Math.min(stageWidth-2*inset,380,Math.max(300,stageHeight*.48))
      : MathUtils.clamp(stageWidth*.39,290,360);
    const top = phone ? (upright ? Math.max(58,(document.querySelector<HTMLElement>('.top-tools')?.offsetTop??0)+52) : 14)
      : MathUtils.lerp(Math.max(12,stageHeight*.021),58,
      Math.max(portrait,compact*(1-MathUtils.smoothstep(aspect,1,1.36))));
    const landscapeWidth=Math.min(680,stageWidth*.428,stageHeight*(.733+.11*short));
    const uprightWidth=Math.min(stageWidth-2*inset,460,stageWidth*.94,stageHeight*.528);
    const preferredWidth=MathUtils.lerp(landscapeWidth,uprightWidth,portrait);
    const depth=MathUtils.lerp(1.82,1.38,portrait);
    for(const [index,assembly] of assemblies.entries()){
      const {hanger,plate}=assembly;
      const ratio=(index===0?aboutHeight:height)/width;
      const clearance=stageHeight*MathUtils.lerp(.424,.373,portrait)-top-6;
      // On phones the sign may cover the scene. Fit both axes together so
      // the engraved face and its projected HTML keep the same proportions.
      const panelWidth=phone ? phoneWidth : Math.min(preferredWidth,Math.max(155,clearance/(ratio*(index===0?.59:.69))));
      const skyRoom=index===0?stageHeight*MathUtils.lerp(.53,.245,portrait):Infinity;
      const panelHeight=phone ? panelWidth*ratio : Math.min(panelWidth*ratio,Math.max(98,clearance),skyRoom);
      const leftEdge=phone ? (upright ? (stageWidth-panelWidth)/2 : stageWidth*.075)
        : MathUtils.lerp(inset,(stageWidth-panelWidth)/2,portrait);
      frameStation(reference.position,scratch,aspect,index);
      reference.lookAt(scratch);
      reference.updateMatrixWorld();
      const faceNormal=new Vector3(0,0,1).applyQuaternion(reference.quaternion);
      const anchor = new Vector3(
        2 * (leftEdge + panelWidth / 2) / stageWidth - 1,
        1 - 2 * (top + panelHeight / 2) / stageHeight,
        0,
      );
      const horizontalScale = reference.projectionMatrix.elements[0];
      const verticalScale = reference.projectionMatrix.elements[5];
      plate.scale.set(2 * depth * panelWidth / (stageWidth * horizontalScale),
        2 * depth * panelHeight / (stageHeight * verticalScale), 1);
      plate.position.y = 0;
      plate.rotation.z = 0;

      // A face rotated toward the eye has different screen bounds from a screen-parallel face.
      // Fit the outer frame instead of letting the closer edge hang outside the viewport.
      for (let iteration = 0; iteration < 9; iteration++) {
        scratch.copy(anchor).applyMatrix4(reference.projectionMatrixInverse);
        scratch.multiplyScalar(-depth / scratch.z);
        hanger.position.copy(scratch.applyMatrix4(reference.matrixWorld));
        const toEye = scratch.subVectors(reference.position, hanger.position).normalize();
        if(phone)toEye.lerp(faceNormal,.8).normalize();
        hanger.rotation.y = Math.atan2(toEye.x, toEye.z);
        assembly.pitch = -Math.asin(toEye.y);
        plate.rotation.x = assembly.pitch;
        plate.updateWorldMatrix(true, false);
        if (iteration === 8) break;

        let left = Infinity, right = -Infinity, upper = Infinity, lower = -Infinity;
        for (const x of [-.50, .50]) {
          for (const y of [-.50, .52]) {
            for (const z of [-.05, .11]) {
              scratch.set(x, y, z).applyMatrix4(plate.matrixWorld).project(reference);
              const px = (scratch.x + 1) * stageWidth / 2;
              const py = (1 - scratch.y) * stageHeight / 2;
              left = Math.min(left, px);
              right = Math.max(right, px);
              upper = Math.min(upper, py);
              lower = Math.max(lower, py);
            }
          }
        }
        anchor.x += (2 * leftEdge + panelWidth - left - right) / stageWidth;
        anchor.y -= (2 * top + panelHeight - upper - lower) / stageHeight;
        plate.scale.x *= panelWidth / (right - left);
        plate.scale.y *= panelHeight / (lower - upper);
      }
      // The fitted, fully lowered sign at the station's reference eye is
      // independent of the current pointer, lift, and direction of arrival.
      const [upperLeft,,lowerRight]=corners;
      const referencePoint=(u:number,v:number)=>scratch.set(
        MathUtils.lerp(upperLeft.x,lowerRight.x,u),
        MathUtils.lerp(upperLeft.y,lowerRight.y,v),upperLeft.z,
      ).applyMatrix4(plate.matrixWorld).project(reference);
      const scale=(referencePoint(.5,0).y-referencePoint(.5,1).y)*stageHeight/(2*ratio*width);
      const insertWidth=(referencePoint(.96,.6).x-referencePoint(.04,.6).x)*stageWidth/2;
      assembly.layout={scale,insertWidth:Math.min(306,stageWidth-26,Math.max(248,Math.round(insertWidth)))};
    }
  }

  let scrollPosition = 0;
  function pose(position: number, intro: number, time=0, detail=0) {
    scrollPosition = position;
    escapement(time,detail);
    let brightest = 0;
    for (const [index, assembly] of assemblies.entries()) {
      const { hanger, plate, rods, enamel, lamp } = assembly;
      const offset = position - index;
      const deployed = offset < 0
        ? MathUtils.smoothstep(offset + 1, .57, .96)
        : 1 - MathUtils.smoothstep(offset, .07, .355);
      assembly.deployed = deployed * MathUtils.smoothstep(intro, .68, 1);
      const ceiling = beamHeight - hanger.position.y;
      const halfHeight = plate.scale.y / 2;
      // The plate disappears into its ceiling slot at the end of the lift.
      plate.position.y = Math.max(0, ceiling + halfHeight + .07) * (1 - assembly.deployed);
      plate.visible = assembly.deployed > .018;
      plate.rotation.z = Math.sin(Math.PI * assembly.deployed) * (index % 2 ? .049 : -.049);
      plate.rotation.x = assembly.pitch * MathUtils.smoothstep(assembly.deployed, .54, .96);
      plate.updateMatrix();
      const top = plate.position.y + halfHeight;
      for (const [side, rod] of rods.entries()) {
        attachment.set(side ? .34 : -.34, .48, -.03).applyMatrix4(plate.matrix);
        const cableLength = Math.max(0, ceiling - attachment.y);
        rod.position.set(attachment.x, attachment.y + cableLength / 2, attachment.z);
        rod.visible = cableLength > .015;
        rod.scale.y = cableLength;
      }
      enamel.emissiveIntensity = .12 + assembly.deployed * .25;
      lamp.emissiveIntensity = .17 + assembly.deployed * (index===9?1.36:.61);
      if (assembly.deployed > brightest) {
        brightest = assembly.deployed;
        bounce.position.copy(hanger.position);
        bounce.position.y += top - .11;
        bounce.position.x += .32 * Math.sin(hanger.rotation.y);
        bounce.position.z += .32 * Math.cos(hanger.rotation.y);
      }
    }
    bounce.intensity = .108 * brightest;
  }

  function project(camera: PerspectiveCamera, stageWidth: number, stageHeight: number) {
    camera.updateMatrixWorld();
    return assemblies.flatMap(({ plate, deployed, layout }, index): PlacardFrame[] => {
      // Fade the copy before the rising panel crosses the retaining scale.
      const distance = Math.abs(scrollPosition-index);
      const opacity = MathUtils.smoothstep(deployed, .20, .71)
        * (1-MathUtils.smoothstep(distance,.035,.091));
      if (opacity < .01) return [];
      plate.updateWorldMatrix(true, false);
      const quad = corners.map((corner) => {
        scratch.copy(corner).applyMatrix4(plate.matrixWorld).project(camera);
        return { x: (scratch.x + 1) * stageWidth / 2, y: (1 - scratch.y) * stageHeight / 2 };
      });
      const transform = projectiveTransform(quad, width, index === 0 ? aboutHeight : height);
      return transform ? [{ index, transform, layout, opacity, sight:sight(plate,camera,scratch), interactive: deployed >= .96 && opacity >= .5 }] : [];
    });
  }

  return { layout, pose, project };
}
