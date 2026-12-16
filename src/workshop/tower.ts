import { makeBalustrade } from './balustrade';
import { curvedSection, flagstones } from './flagstones';
import { casting, turned } from './foundry';
import { dampStone,returnDrains } from './terrace';
import { floorWater } from '../render/water';
import { stainedGlass } from './stained-glass';
import { guildStandard } from './standards';
import { serviceGallery } from './service-gallery';
import { gallery } from './gallery';
import { DoubleSide, CylinderGeometry, Mesh, MeshBasicMaterial, RingGeometry, SpotLight, type Material, type Object3D } from 'three';
import { highDetail, batchRigid, batchDetails, box, brass, cylinder, dark, finish, group, place, ring, steel } from './parts';
import { makeSkyline } from './sky';
import { textureMaterial } from './material-maps';
import { radial, terraces, towerCenter, towerRadius } from './views';

const turn = Math.PI * 2;
// Each landing uses the free bays on its own level.
export const stairBearings = [[],[-34,-59,-128],[35,101,-12],[-107,-213,24]]
  .map(level=>level.map(angle=>angle*Math.PI/180));
const band = (parent: Object3D, radius: number, y: number, height: number, material: Material) =>
  place(parent, new Mesh(new CylinderGeometry(radius, radius, height, highDetail()?224:96, 1, true), material), 0, y, towerCenter.z);

