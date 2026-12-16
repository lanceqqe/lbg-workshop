import { fitting } from './parts-index';
import { casting, machinedEnd, turned } from './foundry';
import { ManualDrive } from './manual-drive';
import { CanvasTexture, Mesh, RepeatWrapping, SphereGeometry, TorusGeometry, RingGeometry, SRGBColorSpace, type Material, type Object3D } from 'three';
import { batchRigid, box, cylinder, finish, group, place } from './parts';

const tau=Math.PI*2;
export function chapterRing(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d')!;
  ctx.translate(512,512);
  ctx.fillStyle='#182529';
  ctx.fillRect(-512,-512,1024,1024);
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.font='bold 45px Georgia';
  for(let i=0;i<120;i++){
    ctx.save();
    ctx.rotate(i*tau/120);
    ctx.fillStyle=i%5?'#c2955e':'#e9d8b8';
    ctx.fillRect(-2,-507,i%5?3:6,i%5?14:26);
    if(i%10===0)ctx.fillText(['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][i/10],0,-447);
    if(i%10===5){ctx.translate(0,-446);ctx.rotate(Math.PI/4);ctx.fillRect(-8,-8,16,16)}
    ctx.restore();
  }
  const face=finish(0xffffff,.24,.42);
  face.map=new CanvasTexture(canvas);
  face.map.colorSpace=SRGBColorSpace;
  face.map.anisotropy=4;
  face.emissiveMap=face.map;
  face.emissive.setHex(0xffe6bd);
  face.emissiveIntensity=.44;
  return face;
}

function engravedGlobe(){
  const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=768;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#21545a';ctx.fillRect(0,0,1536,768);
  ctx.strokeStyle='#879b84';ctx.lineWidth=1.3;
  for(let i=0;i<72;i++){
    const x=i*1536/72;
    ctx.beginPath();ctx.moveTo(x,101);ctx.lineTo(x,667);ctx.stroke();
  }
  for(let i=5;i<32;i++){
    const y=i*768/36;
    ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1536,y);ctx.stroke();
  }
  ctx.strokeStyle='#eac27e';ctx.lineWidth=2.5;
  for(const y of [284,484]){
    ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1536,y);ctx.stroke();
  }
  for(let i=0;i<12;i++){
    ctx.save();ctx.translate(64+i*128,329+(i%2)*110);
    ctx.beginPath();
    for(let n=0;n<16;n++){
      const r=n%2?7:n%4?14:23;
      ctx.lineTo(r*Math.sin(n*tau/16),r*Math.cos(n*tau/16));
    }
    ctx.closePath();ctx.stroke();ctx.restore();
  }
  const enamel=finish(0xeee6d5,.416,.379),map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;map.anisotropy=8;
  map.wrapS=RepeatWrapping; // Shards can straddle the prime meridian.
  enamel.map=map;enamel.bumpMap=map;enamel.bumpScale=-.00064;
  return enamel;
}

