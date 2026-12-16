import { MathUtils, Vector3, type PerspectiveCamera } from 'three';

export const towerCenter = new Vector3(0, 0, -4);
export const towerRadius = 12.6;
export const returnLine = { bearing: MathUtils.degToRad(33), radius: 2.585 };
export const entryStand = { bearing: MathUtils.degToRad(8)-.13, radius: 9.53 };
export const terraces = [
  { inner: 0, outer: 4.12, floor: 0 },
  { inner: 4.12, outer: 6.28, floor: .61 },
  { inner: 6.28, outer: 8.52, floor: 1.24 },
  { inner: 8.52, outer: towerRadius, floor: 1.92 },
];

export function radial(angle: number, radius: number, height: number) {
  return new Vector3(Math.sin(angle) * radius, height, towerCenter.z + Math.cos(angle) * radius);
}

export function floorAt(radius: number) {
  return terraces.find((tier) => radius < tier.outer)?.floor ?? terraces[terraces.length - 1].floor;
}

function view(angle: number, radius: number, azimuth: number, stationRadius: number, focus = 1.36, lift = 0, pan = 0) {
  const bearing = MathUtils.degToRad(angle);
  const stationBearing = MathUtils.degToRad(azimuth);
  return {
    angle: bearing,
    radius,
    eyeHeight: floorAt(radius) + 1.66 + lift,
    stationBearing,
    platform: radial(stationBearing, stationRadius, floorAt(stationRadius)),
    target: radial(stationBearing, stationRadius, floorAt(stationRadius) + focus)
      .add(new Vector3(pan * Math.cos(stationBearing), 0, -pan * Math.sin(stationBearing))),
  };
}

// Angles run continuously around the inner perimeter while the eye moves down the tiers.
export const views = [
  view(8, 10.36, 10, 3.26, 1.82),
  view(-23, 10.23, -29, 7.08, 1.42, .30, -.15),
  view(-55, 9.91, -63, 7.04, 1.38, .146, .155),
  view(-86, 8.19, -79, 4.91, 1.47),
  view(-119, 8.14, -109, 5.005, 1.4, .265, .142),
  view(-150, 7.79, -150, 4.87, 1.72),
  view(-185, 7.63, -187, 4.92, 1.41),
  view(-228, 5.98, -200, 3.22, 1.395, .124, -.13),
  view(-254, 5.63, -248, 3.18, 1.40),
  view(-291, 6.01, -295, 3.425, 1.49, .08, -.253),
];

// The portrait photograph can be taken above the railing. Start walking
// on the floor inside it, following the same bearing as the photograph.
export function walkEntrance(eye:Vector3){
  const landing=views[views.length-1];
  const dx=eye.x-towerCenter.x,dz=eye.z-towerCenter.z;
  const scale=Math.min(1,landing.radius/Math.hypot(dx,dz));
  return eye.set(towerCenter.x+dx*scale,floorAt(landing.radius)+1.621,towerCenter.z+dz*scale);
}

// Camera trim in the LOCAL frame of each table, in metres. No entry
// participates in floorAt(), construction, mountings or the steam route.
//                eye: right/up/out    aim: right/up
const portraitTrim = [
  [ 0,     .05,  .08,   .00,  .12], // tower
  [-.14,   .14, -.19,  -.07, -.03], // mint
  [ .15,  -.06, -.09,  -.06,  .00], // winder
  [-.25,  -.15, -.26,  -.57, -.07], // flow columns
  [ .15,   .13, -.08,  -.06, -.05], // rolls
  [1.31,   .35,  .19,  -.635,-.27], // look diagonally across the raised project card
  [-.24,  -.09, -.128, -.327,-.05], // both the crank and the outlet gauge
  [ .76,   .08,  .09,   .22, -.06], // web
  [ .08,  -.13, -.18,  -.38, -.04], // governor
  [-.14,   .13,  .20,   .13, -.08], // chuck
] as const;

