import {
  BufferGeometry, CanvasTexture, CircleGeometry, DoubleSide, Float32BufferAttribute, Mesh, SRGBColorSpace,
  TorusGeometry, type Material, type Object3D,
} from 'three';
import { cutBoard } from './joinery';
import { fixedPanel } from './casework';
import { bend, casting, machinedEnd, turned } from './foundry';
import { pressureDial } from './instrument';
import { ManualDrive, runningTime } from './manual-drive';
import { mount, type Mount } from './parts-index';
import { batchRigid, box, brass, cylinder, dark, darkWood, finish, group, place, steel, wood } from './parts';

const half=Math.PI/2,tau=Math.PI*2;

// The fine scale on the sighting board is an engraving. Its raised
// meridians, cursor, arc and pivots are geometry in front of this plane.
function meridianPlate(){
  const c=document.createElement('canvas');
  c.width=c.height=768;
  const g=c.getContext('2d')!;
  g.translate(384,384);
  g.fillStyle='#192729';g.fillRect(-384,-384,768,768);
  let seed=34161;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<910;i++){
    const a=rand()*tau,r=332*Math.sqrt(rand());
    g.fillStyle='rgba(255,230,174,'+(.34+.61*rand())+')';
    g.beginPath();g.arc(Math.cos(a)*r,Math.sin(a)*r,.4+rand()**6*2.35,0,tau);g.fill();
  }
  g.lineWidth=1.6;g.textAlign='center';g.fillStyle='#dca574';
  for(let i=0;i<360;i++){
    const r=i%15===0?36:i%5===0?19:8;
    g.strokeStyle=i%15?'#b98c67':'#edc789';
    g.beginPath();g.moveTo(0,-362);g.lineTo(0,-362+r);g.stroke();
    if(!(i%30)){g.font='19px Georgia';g.fillText(String(i),0,-299);}
    if(!(i%15)){
      g.strokeStyle='#c398664f';
      g.beginPath();g.moveTo(0,-281);g.lineTo(0,-42);g.stroke();
    }
    g.rotate(Math.PI/180);
  }
  for(const r of [45,92,147,200,246,287,323,364]){
    g.strokeStyle=r>=323?'#e4c28e':'#c4997177';
    g.beginPath();g.arc(0,0,r,0,tau);g.stroke();
  }
  const map=new CanvasTexture(c);map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const face=finish(0xdbcda5,.28,.59);
  face.map=face.emissiveMap=map;face.emissive.setHex(0xf0af6d);face.emissiveIntensity=.33;
  return face;
}

