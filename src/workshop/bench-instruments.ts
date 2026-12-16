import { floatHeight, meterScale, readings } from './meter-scale';
import { benchSound } from './sound-events';
import { glassWall, liquidColumn } from './sight-glass';
import { contactPatch, mount } from './parts-index';
import { ManualDrive } from './manual-drive';
import { respond } from './interaction';
import { CylinderGeometry, Mesh, Matrix4, Shape, Vector3, type Object3D } from 'three';
import { type Finishes, contact, wrench } from './bench-tools';
import { bead, bend, casting, screw, section, turned } from './foundry';
import { governor, governorMotion, InkRoll, chartFragment } from './governor-motion';
import { batchRigid, box, brass, cylinder, dark, darkWood, finish, group, place, ring, steel } from './parts';

const half=Math.PI/2,turn=4*half;
const level=1.033;

// Separate inlet and discharge air vessels on the existing duplex pump.
// Pipes pass behind the gear train and terminate in flanges on the bed.
export function airVessels(station:Object3D,m:Finishes,lite:boolean) {
  const root=group(station,0,level);
  root.name='Feed · air vessels';
  const base=group(root);
  const lens=finish(0x995227,.26,.23);
  lens.emissive.setHex(0xf09b4e);
  for(const s of [-1,1]){
    const x=s*1.336, h=s===1?.773:.956;
    const pipe=group(base,x,0,-.165);
    const patch=contact(pipe,m,.353,.4,0,.0004,0);
    const shell=turned(pipe,[[0,0],[.151,0],[.151,.041],[.123,.067],[.119,.092],[.107,.11],[.107,h-.132],
      [.115,h-.125],[.112,h-.095],[.091,h-.049],[.062,h-.026],[.033,h-.023],[.032,h],[0,h]],m.copper,0,0,0,lite?18:28);
    const vessel=mount('Pump · vessel',null,shell);
    contactPatch(patch,vessel);
    for(const y of [.107,.159,h-.205,h-.123]){
      cylinder(pipe,.124,.022,brass,0,y,0,18);
      bead(pipe,.122,.007,steel,0,y).rotation.x=half;
      mount({name:'Pump · band',acoustic:'collar'},vessel,...pipe.children.slice(-2));
    }
    const length=h-.425;
    cylinder(pipe,.031,length,lens,0,.18+length*.5,.111,14);
    for(const end of [.172,h-.236])cylinder(pipe,.043,.049,dark,0,end,.112,12);
    for(const dx of [-.038,.038])cylinder(pipe,.008,length,brass,dx,.184+length*.5,.134,8);
    mount({name:'Pump · level glass',acoustic:'glass'},vessel,...pipe.children.slice(-5));
    bend(pipe,[[0,h,0],[0,h+.081,-.052],[-s*.076,h+.128,-.143],
      [-s*.236,h+.12,-.162],[-s*.372,h+.031,-.154],[-s*.372,h-.112,-.088],[-s*.49,h-.158,-.074]],.027,m.bronze,18);
    cylinder(pipe,.044,.032,brass,-s*.386,h-.132,-.08,8).rotation.z=half;
    mount('Pump · supply',vessel,...pipe.children.slice(-2));
    bend(pipe,[[0,.127,.069],[0,.128,.294],[-s*.066,.131,.358],[-s*.252,.137,.368]],.027,m.copper,16);
    cylinder(pipe,.043,.041,brass,-s*.145,.135,.365,8).rotation.z=half;
    mount('Pump · outflow',vessel,...pipe.children.slice(-2));
  }
  batchRigid(base);
  return (time:number,focus:number)=>{
    lens.emissiveIntensity=.08+.64*focus+.039*Math.cos(time*2.2);
  };
}

