import { mount } from './parts-index';
import { ManualDrive } from './manual-drive';
import { respond } from './interaction';
import { bead, turned } from './foundry';
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, Sprite, SRGBColorSpace, TorusGeometry, type Material, type Object3D } from 'three';
import { lampHalo } from './gallery';
import { batchRigid, box, brass, cylinder, dark, edge, finish, group, place, steel } from './parts';
import type { Trade } from './bench-mechanism';

const names={1:'MEDALLIONS',2:'INDUCTION',4:'ROLLING MILL',7:'LETTERPRESS',9:'TURNING'};

function makersPlate(parent:Object3D,id:Trade,x:number,y:number,z:number,width:number) {
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=112;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#182827';ctx.fillRect(0,0,512,112);
  ctx.strokeStyle=ctx.fillStyle='#ffd593';
  ctx.lineWidth=4;ctx.strokeRect(6,6,500,100);
  ctx.lineWidth=1.5;ctx.strokeRect(13,13,486,86);
  ctx.textAlign='center';ctx.font='bold 42px Georgia';
  ctx.fillText(names[id],256,57,406);
  ctx.font='22px Georgia';ctx.fillText('—   №  0'+id+'   —',256,87);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const face=finish(0xffedcb,.33,.46);face.map=map;face.emissiveMap=map;face.emissiveIntensity=.32;face.emissive.setHex(0xffdea2);
  const start=parent.children.length;
  box(parent,width+.016,width*.219+.014,.015,brass,x,y,z);
  place(parent,new Mesh(new PlaneGeometry(width,width*.219),face),x,y,z+.008);
  for(const side of [-1,1]) cylinder(parent,.007,.01,edge,x+side*width*.446,y,z+.011,8).rotation.x=Math.PI/2;
  mount('Maker plate · '+names[id],null,...parent.children.slice(start)).handling='fixed';
}

// The counterweight hangs from the short end of the parallel arms. Its
// largest excursion (9 cm) stays outboard of the lamp standard.
function counterweight(base:Object3D,side:number,x:number,h:number,z:number,enamel:Material,lite:boolean) {
  const end=x+side*.151,y=h-.211;
  const joint=group(base,end,y,z);
  joint.name='Lamp · counterweight';
  cylinder(base,.026,.097,brass,end,y,z,20).rotation.x=Math.PI/2;
  cylinder(base,.012,.104,steel,end,y,z,8).rotation.x=Math.PI/2;
  if(lite)cylinder(joint,.0035,.186,brass,0,-.093,0,8);
  else for(let j=0;j<10;j++){
    const link=place(joint,new Mesh(new TorusGeometry(.0082,.00185,6,22),brass),0,-.018*(j+1));
    link.scale.y=1.36;
    link.rotation.y=j%2?1.26:-.31;
  }
  turned(joint,[[0,-.314],[.019,-.302],[.033,-.29],[.036,-.268],[.036,-.236],
    [.031,-.224],[.011,-.21],[.011,-.193],[0,-.193]],enamel);
  for(const height of [-.283,-.234])bead(joint,.036,.0037,brass,0,height).rotation.x=Math.PI/2;
  cylinder(joint,.019,.016,brass,0,-.207,0,18);
  cylinder(joint,.011,.021,brass,0,-.308,0,16);
  batchRigid(joint);
  const contact=respond(joint,.117,0,-.183);
  const swivel=new ManualDrive('spring',.282).bind(joint);
  return ()=>{
    joint.rotation.z=swivel.read(side*contact.value*.194+side*contact.rate*.017);
    return contact.value;
  };
}

