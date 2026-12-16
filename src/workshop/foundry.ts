import { indexBlank } from './rigid-batch';
import { ManualDrive } from './manual-drive';
import { BufferGeometry, Float32BufferAttribute, CatmullRomCurve3, ExtrudeGeometry, LatheGeometry, Mesh, Shape, TorusGeometry, TubeGeometry, Vector2, Vector3, type Material, type Object3D } from 'three';
import { fitting } from './parts-index';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { stockGeometry, highDetail, roundSegments, batchDetails, batchRigid, box, brass, cylinder, dark, darkWood, edge, group, place, steel } from './parts';

// Keep the indexing convention of the other castings so a whole assembly
// can be batched after its fillets and mouldings have been fitted.
export function casting(parent:Object3D,w:number,h:number,d:number,r:number,m:Material,x=0,y=0,z=0){
  const geometry=stockGeometry(`cast:${w}:${h}:${d}:${r}`,()=>{
    const raw=new RoundedBoxGeometry(w,h,d,highDetail()?(r>=.013?3:r>=.004?2:1):1,r);
    const shape=mergeVertices(raw);
    raw.dispose();
    return shape;
  });
  return place(parent,new Mesh(geometry,m),x,y,z);
}

export function turned(parent:Object3D,profile:number[][],m:Material,x=0,y=0,z=0,segments=28){
  const shape=stockGeometry(`turn:${segments}:${profile.join(':')}`,()=>{
    const n=roundSegments(Math.max(...profile.map(point=>point[0])),segments);
    const points:Vector2[]=[],cuts=new Set<number>();
    for(let i=0;i<profile.length;i++){
      const p=new Vector2(...profile[i]);
      // Split the meridian at a true shoulder. A wide flat end must not
      // bend the barrel normal, or the spindle reflects as a pillow.
      if(i&&i+1<profile.length){
        const prev=points[points.length-1],next=new Vector2(...profile[i+1]);
        const a=p.clone().sub(prev).normalize(),b=next.sub(p).normalize();
        if(a.dot(b)<.62||(Math.abs(a.y)<.00001)!==(Math.abs(b.y)<.00001)){
          cuts.add(points.length);points.push(p);
        }
      }
      points.push(p);
    }
    const result=new LatheGeometry(points,n);
    // Sweep in metres before batching. Length along the profile makes
    // the facing cuts concentric on the ends and axial on the shoulders.
    const xy=result.attributes.uv;
    const circumference=2*Math.PI*Math.max(...profile.map(point=>point[0]));
    let arc=0;
    for(let j=0;j<points.length;j++){
      if(j)arc+=points[j].distanceTo(points[j-1]);
      for(let i=0;i<=n;i++)xy.setXY(i*points.length+j,circumference*i/n*1.68,arc*1.68);
    }
    if(cuts.size||points[0].x===0||points.at(-1)!.x===0){
      const idx:number[]=[],stride=points.length;
      for(let i=0;i<n;i++)for(let j=0;j<stride-1;j++){
        if(cuts.has(j))continue;
        const a=i*stride+j,b=a+stride;
        if(points[j].x>0)idx.push(a,b,a+1);
        if(points[j+1].x>0)idx.push(b+1,a+1,b);
      }
      result.setIndex(idx);
    }
    return result;
  });
  return place(parent,new Mesh(shape,m),x,y,z);
}

export function bend(parent:Object3D,points:number[][],r:number,m:Material,steps=16){
  const path=new CatmullRomCurve3(points.map(([x,y,z])=>new Vector3(x,y,z)));
  return place(parent,new Mesh(new TubeGeometry(path,highDetail()?Math.ceil(steps*1.75):steps,r,highDetail()?r>=.02?24:14:7,false),m));
}

export function bead(parent:Object3D,r:number,wire:number,m:Material,x=0,y=0,z=0,segments=32){
  const n=roundSegments(r,highDetail()?segments:32);
  const shape=stockGeometry(`bead:${r}:${wire}:${n}`,()=>new TorusGeometry(r,wire,
    highDetail()?(wire>.005?16:10):6,n));
  return place(parent,new Mesh(shape,m),x,y,z);
}

let slotted:ExtrudeGeometry|undefined;
function screwHead(){
  if(slotted)return slotted;
  const lobes=[0,Math.PI].map(a=>{
    const shape=new Shape();
    shape.absarc(0,0,.936,a+.175,a+Math.PI-.175,false);
    shape.closePath();
    return shape;
  });
  slotted=new ExtrudeGeometry(lobes,{depth:.337,curveSegments:9,
    bevelThickness:.061,bevelSize:.059,bevelSegments:2});
  return indexBlank(slotted);
}