// The blue plate is about two radii behind the cylinder axes. A glass
// full of water acts as a cylindrical lens at that distance. Project the
// bench key through each bore, conserving a broad shadow and a narrow
// tinted focus. The meniscus and the opaque float interrupt the ribbon.
function meterPlate(root:Object3D,stock:Finishes['blue']){
  const material=stock.clone();
  const inverse=new Matrix4(),water=new Vector3(),floats=new Vector3();
  const key={value:0};
  material.customProgramCacheKey=()=> 'flowmeter-enamel';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      rackMatrix:{get value(){return inverse.copy(root.matrixWorld).invert();}},
      waterLine:{value:water},floatLine:{value:floats},meterKey:key,
    });
    shader.vertexShader='uniform mat4 rackMatrix; varying vec3 receiver;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        receiver=(rackMatrix*modelMatrix*vec4(transformed,1.)).xyz;`);
    shader.fragmentShader='varying vec3 receiver; uniform vec3 waterLine,floatLine; uniform float meterKey;\n'
      +shader.fragmentShader.replace('#include <aomap_fragment>',`#include <aomap_fragment>
        // Work in the manifold frame so that a lifted cover leaves the beam.
        vec3 aperture=vec3(.054,1.237,1.294);
        vec3 p=receiver;
        float gap=.045-p.z;
        vec2 crossPoint=mix(p.xy,aperture.xy,gap/max(.1,aperture.z-p.z));
        vec3 x=crossPoint.x-vec3(-.126,0.,.126);
        vec3 wet=1.-smoothstep(waterLine-.001,waterLine+.003,vec3(crossPoint.y));
        wet*=smoothstep(.1285,.138,crossPoint.y)*smoothstep(.019,.028,abs(crossPoint.y-floatLine));
        float falloff=1.-smoothstep(.002,.037,abs(gap-.0905));
        float blur=.0041+.33*abs(gap-.09)+fwidth(crossPoint.x);
        vec3 crest=1.-smoothstep(vec3(.0),vec3(.021),abs(waterLine-crossPoint.y));
        vec3 edge=x+.0029*crest*sin(crossPoint.y*83.+waterLine*51.);
        vec3 peak=exp(-edge*edge/(blur*blur))*(.0041/blur);
        float light=dot(wet,peak*(1.+crest*.72));
        float shade=dot(wet,1.-smoothstep(vec3(.032),vec3(.045),abs(x)));
        float power=meterKey*falloff;
        reflectedLight.directDiffuse*=1.-power*shade*vec3(.64,.31,.29);
        reflectedLight.directDiffuse+=power*light*vec3(.019,.172,.129);
      `);
  };
  return {material,water,floats,key};
}

