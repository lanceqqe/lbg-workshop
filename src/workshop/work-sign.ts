import { castRib, casting, machinedEnd, screw, section, turned } from './foundry';
import { drawingPaper } from './drafting';
import { enamelMap } from './engraving';
import { CanvasTexture, MathUtils, Mesh, Path, PlaneGeometry, Shape, SRGBColorSpace, Vector3, type Object3D } from 'three';
import { batchDetails, batchRigid, box, brass, cylinder, dark, darkWood, edge, finish, group, place, steel } from './parts';
import { ManualDrive } from './manual-drive';
import { fitting } from './parts-index';
import { makeSurfaceTexture } from './textures';
import { gear } from './machines';

export const workSignCorners = [
  new Vector3(-.579, .556, .067), new Vector3(.579, .556, .067),
  new Vector3(.579, .057, .067), new Vector3(-.579, .057, .067),
];

export function makeWorkSignBench(parent: Object3D, timber: ReturnType<typeof finish>) {
  const bench = group(parent, 0, 1.032, 0);
  bench.name = 'work-sign-bench';
  const patina = makeSurfaceTexture('patina');
  patina.repeat.set(2, 1);
  patina.anisotropy = 4;
  const castBrass = finish(0xbfa888, .59, .48);
  castBrass.map = patina;
  castBrass.bumpMap = patina;
  castBrass.bumpScale = .016;
  const iron = finish(0x393e3b, .52, .47);
  iron.bumpMap = patina;
  iron.bumpScale = .013;

  // Overhanging end cap supports the rotated calibration fixture.
  casting(bench,2.627,.09,1.18,.004,iron,-.0335,.057,.025);
  casting(bench,2.547,.052,1.10,.002,timber,-.0585,.124,.025);
  const trim = group(bench);
  trim.name = 'Bench · oak nosing and corner protectors';
  const edging = finish(0x956535,.65,.42);
  for (const y of [.026,.091]) {
    box(trim,2.624,.007,.009,edging,-.034,y,.617);
    box(trim,.009,.007,1.18,edging,-1.348,y,.025);
  }
  for (const z of [-.502,.552]) {
    casting(trim,.106,.054,.096,.002,edging,-1.285,.125,z);
    casting(trim,.016,.127,.098,.002,edging,-1.338,.086,z);
    for(const x of [-1.31,-1.266]) {
      cylinder(trim,.008,.003,steel,x,.153,z);
      box(trim,.012,.001,.002,dark,x,.155,z).rotation.y=.45;
    }
  }
  for(let j=0;j<11;j++) {
    const x=-1.293+.257*j;
    cylinder(trim,.011,.008,edging,x,.059,.619,8).rotation.x=Math.PI/2;
    cylinder(trim,.006,.009,steel,x,.059,.621,6).rotation.x=Math.PI/2;
  }
  // Blind, 0.4 mm deep incisions in a flush brass scale. The darker
  // substrate is visible through each slot, even at a grazing angle.
  const ruler=new Shape();
  ruler.moveTo(0,0);ruler.lineTo(.882,0);ruler.lineTo(.882,.028);
  for(let i=86;i>=0;i--){
    const x=.011+.01*i,depth=i%10?i%5?.007:.011:.014,w=i%5?.00047:.00068;
    ruler.lineTo(x+w,.028);ruler.lineTo(x+w,.028-depth);
    ruler.lineTo(x-w,.028-depth);ruler.lineTo(x-w,.028);
  }
  ruler.lineTo(0,.028);ruler.closePath();
  casting(trim,.883,.001,.0287,.0003,dark,-.787,.15045,.555);
  section(trim,ruler,.00042,edging,-1.228,.15116,.541,0).rotation.x=Math.PI/2;
  const numerals=document.createElement('canvas');
  numerals.width=2048;numerals.height=32;
  const ctx=numerals.getContext('2d')!;
  ctx.font='bold 23px Georgia';ctx.textAlign='center';ctx.fillStyle='#241809';
  for(let i=0;i<=8;i++)ctx.fillText(String(i*100),(.011+i*.1)*2048/.882,25);
  ctx.fillText('mm',1995,25);
  const graduations=finish(0xd8b779,.21,.56);
  graduations.map=new CanvasTexture(numerals);
  graduations.map.colorSpace=SRGBColorSpace;graduations.map.anisotropy=8;
  graduations.transparent=true;graduations.depthWrite=false;
  place(trim,new Mesh(new PlaneGeometry(.882,.01378),graduations),-.787,.15143,.5479).rotation.x=-Math.PI/2;
  const ways=group(bench);
  ways.name='Bench · scraped ways and end stops';
  const track=finish(0x95a7a9,.81,.34);
  track.userData.alloy='steel';track.userData.machined=true;
  const bronze=finish(0xc49352,.78,.34);
  bronze.userData.machined=true;
  const lacquer=finish(0x1f4341,.17,.53);
  lacquer.userData.alloy='enamel';
  for(const x of [-.84,.84]){
    castRib(ways,.137,.178,.994,iron,x,.1504,.006);
    casting(ways,.109,.008,.992,.00085,dark,x,.333,.006);
    casting(ways,.099,.011,.982,.00083,track,x,.342,.006);
    casting(ways,.042,.006,.964,.00072,bronze,x,.3505,.006);
    for(const side of [-1,1]){
      casting(ways,.006,.016,.949,.0018,edging,x+side*.04,.29,.004);
      for(const z of [-.401,.413]){
        cylinder(ways,.011,.004,dark,x+side*.053,.173,z,20);
        cylinder(ways,.008,.009,brass,x+side*.053,.179,z,6);
      }
    }
    for(const z of [-.42,.426]){
      machinedEnd(ways,.033,.012,.004,dark,x,.3555,z);
      cylinder(ways,.019,.008,bronze,x,.3605,z,8);
    }
    // A sprung stop with two genuinely counterbored holes through the
    // green face. Each slotted head sits behind the lip of its seat.
    const end=group(ways,x,.15,.506);
    casting(end,.106,.155,.011,.004,iron,0,.092,0);
    casting(end,.122,.017,.023,.003,steel,0,.012,.002);
    const plate=new Shape();
    plate.moveTo(-.047,.03);plate.lineTo(-.047,.133);
    plate.quadraticCurveTo(-.047,.162,-.025,.162);plate.lineTo(.025,.162);
    plate.quadraticCurveTo(.047,.162,.047,.133);plate.lineTo(.047,.03);
    plate.lineTo(.04,.023);plate.lineTo(-.04,.023);plate.closePath();
    for(const y of [.051,.134]){
      const bore=new Path();bore.absarc(0,y,.012,0,2*Math.PI,true);plate.holes.push(bore);
      machinedEnd(end,.015,.0113,.002,edging,0,y,.014).rotation.x=Math.PI/2;
      screw(end,0,y,.0068,.008,y*13.6);
    }
    section(end,plate,.008,lacquer,0,0,.00965,.00066);
    casting(end,.104,.032,.029,.004,bronze,0,.189,-.001);
    casting(end,.076,.005,.018,.0007,track,0,.207,-.001);
    // Recessed oilway with a central drain and a proud bead at its rim.
    machinedEnd(end,.013,.006,.004,bronze,0,.092,.014).rotation.x=Math.PI/2;
    cylinder(end,.006,.003,dark,0,.092,.014).rotation.x=Math.PI/2;
    for(const s of [-1,1])casting(end,.003,.081,.003,.001,edging,s*.038,.089,.014);
  }
  batchDetails(trim,0);batchRigid(ways);

  fitting('support',bench);
  // The drive is behind the folded sign's swept volume, with an open space above the sled.
  const housing = group(bench, 0, .267, -.705);
  box(housing, 1.65, .225, .17, iron);
  box(housing, 1.70, .041, .19, castBrass, 0, .116, -.004);
  for (const x of [-.74, .74]) {
    box(bench, .12, .17, .30, iron, x, .135, -.655);
    cylinder(housing, .033, .035, edge, x, .04, .088, 8).rotation.x = Math.PI / 2;
  }

  const handwheel = gear(bench, .999, .32, .165, 16, castBrass);
  const clutch = new ManualDrive('spring').bind(handwheel,1,'z',.165);
  handwheel.position.z = .39;
  const handle = cylinder(handwheel, .038, .132, darkWood, .13, 0, .152, 12);
  handle.rotation.x = Math.PI / 2;

  const tray = group(bench, 0, .208, -.23);
  tray.name = 'work-sign-tray';
  casting(tray,1.44,.054,.82,.0025,timber).name = 'work-sign-tray-deck';
  casting(tray,1.49,.086,.071,.004,iron, 0, .012, .414).name = 'work-sign-tray-lip';
  box(tray, 1.35, .018, .029, castBrass, 0, .055, .421);
  for (const x of [-.62, .62]) cylinder(tray, .027, .036, edge, x, .01, .452, 8).rotation.x = Math.PI / 2;

  const sign = group(tray, 0, .069, .29);
  sign.name = 'work-sign';
  const enamel = finish(0xffffff, .11, .86);
  enamel.name='Work · enamel card';
  enamel.map = enamelMap(1);
  enamel.emissiveMap = enamel.map;
  enamel.emissive.setHex(0x253330);
  casting(sign,1.30,.639,.056,.005,iron, 0, .304);
  casting(sign,1.265,.605,.042,.002,castBrass, 0, .304, .030);
  box(sign, 1.204, .550, .023, enamel, 0, .304, .054);
  // A faint tracing remains in the folded frame until the slide locks.
  const plan=drawingPaper();
  plan.transparent=true;
  plan.depthWrite=false;
  const tracing=place(sign,new Mesh(new PlaneGeometry(.94,.483),plan),0,.304,.066);
  tracing.name='Workshop tracing';
  for (const x of [-.61, .61]) {
    for (const y of [.041, .568]) {
      cylinder(sign, .012, .012, brass, x, y, .056, 8).rotation.x = Math.PI / 2;
    }
  }
  // Stationary outboard knuckles and two rotating inner leaves.
  // Keep the original pivot, carrier travel and HTML face exactly.
  const knuckles=group(tray,0,.069,.29);
  const leaves=group(sign);
  for(const side of [-1,1]){
    const s=side;
    casting(knuckles,.05,.009,.109,.002,brass,s*.692,-.037);
    casting(knuckles,.028,.036,.036,.003,steel,s*.693,-.016);
    machinedEnd(knuckles,.023,.0096,.027,bronze,s*.693).rotation.z=Math.PI/2;
    machinedEnd(leaves,.019,.0096,.026,iron,s*.665).rotation.z=Math.PI/2;
    casting(leaves,.029,.061,.022,.003,bronze,s*.662,.033);
    casting(leaves,.032,.029,.026,.003,bronze,s*.65,.06);
    cylinder(knuckles,.009,.066,track,s*.68,0,0,32).rotation.z=Math.PI/2;
    turned(knuckles,[[0,0],[.012,0],[.012,.003],[.01,.005],[0,.005]],brass,s*.708)
      .rotation.z=-s*Math.PI/2;
    casting(knuckles,.021,.022,.019,.002,steel,s*.666,-.026,.035);
  }
  batchRigid(leaves);batchRigid(knuckles);
  fitting('support',knuckles,leaves);

  function pose(progress: number) {
    const travel = MathUtils.smoothstep(progress, 0, .76);
    const lift = MathUtils.smoothstep(progress, .32, 1);
    tray.position.z = -.26 + travel * .76;
    sign.rotation.x = -1.12 + lift * .91;
    handwheel.rotation.z = clutch.read(-progress * 5.2);
    plan.opacity=.83*(1-MathUtils.smoothstep(lift,.58,.96));
    tracing.visible=plan.opacity>0;
  }
  pose(0);
  return { pose, sign };
}
