import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, PlaneGeometry, SRGBColorSpace, Vector3, type Material, type Object3D } from 'three';
import { bend, casting } from './foundry';
import { box, brass, cylinder, dark, darkWood, finish, group, place, steel } from './parts';
import { mount, type Mount } from './parts-index';

// One index for the whole bay. A numbered volume belongs to the case
// carrying the same device (gear, coil, or pressure head). Keep the paper,
// printed spines and gilt rules batchable across each sector.
export function storeIndex(){
  const sheet=document.createElement('canvas');
  sheet.width=1024;sheet.height=512;
  const ctx=sheet.getContext('2d')!;
  const sets=[['#e7d2a3','#493324'],['#164544','#e5c68b'],['#8f3424','#f5daa1']];
  for(const [series,[ground,ink]] of sets.entries()){
    for(let i=0;i<8;i++){
      ctx.save();ctx.translate(i*128,series*160);
      ctx.fillStyle=ground;ctx.fillRect(0,0,128,160);
      ctx.fillStyle=ctx.strokeStyle=ink;ctx.lineWidth=3;
      ctx.strokeRect(10,10,108,140);ctx.lineWidth=1.6;ctx.strokeRect(15,15,98,130);
      ctx.save();ctx.translate(64,56);ctx.lineWidth=4;
      const arc=(r:number)=>{ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();};
      if(series===0){
        arc(21);arc(8);
        for(let j=0;j<12;j++){ctx.fillRect(-3,-29,6,8);ctx.rotate(Math.PI/6);}
      }else if(series===1){
        for(let j=0;j<5;j++){
          ctx.beginPath();ctx.ellipse((j-2)*10,0,9,22,.13,0,Math.PI*2);ctx.stroke();
        }
      }else{
        arc(25);ctx.beginPath();ctx.moveTo(-5,5);ctx.lineTo(14,-14);ctx.stroke();
        for(let j=-2;j<=2;j++){ctx.save();ctx.rotate(j*.75);ctx.fillRect(-1.7,-22,3.4,5);ctx.restore();}
      }
      ctx.restore();
      ctx.fillRect(28,91,72,2);ctx.textAlign='center';ctx.font='bold 38px Georgia, serif';
      ctx.fillText(String(i+1).padStart(2,'0'),64,131);ctx.restore();
    }
  }
  const map=new CanvasTexture(sheet);
  map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const label=finish(0xffffff,.04,.69);
  label.name='Stores · matched volume and tray';label.map=map;
  function print(geometry:BufferGeometry,series:number,serial:number){
    const uv=geometry.attributes.uv;
    for(let i=0;i<uv.count;i++){
      uv.setXY(i,(128*(serial%8)+4+120*uv.getX(i))/1024,1-(160*series+156-152*uv.getY(i))/512);
    }
  }
  return {label,print};
}
type Index=ReturnType<typeof storeIndex>;

// A rabbet, the bevel of the raised field and a recessed centre are cut
// into one board. Metric UVs are fixed before rotating the cabinet bay.
function field(parent:Object3D,w:number,h:number,t:number,m:Material,seed:number) {
  const a=w*.5,b=h*.5,r=Math.min(.014,h*.063);
  const positions:number[]=[],uv:number[]=[],idx:number[]=[];
  const point=(d:number,z:number,i:number)=>new Vector3((i===0||i===3?-1:1)*(a-d),(i<2?-1:1)*(b-d),z);
  const quad=(p:Vector3[],axis=2)=>{
    const k=positions.length/3;
    for(const v of p){
      positions.push(v.x,v.y,v.z);
      const s=axis===0?v.z:v.x, q=axis===1?v.z:v.y;
      uv.push(.48+.12*Math.sin(seed*31)+s*.734,.51+.16*Math.cos(seed*7)+q*1.42);
    }
    idx.push(k,k+1,k+2,k,k+2,k+3);
  };
  const profile=[[0,0],[0,t-.002],[.002,t],[r,t],[r+.004,t-.0036]];
  for(let k=1;k<profile.length;k++){
    const [a,z]=profile[k-1],[b,y]=profile[k];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      quad([point(a,z,i),point(a,z,j),point(b,y,j),point(b,y,i)],k===1?1-i%2:2);
    }
  }
  quad([0,1,2,3].map(i=>point(r+.004,t-.0036,i)));
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(idx);geometry.computeVertexNormals();
  return place(parent,new Mesh(geometry,m));
}

