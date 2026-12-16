import { governor as spec, governorMotion, governorPhase } from './governor-motion';
import { mount, type Mount } from './parts-index';
import { ManualDrive, followInput } from './manual-drive';
import { bead, casting, screw, turned } from './foundry';
import { CanvasTexture, Mesh, RepeatWrapping, SRGBColorSpace, TorusGeometry, type Object3D } from 'three';
import { batchRigid, box, brass, cylinder, dark, darkWood, finish, group, highDetail, place } from './parts';
import { pressureDial } from './instrument';

// The miniature lamps are tucked under the shelf above each pair of bays.
// A single repeatable light footprint keeps the fabric backing readable
// without evaluating dozens of extra lights in every workshop material.
function cabinetBacking(){
  const c=document.createElement('canvas');
  c.width=768;c.height=224;
  const g=c.getContext('2d')!;
  g.fillStyle='#100e14';
  g.fillRect(0,0,c.width,c.height);
  for(const x of [192,576]){
    const halo=g.createRadialGradient(x,8,7,x,6,224);
    halo.addColorStop(0,'#ffb25d');
    halo.addColorStop(.31,'#af5031');
    halo.addColorStop(.8,'#47202a');
    halo.addColorStop(1,'#140f1600');
    g.fillStyle=halo;
    g.fillRect(x-192,0,384,224);
  }
  g.fillStyle='#0a060a38';
  for(let x=0;x<c.width;x+=4)g.fillRect(x,0,1,c.height);
  const map=new CanvasTexture(c);
  map.colorSpace=SRGBColorSpace;
  map.wrapT=RepeatWrapping;
  map.anisotropy=4;
  return map;
}