// A common supply feeds three metering tubes. The upper branches go to
// the same three pressure dials that were already mounted on this bench.
export function manifold(station:Object3D,m:Finishes,lite:boolean) {
  const root=group(station,-.844,level,-.139);
  root.name='Metering manifold';
  const base=group(root);
  const gauges:Array<(time:number,focus:number)=>void>=[];
  const surface=finish(0x26645e,.015,.095);
  surface.envMapIntensity=1.59;
  const floats:Object3D[]=[];
  const bank=readings(station);
  casting(base,.44,.047,.348,.009,steel,0,.024);
  casting(base,.414,.034,.327,.008,brass,0,.057);
  const plate=lite?undefined:meterPlate(root,m.blue);
  casting(base,.42,.531,.063,.01,plate?.material??m.blue,0,.335,-.077);
  const tint=finish(0x81b1aa,.093,.243);
  tint.emissive.setHex(0x74bec2);
  const graduation=finish(0xc9ab7b,.13,.52);
  graduation.emissive.setHex(0xffe6ab);
  graduation.emissiveIntensity=.146;
  for(let i=0;i<3;i++){
    const x=.126*(i-1),z=.045,h=.588;
    const level={value:.32};
    const spec={radius:.045,length:.413,phase:.3+i*.18,level};
    const start=base.children.length;
    const shell=cylinder(base,.045,.413,glassWall(spec),x,.335,z,22);
    shell.renderOrder=2;
    const liquid=new CylinderGeometry(.0409,.0409,.413,48,1,true);
    const column=place(root,new Mesh(liquid,liquidColumn(spec)),x,.335,z);
    column.name='Flowmeter · column '+i;
    column.renderOrder=1;
    // A concave free surface rises at the wetting line. The float and
    // its stops still move on their original shaft, inside the water.
    const topSurface=turned(root,[[.0409,.0036],[.0404,.0024],[.039,.0011],
      [.036,.0004],[.028,0],[.011,-.0002],[0,-.0002]],surface,x,.45,z,48);
    topSurface.name='Flowmeter · meniscus '+i;
    const glass=mount({name:'Meter · column '+i,acoustic:'glass'},null,shell,column,topSurface);
    benchSound(station).meters.push({node:topSurface,mount:glass});
    gauges.push((time,focus)=>{
      const pulse=Math.sin(time*5.74+8-i*.78)*Math.min(1,station.userData.pumpSpeed??1);
      level.value=Math.min(.397,Math.max(.28-.018*i+.065*Math.min(1.16,station.userData.pumpFlow??1)+.0041*pulse,
        floatHeight(bank[i])+.035-(.335-.413/2)));
      topSurface.position.y=.1285+level.value;
      plate?.water.setComponent(i,glass.detached?-1:topSurface.position.y);
      topSurface.rotation.z=.012*pulse;
      topSurface.rotation.x=.008*Math.sin(3.3*time+.79*i);
    });
    for(const y of [.097,.57]){
      if(lite)cylinder(base,.055,.067,m.bronze,x,y,z,14);
      else{
        const cap=group(base,x,y,z);
        if(y>.5)cap.rotation.x=Math.PI;
        turned(cap,[[0,-.0335],[.053,-.0335],[.055,-.031],[.055,-.013],
          [.053,-.011],[.053,.009],[.055,.011],[.055,.019],[.053,.022],
          [.049,.023],[.048,.031],[.047,.0335],[.044,.0335],[.044,.029],[0,.029]],m.bronze);
        turned(cap,[[.044,.031],[.048,.031],[.048,.035],[.047,.036],[.044,.036]],dark);
        for(let k=0;k<8;k++){
          const a=(k+.5)*Math.PI/4;
          cylinder(cap,.00245,.0035,m.nickel,Math.sin(a)*.051,.022,Math.cos(a)*.051,6);
        }
        bead(cap,.0542,.00094,m.copper,0,-.022).rotation.x=half;
      }
      cylinder(base,.056,.013,steel,x,y+.002,z,14);
    }
    for(const side of [-1,1]) {
      cylinder(base,.005,.421,m.nickel,x+side*.043,.331,z+.014,8);
      screw(base,x+side*.043,.575,.079,.006,.42+i);
    }
    if(!lite)for(let k=0;k<=meterScale.divisions;k++){
      // Vitreous enamel fired onto the cylindrical surface. Flat bars
      // appeared detached when inspecting the scale from either side.
      const tick=new CylinderGeometry(.04531,.04531,k%5?.00117:.00192,k%5?5:9,1,true,-.986,k%5?.413:.777);
      place(base,new Mesh(tick,k%5?graduation:m.oxblood),x,meterScale.zero+k*meterScale.span/meterScale.divisions,z);
    }
    mount({name:'Meter · fittings '+i,acoustic:'collar'},glass,...base.children.slice(start+1));
    const float=group(root,x,.222,z);
    float.name='Metering float '+i;
    if(lite){
      cylinder(float,.035,.032,tint,0,0,0,16);
      cylinder(float,.0356,.0036,m.oxblood,0,meterScale.stripe,0,16);
      cylinder(float,.038,.009,m.bronze,0,.018,0,14);
      cylinder(float,.038,.009,steel,0,-.018,0,14);
    }else{
      // Glazed bobbin trapped between two rolled collars. The lips leave
      // a radial running clearance of 2.9 mm inside the meter.
      turned(float,[[0,-.016],[.031,-.016],[.034,-.014],[.035,-.0113],
        [.035,.0113],[.034,.014],[.031,.016],[0,.016]],tint,0,0,0,48);
      for(const sign of [-1,1]){
        const cap=group(float,0,sign*.018);
        if(sign<0)cap.rotation.x=Math.PI;
        turned(cap,[[.031,-.003],[.033,-.0045],[.037,-.0045],[.038,-.0036],
          [.038,.0028],[.037,.0045],[0,.0045]],sign>0?m.bronze:steel,0,0,0,48);
        cylinder(cap,.0381,.00087,dark,0,-.001,0,48);
        cylinder(float,.0351,.00075,m.bronze,0,sign*.0107,0,48);
      }
      cylinder(float,.0356,.004,m.oxblood,0,meterScale.stripe,0,36);
      turned(float,[[.038,.022],[.035,.024],[.023,.025],[.021,.024],[.008,.024],
        [.008,.027],[0,.027]],m.bronze);
    }
    batchRigid(float);
    mount({name:float.name,acoustic:'float'},glass,float);
    floats.push(float);
    const top=.83-i*.084,dx=.474+.305*i;
    const port=(i-1)*.088-.035;
    bend(base,[[x,h,z],[x,top-.099,port],[x+.069,top,port],[dx-.066,top,port],
      [dx,top-.051,port],[dx,.47,port]],.016,i===1?m.copper:brass,22);
    cylinder(base,.026,.057,m.bronze,dx,.51,port,8);
    cylinder(base,.025,.042,m.nickel,x,.607,z,10);
  }
  contact(base,m,.51,.47,0,.0001,0);
  const key=wrench(base,m,-.018,.003,.411,.93);
  key.rotation.set(-half,0,1.31);
  contact(base,m,.314,.11,0,.0001,.407,key);
  batchRigid(base);
  return (time:number,focus:number)=>{
    for(const update of gauges)update(time,focus);
    for(let i=0;i<floats.length;i++){
      floats[i].position.y=floatHeight(bank[i]);
      plate?.floats.setComponent(i,floats[i].position.y);
    }
    if(plate)plate.key.value=focus;
    tint.emissiveIntensity=.04+.21*focus;
  };
}