export function fixedPanel(p:Object3D,name:string,back:Mount|null,x:number,y:number,z:number,
  w:number,h:number,m:Material,seed:number) {
  const panel=group(p,x,y,z);
  panel.name=name;
  box(panel,w+.006,h+.006,.003,dark,0,0,.0015);
  field(panel,w,h,.017,m,seed).position.z=.003;
  const l=Math.min(w*.38,.131),height=Math.min(h*.37,.048);
  box(panel,l,height,.003,brass,0,0,.0179);
  box(panel,l-.012,height-.01,.002,dark,0,0,.0204);
  // A stamped inventory mark, flush rivets and a narrow seam. No pull.
  for(let i=0;i<1+Math.abs(seed)%4;i++)box(panel,.005,.013,.001,brass,-l*.31+i*.011,0,.0219);
  for(const s of [-1,1]){
    const u=s*(w/2-Math.min(.024,h*.19));
    cylinder(panel,.0065,.0024,brass,u,0,.0176,12).rotation.x=Math.PI/2;
    box(panel,.009,.0016,.00065,dark,u,0,.01894).rotation.z=y*23+s;
  }
  const joint=mount({name,acoustic:'silent'},back,panel);
  joint.handling='fixed';
  return panel;
}

// Two independent feet carry the bail. The centre can take four fingers
// with 35 mm of free space behind the grip.
export function toolCase(p:Object3D,x:number,y:number,body:Material,lite:boolean,
  index:Index,series:number,serial:number){
  const unit=group(p,x,y,.217);
  casting(unit,.476,.288,.19,.0035,body);
  for(const s of [-1,1]){
    const dx=.106*s;
    cylinder(unit,.028,.009,brass,dx,.019,.0995,24).rotation.x=Math.PI/2;
    cylinder(unit,.014,.021,steel,dx,.019,.1145,18).rotation.x=Math.PI/2;
    if(!lite)for(const dy of [-.019,.019])
      cylinder(unit,.004,.003,dark,dx,.019+dy,.1055,10).rotation.x=Math.PI/2;
  }
  bend(unit,[[-.106,.019,.124],[-.103,.009,.143],[-.078,-.011,.15],
    [0,-.019,.152],[.078,-.011,.15],[.103,.009,.143],[.106,.019,.124]],.009,brass,lite?8:13);
  if(!lite){
    // The lid seam turns the corner. A rolled rim catches light above
    // the dark rebate, without changing the handle or the carrying feet.
    box(unit,.473,.007,.0014,dark,0,.077,.0957);
    box(unit,.473,.0028,.0018,brass,0,.082,.0959);
    for(const s of [-1,1]){
      box(unit,.0012,.007,.188,dark,s*.2386,.077);
      box(unit,.0016,.0028,.188,brass,s*.2388,.082);
    }
    const mark=new PlaneGeometry(.038,.0475);
    index.print(mark,series,serial);
    place(unit,new Mesh(mark,index.label),-.077,.111,.09535);
    for(const s of [-1,1]){
      box(unit,.033,.055,.009,brass,s*.173,.071,.0995);
      box(unit,.021,.036,.006,steel,s*.173,.067,.107);
      box(unit,.053,.041,.009,brass,s*.146,.075,-.0995);
      cylinder(unit,.0054,.059,steel,s*.146,.075,-.104,12).rotation.z=Math.PI/2;
    }
  }
  return unit;
}