function bottleGlaze(){
  const c=document.createElement('canvas');
  c.width=256;c.height=384;
  const g=c.getContext('2d')!;
  const field=g.createLinearGradient(0,0,0,c.height);
  for(const [offset,color] of [[0,'#101715'],[.11,'#385754'],[.24,'#60807a'],
    [.49,'#b4dad1'],[.88,'#67998d'],[1,'#243b32']] as const)field.addColorStop(offset,color);
  g.fillStyle=field;g.fillRect(0,0,c.width,c.height);
  const gleam=g.createLinearGradient(0,0,c.width,0);
  for(const [offset,color] of [[0,'#05080737'],[.069,'#f3fcdf7b'],[.079,'#e1efdcbf'],
    [.085,'#17201411'],[.21,'#122226b3'],[.64,'#141c1a17'],[.81,'#052629aa'],
    [.927,'#88cddb67'],[1,'#05080737']] as const)gleam.addColorStop(offset,color);
  g.fillStyle=gleam;g.fillRect(0,0,c.width,c.height);
  const map=new CanvasTexture(c);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// A shallow walnut vitrine. The lamp, reflector and instruments share materials across bays.
export function instrumentCases(lite:boolean) {
  const dial=pressureDial();
  const walnut=finish(0x44252a,.07,.74), ebonised=finish(0x23161e,.13,.52);
  dial.emissiveMap=dial.map;
  dial.emissive.setHex(0xf3ce92);
  dial.emissiveIntensity=.51;
  const gilt=finish(0xe3a954,.53,.34), iron=finish(0x12514d,.38,.42);
  const coil=finish(0xac4a22,.54,.41), bulb=finish(0xfdb651,.22,.38);
  const glass=finish(0x257580,.39,.24), lining=finish(0x42202a,.05,.78);
  for(const [m,c] of [[gilt,0x75401b],[coil,0x69260b],[lining,0x32191b],[glass,0x137d89],[bulb,0xffb649]] as const)
    m.emissive.setHex(c);
  bulb.emissiveIntensity=1.14;
  const backs=new Map<number,typeof lining>();
  const backing=lite?null:cabinetBacking();
  if(!lite){
    glass.map=glass.emissiveMap=bottleGlaze();
    glass.emissive.setHex(0x59988f);
    glass.emissiveIntensity=.65;
    gilt.emissiveIntensity=.435;
    coil.emissiveIntensity=.48;
    iron.metalness=.56;
  }
  const hoop=new TorusGeometry(.154,.014,lite?5:8,lite?24:48);
  function specimen(parent:Object3D,x:number,y:number,kind:number,serial:number){
    const base=group(parent,x,y,.165);
    box(base,.414,.039,.292,darkWood,0,.02);
    box(base,.406,.009,.293,gilt,0,.042);
    box(base,.155,.036,.014,brass,0,.023,.15);
    const variation=Math.sin(serial*27.13);
    if(!lite){
      box(base,.112,.021,.005,iron,0,.023,.159);
      for(const s of [-1,1])box(base,.024,.021,.261,iron,s*.179,.054,0);
    }
    if(kind===0){
      // Bourdon pressure gauge with capillary and winding key.
      cylinder(base,.037,.152,gilt,0,.104,0,10);
      cylinder(base,.18,.134,iron,0,.293,0,24).rotation.x=Math.PI/2;
      cylinder(base,.157,.016,dial,0,.293,.073,28).rotation.x=Math.PI/2;
      place(base,new Mesh(hoop,gilt),0,.293,.087);
      const hand=group(base,0,.293,.089);
      hand.rotation.z=lite?-.61:variation*1.35;
      box(hand,.009,.155,.009,dark,0,.048);
      cylinder(base,.019,.024,coil,0,.293,.09,12).rotation.x=Math.PI/2;
      if(!lite){
        cylinder(base,.048,.045,coil,0,.102,0,8);
        cylinder(base,.016,.051,gilt,0,.49,0,12);
        cylinder(base,.027,.02,iron,0,.515,0,16);
        for(const s of [-1,1]){
          cylinder(base,.012,.104,brass,.086*s,.098,0,12);
          cylinder(base,.032,.02,coil,.086*s,.066,0,8);
        }
      }
    } else if(kind===1){
      // A pair of enamel Leyden jars with brass terminals.
      for(const s of [-1,1]){
        const h=(s<0?.302:.38)+(lite?0:variation*.026*s);
        cylinder(base,.078,h,glass,s*.101,.05+h/2,0,12);
        for(const v of [.062,.11,h+.036])cylinder(base,.086,.031,gilt,s*.101,v,0,12);
        cylinder(base,.027,.083,iron,s*.101,h+.084,0,8);
        if(lite)cylinder(base,.039,.043,bulb,s*.101,h+.13,0,8);
        else{
          turned(base,[[.076,0],[.071,.019],[.054,.031],[.036,.036],[.036,.057],[.02,.061]],
            coil,s*.101,h+.051,0,16);
          turned(base,[[.02,0],[.034,.009],[.034,.026],[.024,.039],[0,.044]],
            gilt,s*.101,h+.113,0,12);
          for(const d of [-1,1])box(base,.008,h-.074,.01,brass,s*.101+d*.063,.086+h/2,.055);
          for(let k=0;k<8;k++)box(base,k%3?.029:.045,.004,.006,gilt,s*.101-.021,.132+(h-.14)*k/8,.077);
        }
      }
    } else if(kind===2){
      // Inclined telescope on a fork mount.
      cylinder(base,.026,.216,gilt,0,.146,0,10);
      const tube=group(base,0,.293,0);
      tube.rotation.z=-1.07+(lite?0:variation*.177);
      cylinder(tube,.062,.396,gilt,0,0,0,12);
      for(const v of [-.206,-.11,.126,.203])cylinder(tube,v>0?.079:.067,.034,iron,0,v,0,12);
      cylinder(tube,.066,.018,glass,0,.225,0,12);
      cylinder(base,.057,.169,coil,0,.266,0,10).rotation.x=Math.PI/2;
      if(!lite){
        cylinder(tube,.078,.009,brass,0,.226,0,22);
        cylinder(tube,.057,.008,glass,0,.233,0,24);
        cylinder(tube,.041,.067,iron,0,-.243,0,16);
        for(const s of [-1,1]){
          box(base,.021,.128,.031,iron,0,.216,s*.076);
          cylinder(base,.026,.032,brass,0,.266,s*.092,10).rotation.x=Math.PI/2;
        }
      }
    } else if(kind===3){
      // Induction coils with a bridging contact.
      for(const s of [-1,1]){
        cylinder(base,.077,.315,coil,s*.102,.216,0,10);
        for(let k=0;k<(lite?3:7);k++)cylinder(base,.081,.011,gilt,s*.102,.095+k*(lite?.114:.038),0,10);
        for(const v of [.072,.375])cylinder(base,.095,.042,iron,s*.102,v,0,10);
        cylinder(base,.024,.09,brass,s*.102,.427,0,8);
      }
      box(base,.254,.032,.034,gilt,0,.48);
      if(!lite)for(const d of [-1,1]){
        cylinder(base,.043,.028,iron,d*.101,.494,0,12);
        cylinder(base,.008,.286,brass,d*.182,.223,0,8);
        cylinder(base,.016,.021,gilt,d*.182,.076,.084,8);
      }
    } else {
      cylinder(base,.041,.172,gilt,0,.116,0,10);
      const compass=group(base,0,.278,0);
      place(compass,new Mesh(hoop,gilt));
      place(compass,new Mesh(hoop,coil)).rotation.y=1.17+.28*variation;
      place(compass,new Mesh(hoop,iron)).rotation.x=1.26+.2*variation;
      if(!lite){
        compass.rotation.z=variation*.47;
        turned(compass,[[0,-.065],[.041,-.05],[.061,-.026],[.066,0],[.061,.026],[.041,.05],[0,.065]],
          bulb,0,0,0,16);
        for(const s of [-1,1])cylinder(compass,.019,.03,brass,0,s*.188,0,8);
      }else cylinder(compass,.049,.084,bulb,0,0,0,10);
      cylinder(compass,.009,.387,gilt,0,0,0,8).rotation.z=.43;
    }
    return base;
  }
  return (parent:Object3D,seed:number,rows:number,stand:Mount|null=null)=>{
    const cabinet=group(parent);
    const h=rows*.644;
    if(backing&&!backs.has(rows)){
      const cloth=lining.clone();
      cloth.emissiveMap=backing.clone();
      cloth.emissiveMap.repeat.y=rows;
      cloth.emissive.setHex(0x9a745a);
      cloth.emissiveIntensity=.68;
      backs.set(rows,cloth);
    }
    const backingPanel=mount('Vitrine · back',stand,box(cabinet,2.22,h,.066,backs.get(rows)??lining,0,h/2,-.05));
    backingPanel.handling='fixed';
    for(const x of [-1.11,0,1.11]){
      box(cabinet,.071,h+.08,.444,ebonised,x,h/2,.136);
      box(cabinet,.021,h,.012,brass,x,h/2,.365);
      mount('Vitrine · frame',backingPanel,...cabinet.children.slice(-2)).handling='fixed';
    }
    for(let row=0;row<=rows;row++){
      const y=.644*row;
      box(cabinet,2.34,.062,.464,walnut,0,y,.138);
      box(cabinet,2.34,.014,.019,gilt,0,y+.009,.374);
      const shelf=mount('Vitrine · shelf',backingPanel,...cabinet.children.slice(-2));
      shelf.shelf=true;
      if(row===rows)break;
      for(const x of [-.55,.55]){
        box(cabinet,.94,.026,.059,bulb,x,y+.591,.252);
        box(cabinet,1,.048,.081,brass,x,y+.597,.314);
        mount('Vitrine · lamp',backingPanel,...cabinet.children.slice(-2)).handling='fixed';
      }
      for(let j=0;j<4;j++){
        const serial=seed*31+row*5+j;
        const kind=(seed+row*2+j*3)%5;
        const name=['gauge','jars','telescope','coil','armillary'][kind];
        const label='Vitrine · '+name;
        const body=name==='telescope'?{name:label,acoustic:'optics' as const}:
          name==='jars'||name==='gauge'?{name:label,acoustic:'glass' as const}:label;
        mount(body,shelf,specimen(cabinet,(j-1.5)*.538,y+.031,kind,serial)).handling='carry';
      }
    }
    const crown=cabinet.children.length;
    box(cabinet,2.41,.074,.52,ebonised,0,h+.062,.14);
    for(const x of [-1.11,0,1.11]){
      box(cabinet,.125,.11,.075,walnut,x,h-.05,.37);
      cylinder(cabinet,.044,.024,gilt,x,h-.054,.416,8).rotation.x=Math.PI/2;
      for(const sign of [-1,1]){
        if(Math.abs(x+.18*sign)>1.12)continue;
        box(cabinet,.038,.43,.059,walnut,x+.154*sign,h-.146,.369).rotation.z=-sign*.80;
      }
    }
    mount('Vitrine · crown',backingPanel,...cabinet.children.slice(crown)).handling='fixed';
    return cabinet;
  };
}

export function governors(parent:Object3D){
  const base=group(parent,-.13,1.18,.068);
  base.name='Governor · stand';
  const blue=finish(0x11605d,.47,.3), gold=finish(0xe7b760,.68,.24);
  const feet=group(base);
  // A cast tripod raises the bearing off the plan on the desk.
  turned(feet,[[0,-.13],[.175,-.13],[.175,-.114],[.143,-.103],[.116,-.094],
    [.077,-.063],[.061,-.038],[.142,-.026],[0,-.026]],blue);
  for(let i=0;i<3;i++){
    const leg=group(feet);
    leg.rotation.y=i*2*Math.PI/3;
    casting(leg,.056,.019,.097,.007,gold,0,-.123,.155);
    cylinder(leg,.014,.015,dark,0,-.108,.181,6);
    casting(leg,.024,.108,.036,.006,blue,0,-.075,.118).rotation.x=-.53;
  }
  for(const y of [-.104,-.042,.015])bead(feet,y<-.09?.148:y<0?.073:.151,.005,gold,0,y).rotation.x=Math.PI/2;
  for(let j=0;j<48;j++){
    const a=j*Math.PI/24;
    box(feet,.003,.004,j%4?.011:.023,dark,.107*Math.sin(a),.056,.107*Math.cos(a)).rotation.y=a;
  }
  for(let j=0;j<7;j++)cylinder(feet,.039,.009,j%2?gold:blue,0,.067+.009*j,0,20);
  batchRigid(feet);
  cylinder(base,.151,.053,blue);
  cylinder(base,.125,.029,gold,0,.041);
  cylinder(base,.027,.624,brass,0,.342);
  const spindle=group(base,0,.515);
  spindle.name='Governor · rotating weights';
  const motion=governorMotion(parent);
  const crown=group(spindle);
  crown.name='Governor · crown';
  const collar=group(spindle);
  collar.name='Governor · sliding collar';
  const fixed=group(base);
  fixed.name='Governor · recorder follower';
  // The fork rides on the lower thrust face without turning with the shaft.
  // Its drop link reaches the travelling eye on the recorder's guide rod.
  turned(fixed,[[.044,-.031],[.078,-.031],[.082,-.026],[.078,-.021],
    [.044,-.021],[.044,-.031]],blue);
  casting(fixed,.445,.014,.015,.003,gold,-.286,-.026,.038);
  casting(fixed,.014,.106,.015,.003,blue,-.504,-.072,.038);
  casting(fixed,.034,.014,.015,.003,gold,-.515,-.124,.038);
  for(const y of [-.026,-.124])
    cylinder(fixed,.010,.024,brass,-.504,y,.038,14).rotation.x=Math.PI/2;
  batchRigid(fixed);
  function fork(parent:Object3D,x:number,y:number){
    for(const side of [-1,1]){
      casting(parent,.040,.031,.006,.002,blue,x,y,side*.014);
      cylinder(parent,.011,.004,gold,x,y,side*.019,16).rotation.x=Math.PI/2;
    }
    cylinder(parent,.005,.045,brass,x,y,0,12).rotation.x=Math.PI/2;
    cylinder(parent,.007,.004,dark,x,y,.023,6).rotation.x=Math.PI/2;
  }
  const pairs=[-1,1].map(s=>{
    fork(crown,s*spec.pin,spec.top);
    fork(collar,s*spec.pin,0);
    const upper=group(spindle),lower=group(spindle);
    for(const arm of [upper,lower]){
      const up=arm===upper;
      arm.name='Governor · '+(up?'upper ':'lower ')+s;
      casting(arm,.019,spec.arm+.019,.017,.004,up?gold:blue);
      if(highDetail())for(const face of [-1,1])
        casting(arm,.006,.095,.001,.0004,up?blue:gold,0,0,face*.0088);
      batchRigid(arm);
    }
    const bob=group(spindle);
    bob.name='Governor · bob '+s;
    casting(bob,.034,.12,.016,.003,gold,-s*.081,0);
    for(const end of [-1,1])fork(bob,-s*spec.offset,end*spec.halfYoke);
    turned(bob,[[0,-.056],[.059,-.056],[.074,-.046],[.082,-.027],[.085,-.01],
      [.085,.01],[.082,.027],[.074,.046],[.059,.056],[0,.056]],blue);
    bead(bob,.085,.003,gold).rotation.x=Math.PI/2;
    for(const side of [-1,1]){
      const cap=group(bob);
      if(side<0)cap.rotation.x=Math.PI;
      turned(cap,[[.072,.035],[.081,.036],[.081,.044],[.076,.048],[.067,.05],
        [.063,.057],[.051,.064],[.035,.066],[.029,.062],[0,.062]],gold);
      cylinder(cap,.028,.01,dark,0,.064,0,24);
      cylinder(cap,.019,.014,brass,0,.073,0,6);
      if(highDetail()){
        bead(cap,.051,.002,blue,0,.064).rotation.x=Math.PI/2;
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4;
          cylinder(cap,.003,.004,dark,.041*Math.sin(a),.066,.041*Math.cos(a),8);
        }
      }
    }
    batchRigid(bob);
    return {upper,lower,bob,s};
  });
  for(const [carrier,y] of [[collar,0],[crown,spec.top],[crown,.091]] as const){
    // Recess the outside diameter under the fork. With the weights at
    // rest both links are nearly upright and pass just outside this land.
    const r=y===.091?.061:.045;
    turned(carrier,[[.028,-.019],[r-.005,-.019],[r,-.013],[r,.013],[r-.005,.019],
      [.028,.019],[.028,-.019]],gold,0,y,0,32);
    bead(carrier,r,.0015,blue,0,y).rotation.x=Math.PI/2;
  }
  turned(collar,[[.029,-.021],[.053,-.021],[.053,-.019],[.029,-.019],[.029,-.021]],brass);
  turned(crown,[[0,.115],[.038,.115],[.031,.128],[.017,.131],[.014,.146],
    [.024,.157],[.022,.169],[.012,.178],[0,.18]],blue);
  bead(crown,.023,.0025,gold,0,.161).rotation.x=Math.PI/2;
  batchRigid(collar);batchRigid(crown);
  return (time:number,_focus:number,now:number)=>{
    spindle.rotation.y=governorPhase(time);
    motion.sample(spindle.rotation.y,now);
    fixed.position.y=.515+motion.collar;
    collar.position.y=motion.collar;
    const x=motion.radius-spec.offset;
    const lean=Math.atan2(x-spec.pin,motion.drop);
    for(const {upper,lower,bob,s} of pairs){
      bob.position.set(s*motion.radius,motion.bob,0);
      upper.position.set(s*(spec.pin+x)/2,spec.top-motion.drop/2,0);
      lower.position.set(s*(spec.pin+x)/2,motion.collar+motion.drop/2,0);
      upper.rotation.z=s*lean;
      lower.rotation.z=-s*lean;
    }
  };
}

