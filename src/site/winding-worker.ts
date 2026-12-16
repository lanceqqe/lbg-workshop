import {
  ACESFilmicToneMapping, AmbientLight, CanvasTexture, DirectionalLight, Mesh, MeshStandardMaterial,
  PerspectiveCamera, RingGeometry, Scene, SphereGeometry, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { batchRigid, box, cylinder, finish, group, place, ring } from '../workshop/parts';
import { gear } from '../workshop/machines';
import { workshopReflections } from '../workshop/reflections';

// This scene owns its own context and animation clock. It never depends on a
// character asset or the workshop's shader compilation.
self.onmessage=({data}:{data:OffscreenCanvas})=>{
  const renderer=new WebGLRenderer({canvas:data,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setSize(data.width,data.height,false);
  renderer.toneMapping=ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.23;
  const scene=new Scene(),camera=new PerspectiveCamera(32,1,.1,20);
  camera.position.set(0,.14,5.22);
  scene.environment=workshopReflections();
  scene.environmentIntensity=1.78;
  const key=place(scene,new DirectionalLight(0xffe1ad,3.1),-3,4,3);
  place(scene,new DirectionalLight(0x91dfff,2.3),4,1,1);
  scene.add(new AmbientLight(0xffdeb3,.51));
  const gold=finish(0xe3a64b,.77,.26),pale=finish(0xffde95,.58,.25);
  const bronze=finish(0x98542d,.63,.37),blue=finish(0x163338,.37,.36);
  const black=finish(0x0c1619,.33,.5),ruby=finish(0xbb3926,.44,.24);
  const watch=group(scene,0,-.055,0);
  const casing=group(watch);
  function disk(m:MeshStandardMaterial,r:number,d:number,z:number){
    cylinder(casing,r,d,m,0,0,z,80).rotation.x=Math.PI/2;
  }
  disk(bronze,1.047,.24,-.106);
  disk(blue,1.064,.112,-.049);
  for(const z of [-.17,-.108,.017])ring(casing,1.051,.029,gold,0,0,z);
  ring(casing,1.007,.069,gold,0,0,.06);
  ring(casing,.967,.016,pale,0,0,.117);
  disk(black,.963,.066,.025);
  for(let i=0;i<108;i++){
    const a=Math.PI*i/54;
    box(casing,.018,.033,.104,bronze,1.065*Math.sin(a),1.065*Math.cos(a),-.046).rotation.z=-a;
  }
  ring(casing,.165,.031,gold,0,1.204,-.064);
  cylinder(casing,.071,.168,bronze,0,1.078,-.044);
  for(let i=0;i<5;i++)cylinder(casing,.116,.013,gold,0,1.111+i*.018,-.044,28);
  const plate=new OffscreenCanvas(768,768);
  const ctx=plate.getContext('2d')!;
  ctx.translate(384,384);
  const shade=ctx.createRadialGradient(0,0,246,0,0,384);
  shade.addColorStop(0,'#082027');shade.addColorStop(.65,'#284344');shade.addColorStop(1,'#0b1b20');
  ctx.fillStyle=shade;ctx.fillRect(-384,-384,768,768);
  ctx.font='bold 47px Georgia, serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(let i=0;i<60;i++){
    ctx.save();ctx.rotate(i*Math.PI/30);
    ctx.fillStyle='#ffe2a1';ctx.fillRect(-1.8,-376,i%5?3:6,i%5?13:27);
    if(i%5===0)ctx.fillText(['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][i/5],0,-311);
    ctx.restore();
  }
  const enamel=finish(0xffffff,.11,.48);
  enamel.map=new CanvasTexture(plate);enamel.map.colorSpace=SRGBColorSpace;
  enamel.emissiveMap=enamel.map;enamel.emissive.setScalar(.31);
  place(casing,new Mesh(new RingGeometry(.655,.956,96),enamel),0,0,.155);
  ring(casing,.661,.016,gold,0,0,.16);
  ring(casing,.692,.005,pale,0,0,.157);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    const x=Math.sin(a)*1.006,y=Math.cos(a)*1.006;
    cylinder(casing,.025,.015,bronze,x,y,.127,12).rotation.x=Math.PI/2;
    box(casing,.032,.006,.006,pale,x,y,.135).rotation.z=a;
  }
  batchRigid(casing);
  const large=gear(watch,-.192,-.209,.367,24,gold);
  const small=gear(watch,.337,-.115,.221,14,bronze);
  const balance=gear(watch,.059,.335,.275,18,pale);
  for(const wheel of [large,small,balance]){
    wheel.position.z=.08;
    wheel.scale.z=.42;
    ring(wheel,.078,.013,gold,0,0,.14);
    cylinder(wheel,.032,.06,ruby,0,0,.16,16).rotation.x=Math.PI/2;
  }
  const hour=group(watch,0,0,.206),minute=group(watch,0,0,.241),second=group(watch,0,0,.271);
  for(const [hand,length] of [[hour,.54],[minute,.77]] as const){
    box(hand,.038,length,.024,pale,0,length*.5-.069);
    box(hand,.014,length*.72,.007,blue,0,length*.39,.014);
    ring(hand,.048,.012,gold,0,length-.055,0);
    box(hand,.067,.067,.016,pale,0,length+.024).rotation.z=Math.PI/4;
  }
  box(second,.013,1.07,.014,ruby,0,.351);
  ring(second,.047,.011,ruby,0,-.2);
  cylinder(watch,.066,.092,gold,0,0,.261,32).rotation.x=Math.PI/2;
  const cabochon=place(watch,new Mesh(new SphereGeometry(.042,20,12),ruby),0,0,.312);
  cabochon.scale.z=.42;
  const crystal=finish(0xabdaed,.36,.128);
  crystal.transparent=true;crystal.opacity=.122;crystal.depthWrite=false;crystal.envMapIntensity=2.4;
  place(watch,new Mesh(new SphereGeometry(.962,64,24,0,Math.PI),crystal),0,0,.166).scale.z=.24;
  let previous=-100;
  function frame(ms:number){
    self.requestAnimationFrame(frame);
    if(ms-previous<30)return;
    previous=ms;
    const t=ms*.001;
    watch.rotation.set(-.14+.097*Math.cos(t*1.55),-.27+.35*Math.sin(1.51*t),-.058);
    key.position.x=-2.2+2.8*Math.sin(t*1.89);
    large.rotation.z=-t*1.24;
    small.rotation.z=t*1.24*24/14+.07;
    balance.rotation.z=.44*Math.sin(8*t);
    hour.rotation.z=.85-.036*t;minute.rotation.z=-.78-.43*t;
    second.rotation.z=-2.6*t;
    renderer.render(scene,camera);
  }
  frame(0);
};