export function fittings(base:Object3D,id:Trade,enamel:Material,lite:boolean){
  const side=id===2||id===4||id===7?1:-1;
  const z=id===7?.147:id===1?-.216:.09;
  const x=side*.87, h=id===1||id===2?1.29:1.14;
  // Counterweighted articulated lamp mounted outside the travel of the feed.
  const foot=mount('Lamp · base',null,box(base,.124,.146,.154,enamel,x,.052,z));
  const post=mount('Lamp · stem',foot,cylinder(base,.039,h-.249,steel,x,(h-.249)/2+.108,z,12));
  const start=base.children.length;
  for(const y of [.14,.25,h-.154])cylinder(base,.053,.036,brass,x,y,z,lite?14:40);
  for(const dz of [-.033,.033]){
    box(base,.53,.021,.023,brass,x-side*.088,h-.102,z+dz).rotation.z=-side*.43;
  }
  for(const [px,py] of [[x,h-.145],[x-side*.323,h+.007]]){
    cylinder(base,.049,.109,enamel,px,py,z,16).rotation.x=Math.PI/2;
    cylinder(base,.023,.121,brass,px,py,z,8).rotation.x=Math.PI/2;
  }
  const pull=counterweight(base,side,x,h,z,enamel,lite);
  const arm=mount('Lamp · balanced arm',post,...base.children.slice(start));
  const end=base.children.length;
  const cx=x-side*.323;
  cylinder(base,.04,.098,brass,cx,h-.057,z,16);
  // A rolled rim and a rounded shoulder pick up the task light at grazing angles.
  turned(base,[[0,-.194],[.168,-.194],[.172,-.187],[.17,-.18],[.151,-.171],
    [.098,-.116],[.078,-.096],[.061,-.089],[.047,-.088],[.047,-.079],[0,-.079]],
    enamel,cx,h,z,lite?24:64);
  if(!lite){
    bead(base,.171,.003,brass,cx,h-.183,z).rotation.x=Math.PI/2;
    bead(base,.064,.0035,brass,cx,h-.089,z).rotation.x=Math.PI/2;
    for(const y of [-.066,-.057])cylinder(base,.044,.004,dark,cx,h+y,z,24);
  }
  cylinder(base,.174,.012,brass,cx,h-.196,z,28);
  const opal=new MeshBasicMaterial({color:0xffe2a2,toneMapped:false});
  cylinder(base,.158,.014,opal,cx,h-.206,z,28);
  const shade=mount('Lamp · shade',arm,...base.children.slice(end));
  const halo=place(base,new Sprite(lampHalo()),cx,h-.23,z);
  const diffuser=id===2?.62:id===9?.72:1;
  halo.scale.setScalar(.58*Math.sqrt(diffuser));
  const bulb=place(base,new PointLight(0xffcb88,1,1.72,2),cx,h-.266,z);
  bulb.name='Task light '+id;
  if(id===1){
    for(const side of [-1,1])box(base,.024,.146,.035,brass,.156*side,1.067,.183);
    makersPlate(base,id,0,1.104,.208,.373);
  }
  else if(id===2){
    makersPlate(base,id,0,.264,.456,.443);
    for(const sign of [-1,1])for(let i=0;i<4;i++)
      box(base,.014,.124,.016,brass,sign*(.263+i*.03),.264,.456).rotation.z=-.18;
  }else if(id===7) makersPlate(base,id,0,.722,-.013,.281);
  else makersPlate(base,id,0,.056,.38,.336);
  // Split bearing caps and securing studs.
  if(!lite)for(const sign of [-1,1]){
    const bx=sign*.57;
    box(base,.181,.024,.088,dark,bx,.111,.284);
    for(const k of [-1,1])cylinder(base,.017,.025,edge,bx+k*.059,.131,.284,6);
  }
  return (focus:number)=>{
    const swing=pull();
    bulb.intensity=shade.detached?0:(id===4?.64:1.23)*Math.sqrt(diffuser)*(.19+1.19*focus+.46*swing);
    halo.visible=!shade.detached;
    halo.material.opacity=diffuser*(.17+.49*focus+.13*swing);
    opal.color.setHex(0xffe2a2).multiplyScalar(shade.detached?.12:diffuser*(.39+1.52*focus));
  };
}

export function flyTrim(fly:Object3D,r:number,enamel:Material){
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4;
    cylinder(fly,.013,.026,brass,(r-.035)*Math.cos(a),(r-.035)*Math.sin(a),.018,8).rotation.x=Math.PI/2;
  }
  place(fly,new Mesh(new TorusGeometry(.09,.013,10,64),enamel),0,0,.025);
  cylinder(fly,.029,.048,steel,r*.68,0,.039,12).rotation.x=Math.PI/2;
  cylinder(fly,.021,.015,brass,r*.68,0,.067,6).rotation.x=Math.PI/2;
}