export function screw(parent:Object3D,x:number,y:number,z:number,r:number,angle=0,segments=20){
  const washer=cylinder(parent,r*1.35,r*.36,dark,x,y,z,highDetail()?Math.max(24,segments):12);
  washer.rotation.x=Math.PI/2;
  if(highDetail()){
    // Two rounded shoulders above a recessed drive slot, with a dark seat.
    const shank=cylinder(parent,r,r*.203,dark,x,y,z+r*.208,segments);
    shank.rotation.x=Math.PI/2;
    const head=place(parent,new Mesh(screwHead(),brass),x,y,z+r*.284);
    head.rotation.z=angle;
    head.scale.setScalar(r);
    fitting('screw',washer,shank,head);
  }else{
    const head=cylinder(parent,r,r*.61,brass,x,y,z+r*.33,12);
    head.rotation.x=Math.PI/2;
    const slot=box(parent,r*1.48,r*.265,r*.065,dark,x,y,z+r*.65);
    slot.rotation.z=angle;
    fitting('screw',washer,head,slot);
  }
}

// A stepped foot, cast column and pair of curved knees under the work surface.
export function trestle(parent:Object3D,x:number,lite:boolean){
  const stand=group(parent,x);
  stand.name='Cast trestle';
  casting(stand,.176,.045,.73,.012,dark,0,.024);
  casting(stand,.135,.061,.65,.015,steel,0,.067);
  casting(stand,.134,.06,.73,.009,steel,0,.856);
  for(const sign of [-1,1]){
    const z=.246*sign;
    turned(stand,[[.071,.088],[.071,.116],[.059,.132],[.055,.169],[.038,.408],
      [.047,.702],[.061,.741],[.061,.806],[.074,.825]],steel,0,0,z,16);
    for(const y of [.148,.745])cylinder(stand,.062,.013,brass,0,y,z,16);
    cylinder(stand,.023,.017,edge,0,.054,sign*.34,6);
    if(!lite){
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3;
        cylinder(stand,.008,.52,dark,.04*Math.cos(a),.444,z+.04*Math.sin(a),6);
      }
      bend(stand,[[0,.43,z],[0,.59,z*.83],[0,.737,z*.42],[0,.837,0]],.021,steel);
    }
  }
  cylinder(stand,.024,.5,steel,0,.21).rotation.x=Math.PI/2;
  bead(stand,.061,.012,brass,0,.717).rotation.y=Math.PI/2;
  batchRigid(stand);
}

// Independent of the plate and its slide. Clamped to the front-right apron.
export function vise(parent:Object3D,lite:boolean){
  const body=group(parent,1.17,.833,.471);
  body.name='Bench vice · twin guide bars';
  const rear=group(body);
  const carriage=group(body);
  carriage.name='Bench vice · sliding jaw';
  const shaft=group(carriage);
  shaft.name='Bench vice · lead screw';
  const pitch=.012;
  const drive=new ManualDrive('screw',2.4*Math.PI*2).bind(shaft,1,'z',.056);
  casting(rear,.338,.185,.138,.025,steel,0,0,.029);
  for(const side of [-1,1]){
    const x=.112*side;
    cylinder(carriage,.023,.27,edge,x,0,.144,16).rotation.x=Math.PI/2;
    cylinder(rear,.041,.056,brass,x,0,.099,16).rotation.x=Math.PI/2;
    const jaw=side>0?carriage:rear;
    casting(jaw,.304,.078,.058,.009,dark,0,.138,.09+side*.071);
    box(jaw,.284,.036,.012,edge,0,.159,.09+side*.04);
    for(const y of [.12,.156])screw(carriage,x,y,.194,.009,y*4+side);
  }
  casting(carriage,.312,.164,.079,.018,steel,0,.036,.226);
  cylinder(carriage,.064,.047,dark,0,0,.277,24).rotation.x=Math.PI/2;
  for(const frame of [rear,carriage])batchDetails(frame,0);
  turned(shaft,[[0,0],[.056,0],[.056,.014],[.04,.019],[.039,.049],[.048,.054],[.048,.066],[0,.066]],
    brass,0,0,.293).rotation.x=Math.PI/2;
  if(!lite){
    const thread=Array.from({length:145},(_,i)=>[.036*Math.cos(i*Math.PI/6),.036*Math.sin(i*Math.PI/6),.053+pitch*i/12]);
    bend(shaft,thread,.003,brass,144);
    cylinder(shaft,.034,.153,steel,0,0,.126).rotation.x=Math.PI/2;
  }
  const lever=group(shaft,0,0,.324);
  lever.rotation.z=.59;
  cylinder(lever,.012,.424,edge,0,-.04,0,12);
  for(const y of [-.254,.174])turned(lever,[[0,-.027],[.018,-.025],[.027,-.014],[.029,0],[.024,.017],[.014,.022],[0,.024]],brass,0,y,0,16);
  batchRigid(shaft);
  return ()=>{
    // One revolution of the visible helix advances the jaw by one pitch.
    // The stops leave positive daylight between the inserts in either direction.
    shaft.rotation.z=drive.read(0);
    carriage.position.z=shaft.rotation.z*pitch/(2*Math.PI);
  };
}