// The chapter rings stay upright while the main wheels turn behind them.
export function celestialWorks(machine:Object3D,lite:boolean,line:ManualDrive){
  const gold=finish(0xcf9e60,.68,.29), lapis=finish(0x2b404e,.48,.31);
  const ruby=finish(0x63212a,.44,.32), jade=finish(0x294649,.39,.29);
  const sun=finish(0xac7852,.39,.30), aqua=finish(0x75979d,.3,.22);
  sun.emissive.setHex(0xff8d38);
  aqua.emissive.setHex(0x698687);
  aqua.emissiveIntensity=.74;
  const dial=chapterRing();
  const eclipse=finish(0x262727,.82,.285);
  const border=finish(0x87674b,.68,.33);
  eclipse.userData.machined=true;
  const ball=new SphereGeometry(1,lite?12:40,lite?8:24);
  // In walk mode the observer can stand directly in front of an inlay.
  const stud=new SphereGeometry(1,lite?8:20,lite?5:12);
  function orb(parent:Object3D,m:Material,r:number,x=0,y=0,z=0){
    const item=place(parent,new Mesh(r<.06?stud:ball,m),x,y,z);
    item.scale.setScalar(r);
    return item;
  }
  function hoop(parent:Object3D,r:number,t:number,m:Material,z=0) {
    return place(parent,new Mesh(new TorusGeometry(r,t,lite?5:12,r<.4?(lite?24:80):(lite?40:120)),m),0,0,z);
  }
  const cage=group(machine,0,4.681);
  cage.name='Armillary · equatorial mount';
  const globe=group(cage);
  globe.name='Tower · globe';
  place(globe,new Mesh(new SphereGeometry(.355,lite?40:112,lite?24:72),engravedGlobe()));
  for(let i=0;i<6;i++)hoop(globe,.36,.008,gold).rotation.y=i*Math.PI/6;
  for(const h of [-.24,-.13,0,.13,.24]){
    const parallel=hoop(globe,Math.sqrt(.36**2-h*h),h===0?.021:.009,h===0?jade:gold);
    parallel.rotation.x=Math.PI/2;
    parallel.position.y=h;
  }
  cylinder(globe,.043,1.118,gold,0,-.027);
  for(const sign of [-1,1]){
    const pivot=group(globe,0,sign*.334);
    if(sign<0)pivot.rotation.x=Math.PI;
    turned(pivot,[[.043,0],[.108,0],[.111,.014],[.096,.034],[.064,.049],
      [.057,.057],[.057,.094],[.046,.098],[.043,.098],[.043,0]],border);
    machinedEnd(pivot,.069,.044,.011,gold,0,.074);
  }
  orb(globe,sun,.059,0,.532);
  batchRigid(globe);
  const ecliptic=group(cage);
  ecliptic.name='Tower · ecliptic';
  hoop(ecliptic,.69,.034,gold);
  hoop(ecliptic,.626,.016,jade);
  for(let i=0;i<24;i++){
    const tick=group(ecliptic);
    tick.rotation.z=i*tau/24;
    box(tick,.016,.084,.023,gold,0,.658);
  }
  for(const s of [-1,1])orb(ecliptic,s===1?ruby:aqua,.092,.69*s);
  batchRigid(ecliptic);
  const orbit=group(cage);
  orbit.name='Tower · orbit';
  hoop(orbit,.96,.022,border);
  hoop(orbit,.918,.012,ruby);
  for(let i=0;i<3;i++){
    const planet=group(orbit);
    planet.rotation.z=tau*i/3;
    orb(planet,[jade,sun,lapis][i],.11,.958);
    const belt=hoop(planet,.134,.012,gold);
    belt.position.x=.958; belt.rotation.x=1.13;
  }
  batchRigid(orbit);

  // Let the solid casting cast the shadow. Its thin inlays only receive it.
  function inlay(node:Object3D){
    node.traverse(child=>{if(child instanceof Mesh)child.userData.inlay=true;});
  }
  // The globe and hoops cross the solar opening and cast moving shadows.
  cage.traverse(n=>{if(n instanceof Mesh)n.userData.armillary=true;});
  const ringGeometry=new RingGeometry(.596,.754,96);
  const p=ringGeometry.attributes.position,uv=ringGeometry.attributes.uv;
  for(let i=0;i<p.count;i++)uv.setXY(i,.5+p.getX(i)/1.508,.5+p.getY(i)/1.508);
  function face(rack:Object3D,index:number) {
    const frame=group(rack,-.15,1.69,.178);
    frame.name='Sidereal dial '+(index+1);
    place(frame,new Mesh(ringGeometry,dial));
    hoop(frame,.755,.018,gold);
    hoop(frame,.598,.014,gold);
    for(let i=0;i<6;i++){
      const lug=group(frame);
      lug.rotation.z=tau*i/6;
      casting(lug,.046,.15,.044,.005,gold,0,.758);
      orb(lug,ruby,.032,0,.783,.028);
    }
    batchRigid(frame);
    const sunburst=group(frame,0,0,.047);
    sunburst.name='Tower · sunburst';
    const bezel=group(sunburst);
    cylinder(bezel,.271,.072,lapis,0,0,0,36).rotation.x=Math.PI/2;
    hoop(bezel,.269,.021,gold,.03);
    hoop(bezel,.205,.018,jade,.05);
    for(let i=0;i<16;i++){
      const ray=group(bezel);
      ray.rotation.z=tau*i/16;
      const length=i%2?.096:.175;
      casting(ray,.021,length,.018,.003,border,0,.268+length/2,.029).rotation.z=.17;
      if(!lite)box(ray,.006,length*.88,.007,gold,0,.268+length/2,.04).rotation.z=.17;
      orb(ray,i%2?ruby:aqua,.023,0,.25,.047);
    }
    // A convex smoked-brass boss eclipses the glowing disc, leaving the
    // annulus and a crescent of light visible between the raised inlays.
    cylinder(bezel,.188,.014,sun,0,0,.052,48).rotation.x=Math.PI/2;
    hoop(bezel,.186,.007,gold,.061);
    orb(bezel,eclipse,.163,.012,.008,.059).scale.z=.044;
    hoop(bezel,.145,.004,border,.079).position.x=.013;
    for(let i=0;i<8;i++){
      const point=group(bezel,.012,.008,.104);
      point.rotation.z=tau*i/8;
      const span=i%2?.076:.117;
      for(const s of [-1,1])box(point,.005,span,.004,border,s*.009,span/2,0).rotation.z=s*.152;
    }
    hoop(bezel,.038,.007,gold,.107);
    orb(bezel,ruby,.031,.012,.008,.106).scale.z=.02;
    batchRigid(bezel);
    const hand=group(frame,0,0,.149);
    hand.name='Tower · hand';
    box(hand,.028,.45,.023,gold,0,.409);
    box(hand,.063,.063,.025,ruby,0,.608).rotation.z=Math.PI/4;
    orb(hand,lapis,.064,0,.485,.012).scale.z=.022;
    orb(hand,gold,.021,0,.485,.037);
    box(hand,.009,.31,.004,border,0,.302,.015);
    hoop(hand,.081,.012,gold).position.y=.485;
    batchRigid(hand);
    // Set the paired reservoirs ahead of the swept teeth. The old
    // position put the upright through the bore of the removable plug.
    const regulator=group(rack,0,2.544,.285);
    regulator.name='Regulator · reservoirs';
    for(const s of [-1,1]){
      const x=s*1.029;
      // The two sides of the V have different seats. The right shoe
      // sits on the 30° face of the common upright. The left spigot
      // joins the neighbouring bank's vertical copper pipe.
      const shoe=group(regulator,x,-.29,0);
      if(s>0){
        const knee=group(shoe,.032,0,-.4635);
        knee.rotation.y=-Math.PI/6;
        casting(knee,.093,.126,.023,.005,jade,0,0,.011);
        casting(knee,.052,.066,.061,.009,jade,0,0,.046);
        for(const side of [-1,1])
          cylinder(knee,.009,.009,gold,0,side*.047,.027,6).rotation.x=Math.PI/2;
      }
      const start=s>0?-.408:-.400;
      turned(shoe,[[.021,start],[.021,-.357],[.029,-.351],[.029,-.339],
        [.021,-.335],[.021,-.167],[.029,-.162],[.029,-.149],[.019,-.146],
        [.019,-.112]],gold,0,0,0,lite?12:24).rotation.x=Math.PI/2;
      cylinder(shoe,.0296,.003,eclipse,0,0,-.343,24).rotation.x=Math.PI/2;
      casting(shoe,.063,.059,.047,.007,jade,0,0,-.124);
      fitting('support',shoe);
      // Stop below the full eccentric throw on the adjacent spindle.
      const trim=.114;
      cylinder(regulator,.093,.617-trim,s===1?jade:ruby,x,.0405-trim/2,0,lite?16:64);
      for(const h of [.29-trim,.36-trim])
        turned(regulator,[[.088,-.022],[.113,-.022],[.118,-.018],[.118,.018],
          [.113,.022],[.088,.022],[.088,-.022]],gold,x,h,0,lite?16:72);
      // The bottom plug can be drawn off the stationary reservoir. The
      // annular seat, wall of the socket and blind recess stay on the tank.
      turned(regulator,[[.064,-.3375],[.087,-.3375],[.093,-.332],[.093,-.312],
        [.114,-.312],[.118,-.308],[.118,-.272],[.114,-.268],[.064,-.268],
        [.064,-.3375]],gold,x,0,0,lite?20:72);
      cylinder(regulator,.064,.004,eclipse,x,-.271,0,lite?16:48);
      const plug=group(regulator,x,-.36,0);
      plug.rotation.x=Math.PI;
      const cap=turned(plug,[[0,-.065],[.059,-.065],[.063,-.061],[.063,-.022],
        [.114,-.022],[.118,-.018],[.118,.016],[.114,.022],[.083,.022],
        [.081,.019],[.074,.019],[.071,.022],[0,.022]],gold,0,0,0,lite?20:80);
      const witness=cylinder(plug,.004,.027,eclipse,0,0,-.117,12);
      fitting('screw',cap,witness);
      cylinder(regulator,.052,.49-trim,aqua,x,-trim/2,.078,lite?10:48);
      for(const dx of [-.061,.061]){
        cylinder(regulator,.012,.57-trim,gold,x+dx,-trim/2,.108,lite?8:24);
        for(const end of [-.27,.27-trim])
          cylinder(regulator,.017,.034,gold,x+dx,end,.104,6);
      }
      orb(regulator,gold,.092,x,.393-trim);
    }
    batchRigid(regulator);
    inlay(frame);
    // Reservoirs are opaque casters, unlike the thin chapter-ring inlays.
    return {frame,pose(phase:number){
      sunburst.rotation.z=phase;
      hand.rotation.z=-phase*1.42+index*2.09;
    }};
  }
  line.bind(globe,-.41/.49,'y').bind(ecliptic,.33/.49,'y').bind(orbit,.38/.49);
  return { face, animate(time:number,focus=0){
    globe.rotation.y=-time*.41;
    ecliptic.rotation.set(.78,time*.33,.29*time,'YXZ');
    orbit.rotation.set(1.24,-time*.24,time*.38,'YXZ');
    sun.emissiveIntensity=.72+.86*focus+.056*Math.sin(time*1.47);
    aqua.emissiveIntensity=.175+.26*focus;
  }};
}