export function isolator(station:Object3D,m:Finishes,lite:boolean) {
  const root=group(station,.838,level,-.079);
  root.name='Main isolator';
  const frame=group(root);
  contact(frame,m,.471,.515,0,.0001,0);
  casting(frame,.38,.064,.372,.012,steel,0,.032);
  casting(frame,.348,.029,.357,.008,brass,0,.072);
  for(const s of [-1,1]){
    cylinder(frame,.029,.474,m.bronze,.118*s,.32,-.072,12);
    for(const h of [.119,.484,.544])cylinder(frame,.04,.034,m.nickel,.118*s,h,-.072,8);
  }
  cylinder(frame,.071,.193,m.blue,0,.18,-.045,20);
  cylinder(frame,.152,.174,m.blue,0,.312,-.026,32).rotation.x=half;
  for(const z of [.061,.079])cylinder(frame,.141,.02,z>.07?steel:brass,0,.312,z,24).rotation.x=half;
  // The sleeve ends inside the hub, behind the rotating bronze locknut.
  cylinder(frame,.042,.090,m.nickel,0,.312,.093,24).rotation.x=half;
  bend(frame,[[-.017,.303,-.111],[-.021,.265,-.254],[-.053,.174,-.301],
    [-.162,.125,-.33],[-.442,.125,-.328],[-.558,.181,-.253],[-.571,.222,-.158]],.029,m.copper,24);
  for(const x of [-.273,-.34])cylinder(frame,.049,.026,m.bronze,x,.125,-.329,8).rotation.z=half;
  casting(frame,.316,.079,.125,.012,m.blue,0,.554,-.062);
  const beacon=finish(0x923c1f,.32,.217);
  beacon.emissive.setHex(0xf58d3f);
  casting(frame,.178,.034,.015,.006,beacon,0,.553,.004);
  for(const s of [-1,1])screw(frame,.12*s,.554,.009,.012,s*.27);
  const spindle=group(root,0,.547,-.072);
  spindle.name='Isolator · rising stem';
  cylinder(spindle,.027,.253,m.nickel,0,.003,0,14);
  cylinder(spindle,.048,.036,m.bronze,0,.124,0,8);
  for(let i=0;i<7;i++)cylinder(spindle,.028,.008,steel,0,.014+i*.014,0,12);
  batchRigid(spindle);
  const wheel=group(root,0,.312,.159);
  wheel.name='Isolator · handwheel';
  const grip=respond(wheel,.21);
  const turnValve=new ManualDrive('spring',2.64).bind(wheel,1,'z',.189);
  ring(wheel,.17,.022,m.oxblood);
  ring(wheel,.17,.012,m.bronze,0,0,.014);
  for(let i=0;i<5;i++){
    const spoke=group(wheel);
    spoke.rotation.z=i*turn/5;
    casting(spoke,.022,.145,.028,.007,brass,0,.094);
    if(!lite)screw(spoke,0,.15,.014,.007,.28*i);
  }
  cylinder(wheel,.051,.056,dark,0,0,0,20).rotation.x=half;
  cylinder(wheel,.03,.067,m.bronze,0,0,.011,6).rotation.x=half;
  cylinder(wheel,.018,.062,m.grip,0,.166,.043,12).rotation.x=half;
  batchRigid(wheel);
  batchRigid(frame);
  return (_time:number,focus:number)=>{
    wheel.rotation.z=turnValve.read(-2.21*(1-.38*grip.value));
    const valve=-wheel.rotation.z/2.21;
    station.userData.isolator=Math.max(0,Math.min(1,valve));
    spindle.position.y=.581-.056*valve;
    beacon.emissiveIntensity=.07+focus*.85+.45*grip.value;
  };
}