export function folio(p:Object3D,x:number,y:number,h:number,cover:Material,paper:Material,seed:number,lite:boolean,
  index:Index,series:number,serial:number){
  const book=group(p,x,y,.225+.004*Math.sin(seed*7)),d=.194+.011*Math.sin(seed);
  if(lite)box(book,.064,h-.012,d-.012,paper,0,h*.5,-.001);
  for(const s of [-1,1])box(book,.006,h,d,cover,s*.035,h*.5);
  // Round the spine and wrap the headbands and ticket over the same
  // crown. The cloth returns to the signatures under the projecting
  // boards. The head and tail of a removed book are real closed cuts.
  const layers=lite?4:10;
  function binding(y:number,w:number,height:number,lift:number,m:Material,back?:number){
    const pos:number[]=[],uv:number[]=[],index:number[]=[];
    const sag=(x:number)=>d*.5+.009*Math.cos(Math.PI*x/.076)+lift;
    for(let j=0;j<=1;j++)for(let i=0;i<=layers;i++){
      const u=i/layers,x=(u-.5)*w;
      pos.push(x,y+j*height,sag(x));uv.push(u,j);
      if(i&&j)index.push(i-1,i,i+layers,i+layers,i,i+layers+1);
    }
    const quad=(a:number,b:number,c:number,e:number)=>{
      const n=pos.length/3;
      for(const k of [a,b,c,e])pos.push(pos[k*3],pos[k*3+1],pos[k*3+2]);
      uv.push(0,0,1,0,1,1,0,1);
      index.push(n,n+1,n+2,n+2,n+3,n);
    };
    const step=layers+1,depth=step*2;
    for(let j=0;j<2;j++)for(let i=0;i<=layers;i++){
      const u=i/layers,x=(u-.5)*w;
      pos.push(x,y+height*j,back??sag(x)-lift-.0001);uv.push(u,j);
      if(i&&j)index.push(depth+i-1,depth+i+layers,depth+i,depth+i+layers,depth+i+layers+1,depth+i);
    }
    for(let i=0;i<layers;i++){
      quad(i,i+depth,i+depth+1,i+1);
      quad(i+step,i+step+1,i+step+depth+1,i+step+depth);
    }
    quad(0,step,step+depth,depth);
    quad(layers,layers+depth,layers+step+depth,layers+step);
    const cloth=new BufferGeometry();
    cloth.setAttribute('position',new Float32BufferAttribute(pos,3));
    cloth.setAttribute('uv',new Float32BufferAttribute(uv,2));
    cloth.setIndex(index);cloth.computeVertexNormals();
    place(book,new Mesh(cloth,m));
    return cloth;
  }
  binding(0,.076,h,0,cover,d*.5-(lite?.007:.008));
  const yTicket=h*[.635,.573,.67][series];
  const ticket=binding(yTicket-.036,.0576,.072,.0013,index.label);
  index.print(ticket,series,serial);
  if(!lite){
    for(const t of [.08,.39,.812,.923]){
      const band=t===.08||t===.923?brass:cover;
      binding(h*t-.002,.071,.004,.0021,band);
    }
    // Offset gilt tooling follows the cloth around the shoulder. A
    // recessed joint and headband separate the covers from the cut edge.
    for(const s of [-1,1]){
      box(book,.0025,h-.009,.0022,darkWood,s*.034,h*.5,d*.5+.0021);
      binding(yTicket+s*.042-.0009,.059,.0018,.0016,brass);
    }
    box(book,.061,.003,.005,brass,0,h-.004,d*.5-.006);
    // Give the exposed fore-edge a shallow hollow and stagger the signatures.
    for(let i=0;i<5;i++){
      const s=i-2;
      box(book,.0128,h-.012-.0011*Math.sin(i+seed),d-.014+.0013*s*s,paper,
        s*.0128,h*.5,-.001-.00065*s*s);
    }
  }
  return book;
}