// A fitted box of calibration weights next to the governor, with the two
// smallest sockets empty and one matching weight out on the desk.
export function weights(parent:Object3D,lining:Material,lite:boolean){
  const tray=group(parent,.658,1.033,.046);
  tray.name='Mass standards · walnut case';
  tray.rotation.y=-.145;
  casting(tray,.418,.089,.249,.012,darkWood,0,.045);
  casting(tray,.393,.012,.226,.006,lining,0,.089);
  for(const s of [-1,1]){
    box(tray,.032,.038,.012,brass,s*.171,.067,.126);
    cylinder(tray,.012,.066,brass,s*.124,.091,-.123,12).rotation.z=Math.PI/2;
  }
  const lid=group(tray,0,.091,-.123);
  lid.rotation.x=-.37;
  casting(lid,.412,.24,.028,.008,darkWood,0,.12,0);
  box(lid,.374,.202,.011,lining,0,.12,.016);
  for(const side of [-1,1]){
    box(lid,.364,.004,.003,brass,0,.12+.095*side,.023);
    box(lid,.004,.191,.003,brass,.18*side,.12,.023);
    bend(tray,[[side*.198,.082,.024],[side*.196,.139,-.069],[side*.196,.19,-.156]],.005,brass);
  }
  for(let j=0;j<5;j++){
    const a=j*Math.PI/5;
    box(lid,.101,.004,.004,brass,0,.12,.026).rotation.z=a;
  }
  bead(lid,.044,.003,brass,0,.12,.026);
  for(let i=0;i<8;i++){
    const x=(i%4-1.5)*.094,z=i<4?-.05:.056,r=.043-.0027*i;
    cylinder(tray,r,.005,dark,x,.097,z,18);
    if(i===6)continue;
    const weight=group(tray,i===7?-.142:x,i===7?.001:.099,i===7?.195:z);
    weight.scale.setScalar(r/.043);
    turned(weight,[[0,0],[.041,0],[.041,.009],[.038,.013],[.038,.057],[.036,.062],[.016,.065],
      [.011,.077],[.018,.082],[.018,.091],[.012,.096],[0,.096]],brass,0,0,0,lite?12:24);
    if(!lite)bead(weight,.038,.0016,dark,0,.045).rotation.x=Math.PI/2;
  }
  batchRigid(tray);
}

// Cast scroll brackets and a retaining band. Leave the throat of the moving
// rack open so its guide can travel behind the bracket.
export function journal(parent:Object3D,x:number,y:number,z:number,r:number,m:Material){
  const end=group(parent,x,y,z);
  turned(end,[[0,-.036],[r,-.036],[r,0],[r*.96,.008],[r*.82,.008],
    [r*.78,.018],[r*.62,.018],[r*.58,.03],[0,.03]],m,0,0,0,highDetail()&&r>.07?64:28).rotation.x=Math.PI/2;
  bead(end,r*.83,.004,brass,0,0,.011);
  bead(end,r*.55,.004,dark,0,0,.032,r>.07?48:32);
  cylinder(end,r*.34,.04,brass,0,0,.04,8).rotation.x=Math.PI/2;
  for(let j=0;j<6;j++){
    const a=j*Math.PI/3;
    screw(end,r*.70*Math.sin(a),r*.70*Math.cos(a),.019,r*.065,a);
  }
}

// Extrude a foundry pattern along Z. Canvas-style arcs in the section
// round the *load path*, while the small chamfer belongs to the sawn
// ends. Caps have their own vertices, domains are in metres after batching.
export function section(parent:Object3D,profile:Shape,depth:number,material:Material,
  x=0,y=0,z=0,chamfer=.00065) {
  const bevel=highDetail()?Math.min(chamfer,depth*.18):0;
  const geometry=new ExtrudeGeometry(profile,{
    depth:depth-2*bevel,curveSegments:highDetail()?7:3,bevelEnabled:bevel>0,
    bevelThickness:bevel,bevelSize:bevel*.64,bevelSegments:1,
  });
  geometry.translate(0,0,-depth/2+bevel);
  const {uv}=geometry.attributes;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*1.7,uv.getY(i)*1.7);
  return place(parent,new Mesh(indexBlank(geometry),material),x,y,z);
}