function recorderPaper(roll:InkRoll){
  const stock=finish(0xcab795,.07,.921);
  stock.map=roll.texture;
  stock.customProgramCacheKey=()=> 'recorder-ink';
  stock.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',chartFragment);
  };
  return stock;
}

export function recorder(station:Object3D,m:Finishes,lite:boolean) {
  const root=group(station,-.792,level,-.021);
  root.name='Recorder · governor speed';
  const frame=group(root);
  contact(frame,m,.415,.459,0,.0001,0);
  casting(frame,.345,.051,.327,.011,darkWood,0,.026);
  casting(frame,.328,.016,.308,.005,m.bronze,0,.057);
  const radius=governor.drum,height=governor.height;
  const motion=governorMotion(station),roll=new InkRoll();
  const drum=group(root,0,.25);
  drum.name='Recorder · paper';
  cylinder(drum,radius,height,recorderPaper(roll),0,0,0,lite?32:96);
  for(const sign of [-1,1])for(const r of [.106,.109,.112,.115])
    bead(drum,r,.00066,m.vellum,0,sign*(height*.5+.00031),0,72).rotation.x=half;
  for(const s of [-1,1]){
    cylinder(drum,radius+.009,.032,m.blue,0,.149*s,0,24);
    bead(drum,radius+.004,.007,m.bronze,0,.139*s,0,72).rotation.x=half;
    cylinder(drum,.103,.015,brass,0,.164*s,0,24);
  }
  cylinder(frame,.026,.397,steel,0,.263,0,12);
  cylinder(frame,.046,.026,m.bronze,0,.456,0,8);
  cylinder(frame,.014,.369,m.nickel,.136,.248,.127,12);
  for(const y of [.091,.42])cylinder(frame,.023,.023,brass,.136,y,.127,10);
  const pen=group(root,0,.25);
  pen.name='Recorder · nib';
  cylinder(pen,.023,.043,brass,.136,0,.127,12);
  // Crank the pen arm above its tip. A straight beam across the paper
  // hid the entire freshly written segment at constant shaft speed.
  const beam=new Shape();
  beam.moveTo(.002,-.003);
  for(const [x,y] of [[.011,-.003],[.031,.026],[.085,.026],[.104,-.005],[.126,-.005],
    [.126,.006],[.11,.006],[.091,.035],[.026,.035],[.007,.005],[.002,.005]])beam.lineTo(x,y);
  beam.closePath();
  section(pen,beam,.011,m.oxblood,0,0,.131,.0006);
  turned(pen,[[0,radius],[.0006,radius],[.0038,.123],[.005,.125],[.007,.127],
    [.007,.137],[.004,.141],[0,.141]],m.nickel,0,0,0,24).rotation.x=half;
  casting(pen,.008,.018,.008,.001,dark,.11,0,.131);
  cylinder(pen,.009,.012,brass,.11,0,.14,6).rotation.x=half;
  batchRigid(pen);
  batchRigid(frame);
  batchRigid(drum);
  const stand=mount({name:'Recorder · stand',acoustic:'bearing'},null,frame);
  const nib=mount({name:pen.name,acoustic:'nib'},stand,pen);
  const paper=mount({name:drum.name,acoustic:'paperRoll'},stand,drum);
  benchSound(station).recorder={drum,pen,paper,nib,stand,radius,height};
  return ()=>{
    drum.rotation.y=motion.angle/governor.gear;
    pen.position.y=motion.nib;
    roll.record(motion);
  };
}