// On a broad screen, let the workpiece occupy the near side of the
// table. In particular look *along* the sheet toward the nip and flag.
const wideTrim = [
  [ 0,    0,    0,    0,    0],
  [-.21, -.05,-.70, -.05, -.03],
  [ .04,  .09,-.83, -.14,  .03],
  [ .17, -.13,-.65, -.26, -.07],
  [ .32,  .06,-.76, -.15, -.04],
  [ 0,    0,    0,    0,    0],
  [ 0,    0,    0,    0,    0],
  [1.64, -.11,-.21,  .18, -.03],
  [-.19, -.11,-.42, -.32, -.05],
  [-.03,  .04,-.41,  .15, -.07],
] as const;

const {lerp,smoothstep}=MathUtils;
export const portraitWeight=(aspect:number)=>1-smoothstep(aspect,.55,1.17);
export function opticalOffset(width:number,height:number) {
  return -.20*width*smoothstep(width/height,.615,1.15);
}
export function setWorkshopLens(camera:PerspectiveCamera,width:number,height:number){
  const aspect=width/height;
  const field=MathUtils.clamp(MathUtils.radToDeg(2*Math.atan(1.2/aspect)),49,62);
  camera.fov=lerp(69,field,smoothstep(aspect,.56,.94));
  camera.setViewOffset(width,height,opticalOffset(width,height),0,width,height);
}

// Live camera and the placard's reference eye follow the same arc. Keep
// the horizontal offset continuous even on a tall, wide tablet.
const mechanismTarget=new Vector3(towerCenter.x,3.38,towerCenter.z);
function trim(eye:Vector3,aim:Vector3,index:number,amount:number,portrait:number,aspect:number){
  if(!amount)return;
  const narrow=portraitTrim[index],wide=wideTrim[index];
  const dx=lerp(wide[0],narrow[0],portrait),dy=lerp(wide[1],narrow[1],portrait),dz=lerp(wide[2],narrow[2],portrait);
  // On tall phones keep the working arc of the mint wheel in view.
  // Use the station's own blend on arrival and departure.
  const wheel=index===1?.13*(1-smoothstep(aspect,.46,.56)):0;
  const pan=lerp(wide[3],narrow[3],portrait)+wheel,lift=lerp(wide[4],narrow[4],portrait);
  const bearing=views[index].stationBearing;
  const c=Math.cos(bearing),s=Math.sin(bearing),k=amount;
  eye.x+=k*(c*dx+s*dz);eye.y+=k*dy;eye.z+=k*(c*dz-s*dx);
  aim.x+=k*c*pan;aim.y+=k*lift;aim.z-=k*s*pan;
  if(!index){
    eye.z+=(.41+.59*portrait)*amount*c;
    eye.x+=(.41+.59*portrait)*amount*s;
    eye.y+=amount*(.19+1.33*portrait);
    aim.y+=amount*(.77+1.30*portrait);
  }
}

export function frameStation(eye:Vector3,aim:Vector3,aspect:number,index:number,sweep=0,glance=0){
  const from=views[index],to=views[index+1]??from;
  const bearing=lerp(from.angle,to.angle,sweep);
  const transit=Math.sin(sweep*Math.PI);
  const radius=lerp(from.radius,to.radius,sweep)+.205*transit;
  eye.set(Math.sin(bearing)*radius,lerp(from.eyeHeight,to.eyeHeight,sweep)-.14*glance+.20*transit,
    towerCenter.z+Math.cos(bearing)*radius);
  aim.lerpVectors(from.target,to.target,sweep).lerp(mechanismTarget,transit*(index%2?.15:.225));
  const portrait=portraitWeight(aspect);
  trim(eye,aim,index,(1-sweep)*(1-glance),portrait,aspect);
  trim(eye,aim,index+1,sweep,portrait,aspect);
  aim.y+=Math.hypot(aim.x-eye.x,aim.z-eye.z)*lerp(.105,.20,portrait);
  return bearing;
}