// Sand-cast rail or gusset, starting at the mounting plane. The webs
// widen smoothly at both flanges without rounding the sliding face.
export function castRib(parent:Object3D,width:number,height:number,length:number,m:Material,x=0,y=0,z=0) {
  const w=width/2,h=height,f=Math.min(h*.164,.021),a=w*.56,b=w*.845;
  const r=Math.min(w*.222,.014,height*.118);
  const shape=new Shape();
  shape.moveTo(-w,0);shape.lineTo(w,0);
  shape.lineTo(w,f*.62);shape.quadraticCurveTo(w,f,w-r*.5,f);
  shape.lineTo(a+r,f);shape.quadraticCurveTo(a,f,a,f+r);
  shape.lineTo(a,h-f-r);shape.quadraticCurveTo(a,h-f,a+r,h-f);
  shape.lineTo(b,h-f);shape.lineTo(b,h-.003);shape.lineTo(b-.003,h);
  shape.lineTo(.003-b,h);shape.lineTo(-b,h-.003);shape.lineTo(-b,h-f);
  shape.lineTo(-a-r,h-f);shape.quadraticCurveTo(-a,h-f,-a,h-f-r);
  shape.lineTo(-a,f+r);shape.quadraticCurveTo(-a,f,-a-r,f);
  shape.lineTo(-w+r*.5,f);shape.quadraticCurveTo(-w,f,-w,.62*f);shape.closePath();
  return section(parent,shape,length,m,x,y,z,.0009);
}

// Press-braked U: continuous material through both bends and a visible
// wall on each cut. The centre stays open along the entire run.
export function foldedSheet(parent:Object3D,w:number,h:number,depth:number,t:number,m:Material,x=0,y=0,z=0) {
  const a=w*.5,r=Math.min(t*2.4,h*.64,w*.22);
  const s=new Shape();
  s.moveTo(-a,h);s.lineTo(-a,r);s.quadraticCurveTo(-a,0,-a+r,0);s.lineTo(a-r,0);
  s.quadraticCurveTo(a,0,a,r);s.lineTo(a,h);s.lineTo(a-t,h);s.lineTo(a-t,r);
  s.quadraticCurveTo(a-t,t,a-r,t);s.lineTo(-a+r,t);s.quadraticCurveTo(-a+t,t,-a+t,r);
  s.lineTo(-a+t,h);s.closePath();
  return section(parent,s,depth,m,x,y,z,Math.min(.00034,t*.09));
}

// Turned annular insert. Cut faces stay flat and the two chamfers
// surround a real bore even when the axle has been removed.
export function machinedEnd(parent:Object3D,outer:number,bore:number,depth:number,m:Material,x=0,y=0,z=0,segments=48) {
  const d=depth*.5,f=Math.min(.001,depth*.14,(outer-bore)*.19);
  return turned(parent,[[bore+f,-d],[outer-f,-d],[outer,-d+f],[outer,d-f],[outer-f,d],
    [bore+f,d],[bore,d-f],[bore,-d+f],[bore+f,-d]],m,x,y,z,highDetail()?segments:20);
}

// Thread flanks are swept around an arbor at a fixed lead. The crest
// feathers into each plain neck over 0.55 turns. r is the root radius.
export function thread(parent:Object3D,r:number,pitch:number,turns:number,m:Material,x=0,y=0,z=0) {
  const n=highDetail()?56:22,steps=Math.round(n*turns);
  const key='thread:'+r+':'+pitch+':'+steps;
  const geo=stockGeometry(key,()=>{
    const pos:number[]=[],uv:number[]=[],index:number[]=[];
    const profile=[[-.414,-.025],[-.211,.526],[-.114,.597],[.114,.597],[.211,.526],[.414,-.025]];
    const count=profile.length;
    for(let i=0;i<=steps;i++){
      const t=i/n,a=t*2*Math.PI;
      const end=Math.min(1,Math.min(t,turns-t)/.55);
      const ease=end*end*(3-2*end);
      for(let j=0;j<count;j++){
        const [height,delta]=profile[j];
        const radius=r+pitch*(delta*ease-.024*(1-ease));
        pos.push(radius*Math.sin(a),pitch*(t+height),radius*Math.cos(a));
        uv.push(t/turns,.25+height*.4);
        if(i&&j){
          const k=i*count+j;
          index.push(k-count-1,k-1,k,k-count-1,k,k-count);
        }
      }
    }
    const blank=new BufferGeometry();
    blank.setAttribute('position',new Float32BufferAttribute(pos,3));
    blank.setAttribute('uv',new Float32BufferAttribute(uv,2));
    blank.setIndex(index);blank.computeVertexNormals();
    return blank;
  });
  return place(parent,new Mesh(geo,m),x,y,z);
}
