import { archiveExhibits, itinerary } from './archive-exhibits';
import {
  CanvasTexture, CircleGeometry, Color, DirectionalLight, DoubleSide, HemisphereLight,
  LatheGeometry, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, Scene,
  SphereGeometry, SRGBColorSpace, Vector2, type PerspectiveCamera, type Object3D,
} from 'three';
import { batchDetails, box, cylinder, finish, group, place, ring } from './parts';
import { workshopReflections } from './reflections';
import { textureMaterial } from './material-maps';
import { makeMotes } from './motes';

const tau=2*Math.PI;
function plate(width:number,height:number,paint:(ctx:CanvasRenderingContext2D)=>void) {
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  paint(canvas.getContext('2d')!);
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function celestialChart() {
  return plate(2048,1024,c=>{
    let seed=107;
    const random=()=> (seed=Math.imul(16807,seed)>>>0)/4294967296;
    const gradient=c.createLinearGradient(0,0,0,1024);
    gradient.addColorStop(0,'#102531'); gradient.addColorStop(.47,'#185461'); gradient.addColorStop(1,'#081420');
    c.fillStyle=gradient; c.fillRect(0,0,2048,1024);
    for(let i=0;i<16000;i++) {
      const x=random()*2048,y=512+175*Math.sin(x*tau/2048)+(random()+random()+random()-1.5)*178;
      c.fillStyle=i%5?'#6acbdb09':'#a0dddf0c';
      c.beginPath();c.arc(x,y,random()*11,0,tau);c.fill();
    }
    for(let i=0;i<48;i++) {
      c.strokeStyle=i%3?'#a2d2d22b':'#e0b8788a';
      c.beginPath();c.moveTo(i*2048/48,0);c.lineTo(i*2048/48,1024);
      c.moveTo(0,i*1024/24);c.lineTo(2048,i*1024/24);c.stroke();
    }
    for(let i=0;i<3100;i++) {
      const x=random()*2048,y=random()*1024;
      c.fillStyle=i%4?'#fbe9bd':'#a2e3ff';
      c.beginPath();c.arc(x,y,.35+random()**5*2.1,0,tau);c.fill();
    }
    for(let i=0;i<27;i++) {
      let x=random()*2048,y=150+random()*716;
      c.lineWidth=1.7;c.strokeStyle='#ffdb8fb5';c.fillStyle='#fff4cc';
      for(let j=0;j<6;j++) {
        c.beginPath();c.moveTo(x,y);
        x+=random()*122-42;y+=random()*132-66;
        c.lineTo(x,y);c.stroke();
        c.beginPath();c.arc(x,y,j%3?3.5:6,0,tau);c.fill();
      }
    }
  });
}

export function makeArchive(camera:PerspectiveCamera,lite:boolean) {
  const scene=new Scene();
  scene.background=new Color(0x080f14);
  scene.environment=workshopReflections();
  scene.environmentIntensity=.71;
  const dust=makeMotes(scene,lite);
  const brass=textureMaterial(finish(0xe7aa5d,.77,.48),'cast-iron',5,1,.004);
  const gold=finish(0xf8cb86,.72,.24), midnight=finish(0x10202a,.61,.31);
  const black=finish(0x201b19,.6,.55), copper=finish(0xa45938,.74,.34);
  const body=group(scene);
  const mount=group(body);
  const globe=place(body,new Mesh(new SphereGeometry(.626,80,48),finish(0xffffff,.26,.39)));
  globe.material.map=celestialChart();
  globe.material.emissiveMap=globe.material.map;
  globe.material.emissive.setHex(0x7eb1bf);
  globe.material.emissiveIntensity=.35;
  const ecliptic=group(body), axis=group(body), dial=group(body);
  const marble = new SphereGeometry(1,32,20);
  function orb(parent:Object3D,x:number,y:number,z:number,r:number,mat:typeof gold) {
    const node=place(parent,new Mesh(marble,mat),x,y,z);
    node.scale.setScalar(r);
    return node;
  }
  // Meridians, graduated drum and tipping ecliptic use independent pivots.
  for(const [node,r,w] of [[dial,1.055,.028],[axis,.855,.018],[ecliptic,.985,.022]] as const) {
    ring(node,r,w,brass);
    ring(node,r-w*1.75,.005,gold);
    ring(node,r+w*1.65,.006,copper);
    for(let i=0;i<120;i++) {
      const a=tau*i/120, major=i%10===0;
      const tick=box(node,major?.058:.018,major?.010:.005,.006,major?gold:black,r*Math.cos(a),r*Math.sin(a),w);
      tick.rotation.z=a;
      if(major) orb(node,r*Math.cos(a),r*Math.sin(a),w+.005,.014,gold);
    }
    batchDetails(node,0);
  }
  const moon=textureMaterial(finish(0xffe7ba,.05,.73),'cast-iron',2,1,.005);
  orb(ecliptic,.985,0,0,.117,moon);
  orb(ecliptic,-.985,0,0,.064,copper);
  const pivot=group(body);
  ring(pivot,.736,.005,gold);
  orb(pivot,0,.736,0,.054,gold);
  const band=place(mount,new Mesh(new CircleGeometry(1.148,128),new MeshBasicMaterial({
    transparent:true,depthWrite:false,side:DoubleSide,map:plate(1024,1024,c=>{
      c.translate(512,512);c.fillStyle='#ffda91';c.font='24px Georgia';c.textAlign='center';
      const numerals=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
      for(let i=0;i<12;i++){c.fillText(numerals[i],0,-487);c.rotate(tau/12)}
    })
  })),0,0,-.012);
  band.renderOrder=2;
  ring(mount,1.148,.012,gold);
  for(const side of [-1,1]){
    cylinder(mount,.07,.16,brass,side*1.15,0,0,32).rotation.z=Math.PI/2;
    cylinder(mount,.084,.052,midnight,side*1.204,0,0,32).rotation.z=Math.PI/2;
    orb(mount,side*1.238,0,0,.053,gold);
  }
  const base=group(body,0,-1.47);
  const profile=[[0,0],[.72,0],[.72,.05],[.68,.079],[.66,.115],[.57,.134],[.54,.18],[.39,.20],[.24,.25],[.17,.29],[.13,.39],[0,.39]];
  place(base,new Mesh(new LatheGeometry(profile.map(([x,y])=>new Vector2(x,y)),80),midnight));
  for(const [r,y] of [[.72,.05],[.68,.09],[.553,.17],[.38,.202],[.158,.30],[.126,.368]]) ring(base,r,.012,brass,0,y).rotation.x=Math.PI/2;
  for(let i=0;i<96;i++){
    const a=i*tau/96;
    box(base,.016,i%8?.036:.068,.012,gold,.695*Math.sin(a),.081,.695*Math.cos(a)).rotation.y=a;
  }
  batchDetails(base,0);batchDetails(mount,0);
  const table=textureMaterial(finish(0x30201b,.22,.63),'leather',19,14,.004);
  box(scene,26,.18,14,table,0,-1.567,0);
  for(const r of [.79,.815,1.31,1.322,1.79])ring(scene,r,.003,brass,0,-1.472,0).rotation.x=Math.PI/2;
  const shade=new MeshBasicMaterial({transparent:true,depthWrite:false,map:plate(256,256,c=>{
    const g=c.createRadialGradient(128,128,0,128,128,128);
    g.addColorStop(0,'#01050aff');g.addColorStop(.56,'#01050ad9');g.addColorStop(1,'#01050a00');
    c.fillStyle=g;c.fillRect(0,0,256,256);
  })});
  place(scene,new Mesh(new PlaneGeometry(2.68,2.25),shade),.07,-1.475,0).rotation.x=-Math.PI/2;
  const sky=plate(1536,1024,c=>{
    const haze=c.createRadialGradient(786,502,12,786,502,620);
    haze.addColorStop(0,'#edbf8f');haze.addColorStop(.18,'#63838d');haze.addColorStop(.52,'#163443');haze.addColorStop(1,'#09151f');
    c.fillStyle=haze;c.fillRect(0,0,1536,1024);
    for(let layer=0;layer<3;layer++){
      c.fillStyle=['#314b586e','#172d388f','#0d1a23ab'][layer];
      for(let i=0;i<54;i++){
        const x=i*31,h=518+layer*39+Math.cos(13*i+layer)*23+Math.sin(i*63)*17;
        c.fillRect(x,h,35,400);
        c.beginPath();c.moveTo(x,h);c.lineTo(x+16,h-(i%7?17:88));c.lineTo(x+35,h);c.fill();
        c.fillRect(x+6,h-29,5,30);
        c.save();c.fillStyle='#ffd5939a';
        for(let j=0;j<15;j++) if(Math.cos(j*75+i*21+layer)>.12)
          c.fillRect(x+5+8*(j%3),h+6+10*Math.floor(j/3),3,5);
        c.restore();
      }
    }
  });
  const horizon=new MeshBasicMaterial({map:sky});
  place(scene,new Mesh(new PlaneGeometry(30,16),horizon),0,.1,-6);
  const windowFrame=group(scene,0,0,-4.9);
  for(const x of [-6,-4,-2,2,4,6]) box(windowFrame,.085,14,.15,midnight,x,0);
  for(const y of [-1.1,1.63,3.35])box(windowFrame,24,.064,.12,midnight,0,y);
  batchDetails(windowFrame,0);
  scene.add(new HemisphereLight(0xc5ecff,0x99684a,.43));
  place(scene,new DirectionalLight(0xffd9a1,2.5),-3,4,3);
  const warm=place(scene,new PointLight(0xffab5a,8,5),-1.55,1.17,.93);
  const cool=place(scene,new PointLight(0x8bdfff,11,5),1.39,.83,-1.25);
  const copies=Array.from(document.querySelectorAll<HTMLElement>('.scene-copy'));
  const exhibits=document.documentElement.dataset.exhibits
    ? archiveExhibits(scene,camera,copies.map((copy,i)=>{
        copy.dataset.surface=['paper','dial','glass'][itinerary[i]];
        const heading=copy.querySelector('h1,h2')!.cloneNode(true) as HTMLElement;
        heading.querySelectorAll('br').forEach(br=>br.replaceWith('\n'));
        return heading.textContent!;
      })) : null;
  let w=1,h=1,stack=false,step=0;
  function layout(view:PerspectiveCamera,width:number,height:number) {
    if(exhibits)return exhibits.layout(view,width,height);
    w=width;h=height;stack=w/h<1.1;
    view.clearViewOffset();view.fov=39;
    view.setViewOffset(w,h,stack?0:-w*.195,stack?h*.214:0,w,h);
    view.updateProjectionMatrix();
  }
  function pose(p:number,_intro:number,t:number,_narrow:boolean,x:number,y:number,_detail:number) {
    step=p;
    const angle=p*tau/10;
    camera.position.set(.55+.29*x+.37*Math.sin(angle),.39+.18*y+.13*Math.sin(angle*2),
      stack?Math.max(7.92,4.38*h/w):Math.max(4.86,5.62*h/w));
    camera.lookAt(0,-.115,0);
    globe.rotation.set(.15,-.33*p+.042*t,-.23);
    dial.rotation.z=-angle;
    mount.rotation.z=-.09;
    axis.rotation.set(.19+.74*Math.sin(angle),.79+.58*Math.cos(angle*2),-.37+.54*Math.sin(angle));
    ecliptic.rotation.set(1.14+.12*Math.cos(angle),.21*Math.cos(angle),.23+.19*Math.sin(angle),'ZYX');
    ecliptic.rotateZ(.62+p*1.19+t*.081);
    pivot.rotation.set(.81,1.09,-.6+p*.74+t*.13);
    if(exhibits) {
      const opening=exhibits.pose(p,x,y);
      // The moon and orbit retract behind the dial before lettering appears.
      ecliptic.scale.setScalar(1-.22*opening);
      ecliptic.position.z=-.25*opening;
      mount.rotation.z+=.27*Math.sin(angle);
      const night=MathUtils.smoothstep(camera.position.x,-1.4,1.5);
      horizon.color.setRGB(1-.81*night,.83-.46*night,.71+.15*night);
      warm.intensity=9.2-6*night;
      cool.intensity=5+12*night;
    }
    dust(t);
  }
  function project() {
    if(exhibits)return exhibits.project();
    const index=Math.round(step),d=step-index;
    const scale=stack?Math.min(.99,w*.89/360,h*.415/282):Math.min(1.65,w*.407/360,h*.74/282);
    const left=stack?(w-360*scale)/2:w*.069;
    const top=(stack?.755:.505)*h-(index===0?141:111)*scale;
    return [{index,opacity:1-MathUtils.smoothstep(Math.abs(d),.12,.5),interactive:Math.abs(d)<.24,
      transform:`translate3d(${left}px,${top-d*82}px,0) scale(${scale})`}];
  }
  return {scene,pose,placards:{layout,project},projectWorkSign:()=>null};
}
