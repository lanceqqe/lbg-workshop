import {
  CanvasTexture, CircleGeometry, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry,
  SRGBColorSpace, Vector3, type Object3D, type PerspectiveCamera,
} from 'three';
import { batchDetails, box, cylinder, finish, group, place, ring } from './parts';
import { projectiveTransform } from './placards';

export const itinerary = [0,1,2,1,0,2,1,2,0,1];
const tau=2*Math.PI;
const {smoothstep,lerp}=MathUtils;
function texture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void) {
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d')!);
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=8;
  return map;
}

function stationery(mode:number) {
  return texture(1200,1000,c=>{
    const paper=mode===0, dial=mode===1;
    const wash=c.createRadialGradient(570,365,50,600,500,724);
    wash.addColorStop(0,paper?'#f4dfad':dial?'#264044':'#093858');
    wash.addColorStop(.68,paper?'#e0bd85':dial?'#0a2026':'#051d37');
    wash.addColorStop(1,paper?'#946441':'#04101c');
    c.fillStyle=wash;c.fillRect(0,0,1200,1000);
    let seed=1747;
    const rand=()=> (seed=Math.imul(seed,16807)>>>0)/4294967296;
    for(let i=0;i<65000;i++) {
      c.fillStyle=i%2?'#28120414':'#fff3c314';
      c.fillRect(rand()*1200,rand()*1000,rand()*3,.5+rand()*2);
    }
    c.strokeStyle=paper?'#703b2380':dial?'#c6a37277':'#81dfff66';
    c.lineWidth=2;
    if(!dial) {
      for(const d of [28,38]) c.strokeRect(d,d,1200-2*d,1000-2*d);
      for(const x of [0,1200]) for(const y of [0,1000]){
        c.save();c.translate(x,y);c.scale(x?-1:1,y?-1:1);
        c.stroke(new Path2D('M 38 164 L 66 135 L 66 90 Q 66 66 91 66 L 135 66 L 164 38 M 38 97 Q 106 106 97 38 M 28 75 L 75 28'));
        c.restore();
      }
    }
    c.save();c.translate(600,500);
    if(dial)c.scale(1.2,1);
    const r=dial?478:412;
    if(dial) {
      for(const radius of [398,402,444,472,481]){
        c.beginPath();c.arc(0,0,radius,0,tau);c.stroke();
      }
      c.fillStyle='#f5d292';c.textAlign='center';c.font='26px Georgia';
      for(let i=0;i<180;i++){
        c.fillRect(-1,-r,2,i%5?9:24);
        if(i%15===0)c.fillText(['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][i/15],0,-412);
        c.rotate(tau/180);
      }
    } else {
      c.globalAlpha=.23;
      for(let i=-12;i<=12;i++) {
        c.beginPath();c.ellipse(0,0,Math.max(.1,Math.abs(i)*34),r,0,0,tau);c.stroke();
        c.beginPath();c.ellipse(0,0,r,Math.max(.1,Math.abs(i)*34),0,0,tau);c.stroke();
      }
      c.globalAlpha=.85;
      for(const y of [-394,394]) {
        c.beginPath();c.moveTo(-210,y);c.lineTo(-26,y);c.moveTo(26,y);c.lineTo(210,y);c.stroke();
        c.save();c.translate(0,y);c.rotate(Math.PI/4);c.strokeRect(-10,-10,20,20);c.restore();
      }
    }
    c.restore();
    if(mode===2) {
      for(let i=0;i<450;i++){
        const x=rand()*1200,y=rand()*1000;
        c.fillStyle='#9edeff99';c.beginPath();c.arc(x,y,rand()*1.8,0,tau);c.fill();
      }
    }
  });
}

export function archiveExhibits(scene:Object3D,camera:PerspectiveCamera,headings:string[]) {
  const brass=finish(0xd69a50,.77,.31),gold=finish(0xffd391,.71,.27);
  const iron=finish(0x142127,.66,.34), leather=finish(0x462518,.1,.6);
  const cyan=finish(0x558ea2,.35,.24);
  cyan.emissive.setHex(0x459bba);
  const roots=[group(scene,-2.17,-.27,.82),group(scene,0,0,1.18),group(scene,2.17,-.27,.82)];
  const [atlas,clock,glass]=roots;
  const faces=roots.map((parent,i)=>{
    const paper=i===0, dial=i===1;
    const stock=finish(0xffffff,paper?0:.16,paper?.93:.49);
    stock.map=stationery(i);
    if(i===2) {
      stock.transparent=true;
      stock.opacity=.92;
      stock.roughness=.24;
    }
    stock.emissiveMap=stock.map;
    stock.emissive.setScalar(paper?.32:.58);
    const surface=group(parent);
    const geom=dial?new CircleGeometry(.985,128):new PlaneGeometry(2.15,1.79);
    place(surface,new Mesh(geom,stock));
    return surface;
  });
  // A map stretched between turned rollers and a brass easel.
  const rollers:Object3D[]=[];
  for(const s of [-1,1]){
    const roller=group(atlas,0,.898*s,.005);
    rollers.push(roller);
    cylinder(roller,.055,2.27,leather,0,0,0,36).rotation.z=Math.PI/2;
    for(const side of [-1,1]){
      for(const [x,r,w] of [[1.08,.067,.044],[1.132,.079,.046],[1.179,.048,.05]]) {
        cylinder(roller,r,w,brass,x*side).rotation.z=Math.PI/2;
      }
      box(roller,.009,.009,.11,gold,side*1.128,.055);
    }
    batchDetails(roller,0);
    cylinder(atlas,.027,.28,brass,.898*s,-1.025,-.084);
    cylinder(atlas,.05,.065,iron,.898*s,-.95,-.084);
    cylinder(atlas,.108,.065,iron,.898*s,-1.173,-.09);
    cylinder(atlas,.087,.035,gold,.898*s,-1.13,-.09);
  }
  box(faces[0],2.148,1.78,.03,leather,0,0,-.018);
  batchDetails(atlas,0);
  // Recessed enamel face with an independently indexed chapter ring.
  cylinder(clock,1.018,.107,iron,0,0,-.058,96).rotation.x=Math.PI/2;
  const pedestal=group(scene,0,-1.405,1.18);
  box(pedestal,1.01,.132,.245,iron);
  box(pedestal,1.02,.012,.248,brass,0,.051);
  for(const s of [-1,1]) {
    cylinder(pedestal,.049,.35,brass,.31*s,.17,-.021);
    cylinder(pedestal,.073,.058,iron,.31*s,.32,-.021);
    for(let j=0;j<5;j++)box(pedestal,.01,.047,.006,gold,s*(.12+j*.07),.003,.124);
  }
  batchDetails(pedestal,0);
  const scale=group(clock);
  for(const [r,t] of [[.982,.016],[1.012,.022],[1.058,.008],[1.097,.014]]) ring(scale,r,t,brass);
  for(let j=0;j<120;j++) {
    const a=j*tau/120;
    box(scale,j%10?.037:.081,j%10?.006:.014,.01,gold,1.055*Math.cos(a),1.055*Math.sin(a),.009).rotation.z=a;
    if(j%10===0)cylinder(scale,.022,.026,brass,1.056*Math.cos(a),1.056*Math.sin(a),.022,16).rotation.x=Math.PI/2;
  }
  batchDetails(scale,0);
  // Slide gate, slotted columns, glowing edges and three condenser lenses.
  const gate=group(glass);
  for(const s of [-1,1]) {
    box(gate,.075,1.98,.13,iron,1.113*s,0,-.04);
    box(gate,.015,1.9,.025,gold,1.118*s,0,.035);
    box(gate,.009,1.765,.009,cyan,1.069*s,0,.013);
    box(gate,2.26,.044,.08,brass,0,.914*s,-.023);
    cylinder(glass,.062,.3,brass,1.112*s,-1.04,-.04);
    cylinder(glass,.135,.07,iron,1.112*s,-1.17,-.04);
    for(const y of [-.84,.84]) {
      cylinder(gate,.059,.03,brass,1.113*s,y,.058,24).rotation.x=Math.PI/2;
      box(gate,.061,.009,.006,iron,1.113*s,y,.075).rotation.z=s*.7;
    }
  }
  batchDetails(gate,0);
  box(glass,2.39,.195,.32,iron,0,-1.101,-.05);
  for(const y of [-1.19,-1.016]) box(glass,2.4,.012,.343,brass,0,y,-.05);
  for(const s of [-1,1]) for(let i=0;i<11;i++){
    box(glass,.006,.086,.01,brass,(.61+i*.043)*s,-1.1,.113);
  }
  for(const x of [-.31,0,.31]) {
    cylinder(glass,.102,.2,brass,x,-1.074,.088).rotation.x=Math.PI/2;
    cylinder(glass,.074,.02,cyan,x,-1.074,.193).rotation.x=Math.PI/2;
    ring(glass,.081,.009,gold,x,-1.074,.208);
  }
  batchDetails(glass,0);
  const reticle=group(faces[2],0,0,.002);
  for(let i=0;i<96;i++){
    const a=i*tau/96;
    box(reticle,i%8?.018:.044,.002,.0009,cyan,.765*Math.cos(a),.765*Math.sin(a),0).rotation.z=a;
  }
  batchDetails(reticle,0);
  const widths=[1.84,1.41,1.84];
  const rose=group(clock,0,-.56,.016);
  ring(rose,.106,.004,brass);
  ring(rose,.082,.002,gold);
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    box(rose,i%2?.047:.092,.006,.004,gold,.058*Math.cos(a),.058*Math.sin(a),0).rotation.z=a;
  }
  batchDetails(rose,0);
  // Ink is a WebGL texture on the physical face. A coincident HTML heading
  // remains available for selection, keyboard navigation and screen readers.
  // Only the nearest chapter needs a printed title. Reuse one canvas across all stops.
  const map=texture(1440,1128,()=>{});
  const ink=new MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  const type=place(atlas,new Mesh(new PlaneGeometry(1,282/360),ink),0,0,.004);
  type.renderOrder=4;
  let printed=-1;
  function print(index:number) {
    if(printed===index)return;
    printed=index;
    const kind=itinerary[index];
    faces[kind].add(type);
    type.scale.setScalar(widths[kind]);
    const c=map.image.getContext('2d')!;
    c.setTransform(4,0,0,4,0,0);
    c.clearRect(0,0,360,282);
    c.textAlign='center';c.textBaseline='middle';
    c.fillStyle=kind===0?'#331d15':kind===1?'#ffe6b9':'#e0f6ff';
    const lines=headings[index].split('\n');
    let font=index?43:49;
    c.font=font+'px Georgia';
    while(lines.some(line=>c.measureText(line).width>342)) c.font=(--font)+'px Georgia';
    lines.forEach((line,i)=>c.fillText(line,180,index?92:76+i*45));
    map.needsUpdate=true;
  }
  let step=0,w=1,h=1;
  const point=new Vector3();
  function layout(view:PerspectiveCamera,width:number,height:number) {
    w=width;h=height;view.clearViewOffset();view.fov=39;view.aspect=w/h;view.updateProjectionMatrix();
  }
  function pose(p:number,x:number,y:number) {
    step=p;
    const i=Math.floor(p),j=Math.min(9,i+1),f=smoothstep(p-i,.07,.93);
    const a=itinerary[i],b=itinerary[j],near=Math.round(p);
    const transit=Math.sin(f*Math.PI);
    const mix=(values:number[])=>lerp(values[a],values[b],f);
    const cx=mix([-2.17,0,2.17]),cy=mix([-.27,0,-.27]),cz=mix([.82,1.18,.82]);
    const spread=smoothstep(w/h,.84,1.72);
    const distance=Math.max(mix([3.94,3.78,3.94]),mix([3.91,3.42,3.91])*h/w);
    const side=mix([1,0,-1]);
    const arc=side*(.55+.95*spread)+.13*Math.sin(p*1.86);
    camera.position.set(cx+arc+x*.26,cy+.39+y*.18+transit*.91+.14*Math.sin(p*2.1),
      cz+distance+transit*1.17);
    camera.lookAt(cx+side*(.05+.99*spread),cy+transit*.19,cz);
    atlas.rotation.y=.17;glass.rotation.y=-.17;
    const weight=(kind:number)=>(a===kind?1-f:0)+(b===kind?f:0);
    const opening=smoothstep(weight(1),.075,.73);
    clock.visible=opening>.002;
    // Rigid frames slide into slots below the table. Only the paper winds up.
    clock.position.y=-2.63*(1-opening);
    pedestal.position.y=-1.405-.5*(1-opening);
    scale.rotation.z=-p*tau/10;
    rose.rotation.z=p*.71;
    const sheet=smoothstep(weight(0),.04,.71);
    const slide=smoothstep(weight(2),.04,.71);
    faces[0].scale.y=Math.max(.001,sheet);
    faces[0].position.y=-.89*(1-sheet);
    faces[0].visible=sheet>.001;
    gate.position.y=faces[2].position.y=-2.24*(1-slide);
    gate.visible=faces[2].visible=slide>.001;
    reticle.rotation.z=p*.54;
    rollers[1].position.y=-.766+1.664*sheet;
    rollers[1].rotation.x=-sheet*26;
    rollers[0].rotation.x=sheet*26;
    // Keep closed side rails outside the dial. The central mechanism stays visible.
    atlas.position.x=-2.17-.45*(1-sheet);
    glass.position.x=2.17+.45*(1-slide);
    print(near);
    ink.opacity=1-smoothstep(Math.abs(p-near),.18,.43);
    type.visible=ink.opacity>.005;
    return opening;
  }
  function project(){
    const index=Math.round(step);
    const opacity=type.material.opacity;
    if(opacity<.005)return [];
    camera.updateMatrixWorld();
    type.updateWorldMatrix(true,false);
    const corners=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([x,y])=>{
      point.set(x/2,y*141/360,0).applyMatrix4(type.matrixWorld).project(camera);
      return {x:(point.x+1)*w/2,y:(1-point.y)*h/2};
    });
    const transform=projectiveTransform(corners,360,282);
    return transform?[{index,transform,opacity,interactive:Math.abs(step-index)<.17}]:[];
  }
  return {layout,pose,project};
}