function deck(parent: Object3D, inner: number, outer: number, height: number, material: Material) {
  const mesh = place(parent, new Mesh(new RingGeometry(inner, outer, highDetail()?224:96), material), 0, height, towerCenter.z);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function at(parent: Object3D, angle: number, radius: number, height: number) {
  const p = radial(angle, radius, height);
  const node = group(parent, p.x, p.y, p.z);
  node.rotation.y = angle;
  return node;
}

// Rolled lower toe and drip edge on the inside of a curved retaining wall.
// Each plate spans the same arc as the underlying cylinder. Fastenings
// stop short of the stair noses and never project into the walking path.
function retainingPlates(parent:Object3D,level:number,wall:Material,trim:Material){
  const {inner:r,floor}=terraces[level],below=terraces[level-1].floor;
  const h=floor-below;
  const rail=group(parent,0,below,towerCenter.z);
  rail.name='Hall · retaining plates '+level;
  const profile=(points:number[][],stock:Material)=>{
    const face=place(rail,new Mesh(curvedSection(r,turn,points,224),stock));
    face.receiveShadow=true;
  };
  profile([[0,-.008],[-.018,0],[-.018,.047],[-.016,.054],[-.004,.065],[0,.078],
    [0,h-.102],[-.004,h-.091],[-.022,h-.075],[-.024,h-.065],[-.024,h-.013],[-.03,h+.006]],wall);
  profile([[-.022,h-.054],[-.028,h-.05],[-.03,h-.045],[-.03,h-.035],
    [-.027,h-.031],[-.023,h-.03]],trim);
  const seams=group(rail);
  const count=[0,28,32,56][level];
  for(let i=0;i<count;i++){
    const a=(i+.5)*turn/count;
    if(stairBearings[level].some(axis=>Math.cos(axis-a)>Math.cos(.845/(r-.54))))continue;
    const strip=group(seams);
    strip.rotation.y=a;
    box(strip,.087,h-.174,.012,wall,0,h/2-.011,r-.005);
    for(const y of [.128,h*.5-.011,h-.151]){
      cylinder(strip,.019,.006,steel,0,y,r-.014,8).rotation.x=Math.PI/2;
      cylinder(strip,.013,.008,trim,0,y,r-.019,6).rotation.x=Math.PI/2;
    }
  }
  batchRigid(seams);
  seams.traverse(node=>{node.receiveShadow=true;});
}

export function makeTower(parent: Object3D, lite: boolean) {
  const animateSky = makeSkyline(parent, lite);
  const stone = finish(lite?0x424950:0x505961, .07, .79);
  const floor = finish(lite?0x41454a:0x565c63, .09, .71);
  if(!lite){
    const water=floorWater(parent);
    dampStone(floor,water); dampStone(stone,water);
    floor.vertexColors=stone.vertexColors=true;
    returnDrains(parent);
  }
  const mortar=finish(0x171c22,.023,.936);
  const riser = finish(0x334348, .29, .68);
  const wall = finish(0x252730, .28, .71);
  const beam = finish(0x26232c, .34, .58);
  beam.userData.alloy='iron';
  const trim = finish(0x877156, .66, .35);
  const step = finish(0x696b58, .12, .74);
  const treadBrass=finish(0xae8051,.56,.58);
  treadBrass.userData.machined=true;

  const footlight=finish(0xf1bd82,.02,.307);
  footlight.emissive.setHex(0xff9f50);
  footlight.emissiveIntensity=1.27;
  const glow = new MeshBasicMaterial({ color: 0xd3a165 });
  textureMaterial(floor, 'stone', 9, 9, .039);
  step.side=DoubleSide;
  step.map = floor.map!.clone();
  step.map.repeat.set(1.3,.36);
  step.roughnessMap=floor.roughnessMap!.clone();
  step.roughnessMap.repeat.copy(step.map.repeat);
  step.normalMap = floor.normalMap!.clone();
  step.normalMap.repeat.copy(step.map.repeat);
  step.normalScale.setScalar(.46);
  stone.map = floor.map;
  stone.normalMap = floor.normalMap;
  stone.roughnessMap = floor.roughnessMap;
  stone.normalScale.setScalar(.71);
  textureMaterial(beam, 'cast-iron', 3, 1, .018);
  if(!lite){
    riser.color.setHex(0x546769);
    riser.metalness=.49;
    riser.userData.alloy='iron';
    textureMaterial(riser,'cast-iron',1.48,1.21,.018);
  }
  wall.map = beam.map;
  wall.normalMap = beam.normalMap;
  wall.roughnessMap = beam.roughnessMap;
  floor.side = stone.side = riser.side = wall.side = beam.side = DoubleSide;

  for (const [index, tier] of terraces.entries()) {
    const surface=index===0?stone:floor;
    if(!lite){
      const slabs=flagstones(tier.inner,tier.outer+.012,index);
      const paving=place(parent,new Mesh(slabs,surface),0,tier.floor,towerCenter.z);
      paving.name='Dressed slate · landing '+index;
      paving.rotation.x=-Math.PI/2;
      paving.receiveShadow=true;
      deck(parent,tier.inner,tier.outer+.012,tier.floor-.011,mortar).receiveShadow=true;
    }else{
      const pavement=deck(parent,tier.inner,tier.outer+.012,tier.floor,surface);
      const {uv,position}=pavement.geometry.attributes;
      for(let i=0;i<position.count;i++){
        uv.setXY(i,.5+position.getX(i)/(2*towerRadius),.5+position.getY(i)/(2*towerRadius));
      }
    }
    if (index === 0) {
      deck(parent, 2.48, 2.51, .008, trim);
      deck(parent, 3.83, 3.87, .009, brass);
      continue;
    }
    const below = terraces[index - 1].floor;
    if(lite)band(parent, tier.inner, (tier.floor + below) / 2, tier.floor - below, riser);
    else retainingPlates(parent,index,riser,trim);
    deck(parent, tier.inner - .055, tier.inner + .08, tier.floor + .01, trim);
    for (const axis of stairBearings[index]) {
      const stairs = at(parent, axis, 0, below);
      stairs.name='Terrace flight '+index;
      const rise = (tier.floor - below) / 3;
      const sweep=1.54/(tier.inner-.54);
      // Each tread terminates at the next riser. The last edge is under
      // the raised landing strip, clear of the coplanar floor triangles.
      const rail=(r:number,y:number,h:number,m:Material)=>
        place(stairs,new Mesh(new CylinderGeometry(r,r,h,24,1,true,-sweep/2,sweep),m),0,y);
      for(let n=0;n<3;n++){
        const h=rise*(n+1), r=tier.inner-1.114+n*.36;
        if(lite){
          const tile=place(stairs,new Mesh(new RingGeometry(r,r+.36,24,1,-Math.PI/2-sweep/2,sweep),step),0,h);
          tile.rotation.x=-Math.PI/2;
          const uv=tile.geometry.attributes.uv;
          for(let k=0;k<uv.count;k++)uv.setXY(k,(k%25)/24,Math.floor(k/25));
          rail(r,h-rise/2,rise,step);
          rail(r-.004,h-.013,.025,brass);
        }else{
          place(stairs,new Mesh(curvedSection(r,sweep,[
            [0,-rise],[0,-.05],[-.008,-.044],[-.01,-.025],[-.009,-.012],[-.004,-.005],
            [.004,-.001],[.016,0],[.36,0],[.36,-.046],
          ]),step),0,h);
          place(stairs,new Mesh(curvedSection(r,sweep,[
            [-.013,-.039],[-.016,-.036],[-.016,-.019],[-.014,-.015],[-.009,-.014],
          ]),trim),0,h);
          rail(r-.002,h-.058,.022,beam);
          // A flat worn crown with rounded shoulders retains a continuous
          // reflection as a thin tread recedes into the oblique view.
          for(const d of [.04,.08,.12]){
            place(stairs,new Mesh(curvedSection(r,sweep*.935,[
              [d-.008,-.0005],[d-.007,.0015],[d-.005,.002],[d-.004,.002],
              [d+.004,.002],[d+.005,.002],[d+.007,.0015],[d+.008,-.0005],
            ]),treadBrass),0,h);
          }
          for(const sign of [-1,1]){
            const socket=group(stairs);
            socket.rotation.y=sign*sweep*.412;
            casting(socket,.141,.064,.013,.004,beam,0,h-.121,r-.006);
            casting(socket,.125,.043,.005,.002,trim,0,h-.121,r-.015);
            for(const x of [-.056,.056])
              cylinder(socket,.0045,.004,steel,x,h-.121,r-.019,6).rotation.x=Math.PI/2;
            box(socket,.098,.019,.005,footlight,0,h-.121,r-.02);
            for(const x of [-.033,.0,.033])box(socket,.004,.03,.004,beam,x,h-.121,r-.024);
          }
        }
        for(const sign of [-1,1]){
          const side=group(stairs);
          side.rotation.y=sign*sweep/2;
          casting(side,.018,h,.36,.0016,beam,0,h/2,r+.18);
          casting(side,.024,.009,.36,.0013,trim,0,h+.0045,r+.18);
          if(!lite){
            casting(side,.031,.041,.051,.0025,trim,0,h-.021,r+.017);
            cylinder(side,.008,.005,steel,0,h-.022,r-.011,6).rotation.x=Math.PI/2;
            if(n===2){
              casting(side,.037,.105,.078,.004,beam,0,h-.053,r+.351);
              cylinder(side,.012,.044,brass,0,h-.041,r+.334,6).rotation.z=Math.PI/2;
            }
          }
          if(!lite)cylinder(side,.011,.009,brass,0,h+.011,r+.04,10);
          batchDetails(side,0);
        }
      }
      batchRigid(stairs);
      stairs.traverse(part=>{part.receiveShadow=!lite;});
    }
  }

  // The leaded windows fit the existing openings between mullions.
  const shell=group(parent);
  shell.name='Hall · walls and sills';
  band(shell, towerRadius, 2.98, 2.12, wall);
  band(shell, towerRadius + .002, 7.774, .76, beam);
  band(shell, towerRadius - .065, 4.035, .14, trim);
  band(shell, towerRadius - .075, 7.40, .12, trim);
  band(shell, towerRadius - .01, 2.14, .09, trim);
  deck(shell, towerRadius - .23, towerRadius + .041, 4.07, lite?stone:wall);
  const roof=finish(0x3b3534,.56,.641);
  roof.side=DoubleSide;
  roof.userData.alloy='iron';
  textureMaterial(roof,'cast-iron',7,7,.018);
  const ceilingSkin=deck(parent,2.1,towerRadius+.016,8.14,roof);
  ceilingSkin.name='Hall · ceiling';
  ceilingSkin.receiveShadow=true;
  if(!lite){
    // Close the daylight slit above the wall band. The three flanged
    // hoops tie adjacent trusses together and support the roof sheets.
    for(const r of [2.164,6.42,10.473,12.438]){
      const rim=turned(shell,[[r-.069,8.139],[r-.069,8.069],[r-.083,8.052],
        [r-.083,8.031],[r+.083,8.031],[r+.083,8.052],[r+.069,8.069],
        [r+.069,8.139]],beam,0,0,towerCenter.z,224);
      rim.receiveShadow=true;
      band(shell,r-.084,8.044,.019,trim);
    }
    // A rolled return covers the cut through the sheet. Its inside edge
    // is also present in the solar depth map and the traced transport.
    turned(shell,[[2.095,8.032],[2.086,8.045],[2.086,8.163],[2.092,8.178],
      [2.115,8.184],[2.135,8.179],[2.148,8.152],[2.148,8.14],
      [2.126,8.14],[2.126,8.034],[2.095,8.032]],trim,0,0,towerCenter.z,224);
    band(shell,towerRadius-.092,7.992,.082,trim);
    band(shell,towerRadius-.083,7.931,.043,beam);
  }

  const panelCount = 28;
  const standard=guildStandard();
  // Keep rigid architecture in sectors so off-camera bays can be culled together.
  const bays = Array.from({length:7},()=>group(parent));
  const pendants=gallery(parent,panelCount,lite);
  const animateGallery=serviceGallery(parent,lite);
  for (const r of [9.04,9.13,11.46,11.53]) deck(parent,r,r+.028,1.928,trim);
  for (let i = 0; i < panelCount; i++) {
    const angle = i * turn / panelCount;
    const bayGroup = bays[Math.floor(i/4)];
    const pier = at(bayGroup, angle, towerRadius - .09, 0);
    if(i%2===0)standard(pier,i*.37);
    const ribWidth = i % 4 === 0 ? .24 : .095;
    box(pier, ribWidth, 3.36, .23, beam, 0, 5.74);
    box(pier, ribWidth * 1.9, .21, .29, trim, 0, 4.16);
    if (i % 2) continue;
    box(pier, .31, 2.06, .37, beam, 0, 2.96, -.13);
    box(pier, .48, .16, .43, trim, 0, 2.01, -.15);
    // Cast shoe, continuous column and a riveted knee under each roof girder.
    box(pier,.21,4.03,.21,beam,0,5.97,-.14);
    for(const y of [2.14,3.96,4.27,7.41,7.86])
      box(pier,.37,.085,.39,trim,0,y,-.14);
    for(const side of [-1,1]){
      box(pier,.047,1.84,.32,beam,side*.16,3.06,-.145);
      box(pier,.038,.41,.44,beam,side*.114,7.69,-.27);
      if(!lite)for(const y of [7.56,7.78])for(const z of [-.17,-.41])
        cylinder(pier,.027,.05,brass,side*.123,y,z,8).rotation.z=Math.PI/2;
    }
    box(pier,.14,.16,1.86,beam,0,7.265,-.82).rotation.x=.7854;
    box(pier,.26,.11,1.85,beam,0,7.85,-.95);
    const ceiling = at(bayGroup, angle, 7.4, 8.015);
    box(ceiling, .159, .25, 10.30, beam);
    box(ceiling,.109,.105,9.9,beam,0,-.53,.14);
    for(let j=0;j<12;j++){
      box(ceiling,.066,.069,.93,beam,0,-.32,-4.4+j*.825).rotation.x=(j%2?1:-1)*.47;
    }
    if(!lite){
      // Riveted hanger at the inner end. The old chord ended in free air.
      casting(ceiling,.217,.193,.19,.006,beam,0,-.012,-5.16);
      for(const side of [-1,1]){
        casting(ceiling,.024,.118,.242,.004,trim,side*.101,-.062,-5.124);
        for(const dz of [-.069,.046])
          cylinder(ceiling,.018,.011,brass,side*.116,-.065,-5.124+dz,6).rotation.z=Math.PI/2;
      }
      // Flanges on the girder, paired gussets at the lower chord.
      for(const h of [-.104,.103])box(ceiling,.202,.029,10.34,beam,0,h);
      box(ceiling,.154,.023,9.93,beam,0,-.572,.14);
      for(let j=0;j<12;j++){
        const z=-4.4+j*.825-.4125;
        const h=j%2?-.522:-.119;
        for(const side of [-1,1]){
          box(ceiling,.022,.169,.182,beam,side*.055,h,z);
          for(const dz of [-.049,.049])
            cylinder(ceiling,.017,.014,trim,side*.068,h,z+dz,8).rotation.z=Math.PI/2;
        }
      }
    }
    if (i % 4 === 0){
      box(ceiling,.16,.032,2.0,glow,0,-.13,-2.34);
      if(!lite){
        for(const side of [-1,1])box(ceiling,.027,.062,2.067,trim,side*.094,-.137,-2.34);
        for(let k=0;k<=10;k++)box(ceiling,.223,.021,k===0||k===10?.041:.011,
          beam,0,-.158,-3.34+.2*k);
      }
    }
  }

  const aged = finish(0xa97a45,.56,.45);
  textureMaterial(aged,'cast-iron',2,1,.008);
  trim.map = aged.map;
  trim.normalMap = aged.normalMap;
  trim.roughnessMap = aged.roughnessMap;
  trim.normalScale.setScalar(.18);
  makeBalustrade(bays,stairBearings,lite,beam,aged,trim);
  for (const bay of bays) {
    bay.name='Hall · columns and trusses';
    batchRigid(bay);
  }
  const fixture = group(parent, 0, 6.39, towerCenter.z);
  fixture.name='Hall · crown';
  ring(fixture, 2.62, .073, dark).rotation.x = Math.PI / 2;
  ring(fixture, 2.61, .021, glow, 0, -.076).rotation.x = Math.PI / 2;
  ring(fixture, 2.28, .036, brass).rotation.x = Math.PI / 2;
  // A segmented brass reflector breaks up the continuous hot rim.
  ring(fixture,2.597,.022,trim,0,-.093).rotation.x=Math.PI/2;
  for(let i=0;i<48;i++){
    const clip=group(fixture);
    clip.rotation.y=turn*i/48;
    box(clip,.047,.19,.178,beam,0,-.018,2.616);
    box(clip,.031,.014,.206,trim,0,-.12,2.61);
    if(i%4===0){
      box(clip,.071,.061,.356,dark,0,.011,2.448);
      cylinder(clip,.053,.041,trim,0,-.06,2.28,8);
    }
  }
  // Three service lanterns are bolted to the same reflector as the crown.
  // Their angles skim the upper gears and pick out the slotted journals.
  for(let i=0;i<3;i++){
    const a=turn*i/3+.342;
    const mount=group(fixture);
    mount.rotation.y=a;
    const hood=group(mount,0,-.116,2.597);
    hood.rotation.x=.255;
    turned(hood,[[0,.049],[.062,.049],[.064,.006],[.099,-.005],[.171,-.105],
      [.179,-.141],[.167,-.154],[.146,-.131],[.049,-.014],[0,-.014]],beam,0,0,0,40);
    ring(hood,.175,.012,trim,0,-.137).rotation.x=Math.PI/2;
    cylinder(hood,.142,.019,glow,0,-.137);
    if(!lite){
      const eye=radial(a,2.546,6.037),target=radial(a-.44,1.30,3.16);
      const key=place(parent,new SpotLight(i===1?0xd7e9f4:0xffd5a4,12.7,5.83,.748,.78,2),eye.x,eye.y,eye.z);
      key.name='Crown lantern '+i;
      place(parent,key.target,target.x,target.y,target.z);
    }
  }
  batchRigid(fixture);
  for (let i=0;i<3;i++) {
    const pos = radial(turn*i/3, 2.62, 7.24);
    cylinder(parent, .023, 1.69, steel, pos.x, pos.y, pos.z, 8).name='Crown · stay '+i;
  }
  const light = place(parent, new SpotLight(0xffbb78, lite?70:55, 14, .885, .75, 2), 0, 6.33, towerCenter.z);
  place(parent, light.target, 0, .32, towerCenter.z + .55);
  light.name='Tower · downlight';
  light.castShadow = !lite;
  light.shadow.camera.layers.set(1);
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.normalBias = .035;
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 15;
  stainedGlass(parent,panelCount,lite);
  return (time:number)=>{animateSky(time);animateGallery(time);pendants(time);};
}