// The pitch varies continuously from hub to tip, including the return
// along the underside. Closed edges keep the blades legible side-on.
function impellerBlade(lite:boolean){
  const pos:number[]=[],uv:number[]=[],indices:number[]=[];
  const span=lite?5:12,chord=lite?6:14;
  for(let i=0;i<=span;i++){
    const k=i/span,wind=.31+.76*(1-k);
    const r=.084+.452*k;
    for(let j=0;j<=chord;j++){
      const a=j/chord*tau,t=Math.cos(a);
      const width=.032+.072*Math.sin(k*2.1);
      const side=t*width,foil=.012*Math.sin(a)+.027*(1-t*t);
      pos.push(.126*k*k+side*Math.cos(wind)-foil*Math.sin(wind),
        r-.015*t*t,foil*Math.cos(wind)+side*Math.sin(wind));
      uv.push(k,j/chord);
      const n=i*(chord+1)+j;
      if(i&&j)indices.push(n-chord-2,n-chord-1,n,n-chord-2,n,n-1);
    }
  }
  for(let i=0;i<2;i++){
    const base=i*span*(chord+1);
    for(let j=2;j<chord;j++)if(i)indices.push(base,base+j-1,base+j);
      else indices.push(base,base+j,base+j-1);
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

export function utilityBays(lite:boolean,copper:Material,patina:Material) {
  const scale=meridianPlate(),dial=pressureDial(!lite);
  const blade=impellerBlade(lite),pale=finish(0x989d88,.91,.375);
  pale.side=DoubleSide;
  const ivory=finish(0xc8bc94,.15,.23),leather=finish(0x702e20,.21,.6);
  const back=finish(0x0d1516,.16,.72);
  const amber=finish(0xe4c181,.36,.25);
  amber.emissive.setHex(0xffaf55);amber.emissiveIntensity=.77;
  const green=finish(0x315957,.25,.13);
  green.emissive.setHex(0x477f83);green.emissiveIntensity=.41;
  const hoop=(p:Object3D,x:number,y:number,z:number,r:number,m:Material,d=.014)=>
    place(p,new Mesh(new TorusGeometry(r,d,lite?5:9,lite?36:78),m),x,y,z);
  const disc=(p:Object3D,x:number,y:number,z:number,r:number,m:Material,d=.045)=>
    cylinder(p,r,d,m,x,y,z,lite?20:38).rotateX(half);
  function cabinet(p:Object3D,stand:Mount|null){
    const panel=mount('Cabinet · back',stand,box(p,2.214,1.48,.14,back,0,.776,-.029));
    panel.handling='fixed';
    const trim=p.children.length;
    for(const s of [-1,1]){
      const x=s*1.082;
      cutBoard(casting(p,.088,1.443,.363,.002,darkWood,x,.772,.103),x+.12);
      box(p,.026,1.421,.026,brass,x,.765,.293);
      for(const y of [.113,1.429])box(p,.114,.057,.408,wood,x,y,.095);
    }
    for(const y of [.046,1.482]){
      cutBoard(casting(p,2.311,.092,.424,.002,darkWood,0,y,.102),y);
      box(p,2.335,.019,.43,brass,0,y+.031,.103);
    }
    for(const x of [-.721,.721])box(p,.367,.019,.028,amber,x,1.429,.236);
    for(const part of p.children.slice(trim))mount('Cabinet · trim',panel,part).handling='fixed';
    return panel;
  }
  function chart(p:Object3D,index:number,stand:Mount|null=null){
    const panel=cabinet(p,stand);
    const dialBoard=group(p,0,.774,.066);
    disc(dialBoard,0,0,0,.669,patina,.056);
    disc(dialBoard,0,0,.043,.633,brass,.037);
    place(dialBoard,new Mesh(new CircleGeometry(.603,72),scale),0,0,.063);
    hoop(dialBoard,0,0,.075,.613,copper,.023);
    hoop(dialBoard,0,0,.083,.46,brass,.007);
    const chart=mount('Chart · scale',panel,dialBoard);
    chart.handling='fixed';
    const sight=group(dialBoard,0,0,.116);
    sight.rotation.z=index*.98;
    box(sight,.026,1.243,.02,brass);box(sight,.83,.021,.022,copper);
    for(const s of [-1,1]){
      box(sight,.082,.054,.047,steel,0,s*.534,.026);
      box(sight,.013,.046,.006,ivory,0,s*.534,.054);
    }
    disc(sight,0,0,.048,.077,copper,.062);
    disc(sight,0,0,.086,.036,brass,.022);
    mount('Chart · alidade',chart,sight).handling='fixed';
    for(const s of [-1,1])for(let i=0;i<3;i++){
      const x=s*.86,y=.331+.456*i;
      if(i===2){
        disc(p,x,y,.109,.137,brass,.092);
        disc(p,x,y,.165,.118,dial,.022);
        box(p,.009,.101,.012,steel,x,y+.027,.182).rotation.z=index*.582;
        mount('Chart · dial',panel,...p.children.slice(-3)).handling='fixed';
      }else{
        const casework=mount('Chart · drawers',panel,box(p,.298,.404,.204,darkWood,x,y,.149));
        casework.handling='fixed';
        for(let j=0;j<3;j++){
          fixedPanel(p,'Chart · drawer',casework,x,y+(j-1)*.132,.251,.27,.115,j%2?leather:wood,index*3+j);
        }
      }
    }
  }
  const water=finish(0x2d9788,.075,.211);
  const oil=finish(0xb9682a,.079,.215);
  const window=finish(0x8ac3be,.025,.121);
  window.transparent=true;window.opacity=.22;window.depthWrite=false;
  const openEnd=finish(0x503124,.57,.42);
  function condenser(p:Object3D,index:number,stand:Mount|null=null){
    const foot=mount('Condenser · plinth',stand,box(p,2.134,.15,.405,dark,0,.075,.119));
    foot.shelf=true;
    const supply=mount('Condenser · header',stand,
      cylinder(p,.056,2.06,patina,0,1.502,.121,20).rotateZ(half));
    supply.handling='fixed';
    const count=index%2?3:4;
    // A detached hoop exposes the bore and both turned edges.
    const hoopProfile=[[.194,-.0155],[.201,-.0155],[.204,-.0125],[.204,.0125],
      [.201,.0155],[.194,.0155],[.1926,.0141],[.1926,-.0141],[.194,-.0155]];
    for(let j=0;j<count;j++){
      const x=(j-(count-1)*.5)*(count===3?.675:.507);
      const tank=group(p,x,0,.121);
      const h=1.081+(1+Math.cos(2.42*j+index))*.103;
      const cradle=group(tank);
      turned(cradle,[[.138,.15],[.188,.15],[.19,.156],[.19,.172],
        [.186,.178],[.162,.178],[.15,.158],[.138,.156],[.138,.15]],openEnd);
      for(const side of [-1,1])cylinder(cradle,.012,.012,brass,.177*side,.183,0,6);
      mount('Condenser · socket '+j,foot,cradle).handling='fixed';
      // The back of a detached vessel is closed. Turn the lip back into
      // the neck, keeping both wall normals and the bottom of the cup.
      const shell=turned(tank,[[0,.15],[.144,.15],[.155,.173],[.172,.197],[.19,.25],
        [.192,.264],[.192,h-.124],[.184,h-.077],[.154,h-.035],[.113,h],[.078,h+.013],
        [.078,h+.052],[.076,h+.055],[.0685,h+.055],[.0685,h+.009],[.108,h-.009],
        [.15,h-.043],[.176,h-.08],[.184,h-.124],[.184,.265],[.165,.201],[.139,.158],[0,.158]],
        (j+index)%3?copper:patina,0,0,0,lite?20:76);
      const neckHeight=1.505-(h+.018);
      const neck=mount('Condenser · neck '+j,supply,
        machinedEnd(tank,.0675,.046,neckHeight,steel,0,1.505-neckHeight*.5));
      neck.handling='fixed';
      const vessel=mount('Condenser · vessel '+j,neck,shell);
      for(const y of [.277,.343,h-.21,h-.132]){
        const band=group(tank,0,y);
        turned(band,hoopProfile,brass,0,0,0,lite?20:76);
        casting(band,.019,.024,.037,.002,openEnd,.208,0,0);
        cylinder(band,.006,.052,steel,.211,0,0,10).rotation.x=half;
        for(const side of [-1,1])
          cylinder(band,.01,.007,brass,.211,0,.021*side,6).rotation.x=half;
        mount({name:'Condenser · band '+j,acoustic:'collar'},vessel,band);
      }
      const level=group(tank,0,.594,.22);
      // Passive sight. Two ferrules, a rebated scale behind the pipe, a
      // real annular glass wall and a concave, stationary free surface.
      casting(level,.081,.374,.008,.002,dark,0,0,-.0235);
      casting(level,.069,.334,.003,.001,ivory,0,0,-.0179);
      for(const side of [-1,1]){
        casting(level,.009,.358,.041,.003,brass,side*.041,0,-.003);
        machinedEnd(level,.036,.017,.029,brass,0,side*.178);
        cylinder(level,.018,.039,openEnd,0,side*.178,-.013,lite?24:28).rotation.x=half;
      }
      if(!lite)for(let k=0;k<15;k++){
        const long=k%5===0;
        box(level,long?.022:.012,.002,.003,dark,.025-(long?.005:0),-.14+.02*k,-.015);
      }
      const meniscus=.036+.071*Math.sin(1.9*j+index*.94);
      turned(level,[[.0149,-.166],[.017,-.166],[.017,.166],[.0149,.166],
        [.0149,-.166]],window,0,0,0,32).renderOrder=3;
      turned(level,[[0,-.166],[.0147,-.166],[.0147,meniscus+.0025],[.014,meniscus+.001],
        [.0102,meniscus],[0,meniscus-.0003]],(index+j)%2?water:oil,0,0,0,32);
      mount({name:'Condenser · sight glass '+j,acoustic:'glass'},vessel,level);
      const indicator=group(tank,0,h-.107,.211);
      disc(indicator,0,0,0,.083,dark,.043);
      disc(indicator,0,0,.027,.069,dial,.011);
      hoop(indicator,0,0,.033,.074,brass,.005);
      box(indicator,.004,.05,.006,steel,.01,.021,.038).rotation.z=-.49;
      mount('Condenser · gauge '+j,vessel,indicator);
    }
    for(const s of [-1,1]){
      cylinder(p,.071,.061,brass,s*.969,1.502,.121,16).rotation.z=half;
      bend(p,[[s*.995,1.502,.121],[s*1.073,1.497,.121],[s*1.122,1.414,.121],[s*1.122,.13,.121]],.036,copper,11);
      mount('Condenser · elbow',stand,...p.children.slice(-2)).handling='fixed';
    }
  }
  function switchboard(p:Object3D,index:number,stand:Mount|null=null){
    const panel=cabinet(p,stand);
    for(let j=0;j<5;j++){
      const x=(j-2)*.404;
      const channel=mount('Switchboard · channel',panel,box(p,.367,1.217,.118,patina,x,.786,.104));
      channel.handling='fixed';
      for(const y of [.45,.956])box(p,.338,.013,.018,brass,x,y,.169);
      for(const trim of p.children.slice(-2))mount('Switchboard · rail',channel,trim).handling='fixed';
      disc(p,x,1.17,.179,.146,brass,.066);
      disc(p,x,1.17,.215,.126,dial,.011);
      const angle=Math.sin(index*1.25+j)*1.13;
      box(p,.009,.105,.015,dark,x-.036*Math.sin(angle),1.17+.036*Math.cos(angle),.231).rotation.z=angle;
      mount('Switchboard · meter',channel,...p.children.slice(-3)).handling='fixed';
      mount('Switchboard · lamp',channel,disc(p,x,.834,.196,.035,j===index%5?amber:green,.064)).handling='fixed';
      const drum=group(p,x,.638,.223);
      box(drum,.159,.189,.085,darkWood);
      box(drum,.036,.204,.061,brass,0,.02,.052).rotation.x=.26;
      cylinder(drum,.027,.161,leather,0,.113,.095,14).rotation.z=half;
      mount('Switchboard · lever',channel,drum).handling='fixed';
      for(const s of [-1,1]){
        const begin=p.children.length;
        const wire=x+s*.093;
        for(let k=0;k<(lite?1:3);k++)disc(p,wire,.347,.195+.033*k,.058,ivory,.029);
        disc(p,wire,.347,.276,.023,brass,.036);
        bend(p,[[wire,.344,.284],[wire,.248,.292],[wire-.035*s,.159,.26],[wire-.049*s,.112,.187]],.009,
          s>0?leather:dark,7);
        mount('Switchboard · terminal',channel,...p.children.slice(begin)).handling='fixed';
      }
    }
  }
  function ventilator(p:Object3D,index:number){
    const base=group(p);
    box(base,2.227,1.468,.156,back,0,.769,-.02);
    const y=.78;
    disc(base,0,y,.062,.692,steel,.082);
    disc(base,0,y,.112,.605,back,.021);
    hoop(base,0,y,.203,.635,copper,.04);
    for(const s of [-1,1]){
      for(let j=0;j<13;j++)
        box(base,.397,.042,.101,patina,s*.875,.273+.083*j,.086).rotation.x=-.38;
      box(base,.052,1.614,.273,darkWood,s*1.097,.807,.041);
    }
    for(const h of [.066,1.532])box(base,2.229,.076,.287,brass,0,h,.043);
    for(const r of [.166,.388,.573])hoop(base,0,y,.329,r,steel,.009);
    for(let j=0;j<6;j++){
      const rod=group(base,0,y,.331);
      rod.rotation.z=j*Math.PI/6;
      box(rod,.011,1.302,.018,brass);
      for(const s of [-1,1])disc(rod,0,s*.632,-.037,.018,copper,.089);
    }
    batchRigid(base);
    const rotor=group(p,0,y,.226);
    rotor.name='Extractor · impeller';
    const drive=new ManualDrive(index%2?'shaft':'reverse').bind(rotor,1,'z',.575);
    for(let j=0;j<7;j++)place(rotor,new Mesh(blade,pale)).rotation.z=j*tau/7;
    disc(rotor,0,0,0,.113,patina,.113);
    disc(rotor,0,0,.065,.067,brass,.029);
    batchRigid(rotor);
    mount('Extractor · rotor',null,rotor);
    return (t:number)=>{
      const shaft=runningTime(p,t);
      rotor.rotation.z=drive.read(index*1.13+shaft*(index%2?1.44:-1.75));
    };
  }
  return {chart,condenser,switchboard,ventilator};
}