// A side-mounted flywheel drives the pump rod through a sliding yoke.
export function galleryPump(parent:Object3D,lite:boolean){
  const stand=group(parent);
  stand.name='Gallery condensate pump';
  stand.userData.bolted=true;
  const oxide=finish(0x1b5858,.44,.46), bronze=finish(0xde883e,.6,.33);
  box(stand,1.19,.164,.69,darkWood,0,.082);
  box(stand,1.13,.059,.641,bronze,0,.18);
  for(const s of [-1,1]){
    cylinder(stand,.082,1.42,oxide,.405*s,.91,-.117,12);
    for(const y of [.26,1.51])cylinder(stand,.115,.091,brass,.405*s,y,-.117,12);
  }
  box(stand,1.054,.178,.29,oxide,0,1.56,-.119);
  cylinder(stand,.19,.51,oxide,0,.48,.186,16);
  for(const y of [.279,.651,.738])cylinder(stand,.216,.052,bronze,0,y,.186,16);
  cylinder(stand,.101,.36,brass,0,1.56,-.043,12).rotation.x=Math.PI/2;
  batchRigid(stand);
  const fly=group(stand,0,1.56,.074);
  fly.name='Gallery · flywheel';
  const hub=new ManualDrive().bind(fly,1,'z',.522);
  place(fly,new Mesh(new TorusGeometry(.483,.049,lite?9:24,lite?48:112),bronze));
  place(fly,new Mesh(new TorusGeometry(.416,.018,lite?8:18,lite?40:96),oxide));
  for(let i=0;i<8;i++){
    const web=group(fly);
    web.rotation.z=i*Math.PI/4;
    casting(web,.048,.431,.052,.011,oxide,0,.251);
    if(!lite){
      casting(web,.021,.322,.016,.006,bronze,0,.248,.026);
      casting(web,.068,.051,.056,.009,brass,0,.415);
      screw(web,0,.411,.029,.012,.62*i);
    }
  }
  cylinder(fly,.102,.149,bronze,0,0,0,14).rotation.x=Math.PI/2;
  cylinder(fly,.047,.197,brass,.205,0,.096,10).rotation.x=Math.PI/2;
  batchRigid(fly);
  const yoke=group(stand,0,1.56,.186);
  for(const s of [-1,1]){
    box(yoke,.552,.035,.047,brass,0,s*.064);
    box(yoke,.031,.129,.047,bronze,s*.264,0);
  }
  cylinder(yoke,.038,.99,brass,0,-.554,0,10);
  batchRigid(yoke);
  followInput(yoke,fly);
  return (t:number)=>{
    fly.rotation.z=hub.read(t*1.28);
    yoke.position.y=1.56+Math.sin(fly.rotation.z)*.205;
  };
}
