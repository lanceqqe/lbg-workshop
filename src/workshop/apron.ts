import {
  DoubleSide, Float32BufferAttribute, MathUtils, Mesh, PlaneGeometry,
  type MeshStandardMaterial, type Object3D,
} from 'three';
import { drapePanel, workwear } from './cloth';
import { finish, place } from './parts';
import { sew } from './sewing';

const {sin,cos,PI}=Math;
const {lerp,smoothstep:ease}=MathUtils;
const bell=(n:number)=>Math.exp(-n*n);
type Trade=1|4|5;

const patterns={
  1:{top:105,bottom:-430,chest:126,waist:163,hem:187,edge:0x613824,welt:0x744832,thread:0xc19861},
  4:{top:115,bottom:-406,chest:137,waist:158,hem:186,edge:0x5b2a1c,welt:0x803e25,thread:0xd9a869},
  5:{top:116,bottom:-399,chest:111,waist:134,hem:164,edge:0x532c20,welt:0x784029,thread:0xd2a76c},
};
const cols=46,rows=42;

function leatherwork(panel:Mesh,id:Trade){
  const cut=patterns[id],length=cut.top-cut.bottom;
  // Use the same panel coordinates on the pocket so a scratch passing
  // over the turned lip continues down the bag and onto the skirt.
  const hide=(panel.material as MeshStandardMaterial).clone();
  hide.color.setHex(0xffffff);hide.name='Glazed leather bindings';
  const skin=sew(panel,hide,'Apron pocket',cols,rows);
  const brass=finish(0xffffff,.64,.34);
  brass.name='Repoussé brass';
  const metal=sew(panel,brass,'Apron rivets and badge',cols,rows);
  const band=[[0,-2.5,.4],[0,.4,.57],[1.3,1.9,1.28],[2.5,2.4,1.17],[4.4,2.1,1.01],
    [5.2,1.5,.68],[6.3,1.9,.97],[9,1.7,.89],[11,.65,.49],[12,.11,.41]];
  for(let edge=0;edge<4;edge++){
    const vertical=edge<2,side=edge%2?1:-1;
    const n=vertical?136:88;
    skin.grid(n,band.length-1,(s,t)=>{
      const row=Math.round(t*(band.length-1));
      const [x,d,shade]=band[row],highlights=row===6&&Math.round(n*s)%3;
      return {u:vertical?side*(1-x/141):2*s-1,v:vertical?s:edge===2?x/length:1-x/length,
        d:d+(vertical?.21:0),shade,color:highlights?cut.thread:cut.edge};
    },edge===0||edge===3);
  }
  // The press has a wide divided pocket. The die setter wears a narrow,
  // rounded shield. The screwdriver fitter has a sloping three-slot pouch.
  const span=id===1?.376:id===4?.76:.71;
  const centre=id===1?-.12:id===5?.08:0;
  const lip=id===4?.436:id===1?.363:.405;
  const height=id===4?.35:id===1?.304:.294;
  const bag=(s:number,t:number)=>{
    const x=2*s-1,edge=Math.abs(x);
    const opening=lip+(id===5?-.033*x:0)+.014*(1-x*x);
    const clip=ease(t,.71,1)*edge**3;
    const seams=id===4?bell((x-.27)/.045):id===5?bell((x+.25)/.04)+bell((x-.27)/.04):0;
    const dart=bell((edge-.935)/.022)+bell((t-.931)/.035);
    const puff=(1-edge**4)*(1-t**3);
    const turn=bell((t-.062)/.043);
    const pinch=bell((edge-.87-.06*t)/.061)*bell((t-.155)/.19);
    const wrinkle=bell((t-.79+.14*x+.04*sin(8*x))/.063);
    const stretch=1.5*sin(9*x+2*t)-2.4*pinch-1.72*wrinkle;
    const d=2.8+12.6*puff*(1-.83*seams)+3.6*turn-1.6*dart+stretch*puff;
    const u=centre+x*span*(1-.104*clip);
    const v=opening+height*t-(id===1?.089:.048)*clip;
    return {u,v,d,seams,dart,turn,pinch,wrinkle};
  };
  skin.grid(76,38,(s,t)=>{
    const {u,v,d,seams,dart,turn,pinch,wrinkle}=bag(s,t);
    const burnish=.65+.23*sin(s*36+t*17)+.13*sin(71*s-29*t);
    const wear=turn*burnish+.51*bell((s-.85)/.177)*bell((t-.35)/.31);
    const shade=1+.84*wear-.36*seams-.37*dart-.25*ease(t,.73,1)-.22*pinch-.14*wrinkle;
    return {u,v,d,shade,color:t<.118?cut.edge:cut.welt};
  });
  // Saddle stitches sit in the groove, with a bright raised middle
  // and a dark hole at either end. Their spacing follows the cut.
  function stitch(count:number,along:(u:number,v:number)=>number[]){
    for(let i=0;i<count;i++)skin.grid(3,2,(a,b)=>{
      const [s,t]=along((i+.09+.81*a)/count,b-.5);
      const p=bag(s,t);
      return {...p,d:p.d+.37+.38*sin(PI*b)+.37*sin(PI*a),
        color:cut.thread,shade:(.34+.49*sin(PI*a))*(.64+.36*sin(PI*b))};
    });
  }
  for(const s of [.032,.968])stitch(28,(u,b)=>[s+.006*b,.092+u*.823]);
  const count=id===1?22:39;
  for(const t of [.128,.931])stitch(count,(u,b)=>[.033+u*.934,t+.008*b]);
  for(const s of id===4?[.635]:id===5?[.375,.635]:[])stitch(26,(u,b)=>[s+b*.006,.15+u*.751]);
  // Return the mouth into the bag. The lip is visible from the high
  // camera, so the hollow between it and the apron has a shaded interior.
  skin.grid(76,8,(s,t)=>{
    const p=bag(s,0);
    return {...p,v:p.v+.019*t*t-.003*sin(t*PI),d:lerp(p.d,1.1,t),
      color:cut.edge,shade:lerp(1.34,.16,ease(t,.05,.69))};
  },true);
  function pin(u:number,v:number,r:number,base:number){
    const profile=[[1,0,.4],[1,.8,.69],[.94,1.55,1.15],[.81,1.94,.97],[.73,1.91,.54],
      [.59,2.11,.84],[.31,2.83,1.16],[.001,2.97,1]];
    metal.grid(18,profile.length-1,(s,t)=>{
      const [w,h,shade]=profile[Math.round(t*(profile.length-1))],a=2*PI*s;
      return {u:u+r*w*cos(a)/141,v:v-r*w*sin(a)/length,d:base+h,color:0xd1a158,shade};
    },true);
  }
  for(const s of [.047,.953]){
    const p=bag(s,.063);
    pin(p.u,p.v,5.1,p.d+.4);
  }
  for(const side of [-1,1]){
    pin(side*.868,.037,5.7,2.7);
    pin(side*.887,.935,4.2,3.8);
    // Riveted corner guards, swept along the two free edges.
    skin.grid(22,12,(u,v)=>{
      const a=.824+.12*u;
      const end=1-.126*(1-u)**1.37-.017;
      const lip=bell((v-.041)/.09);
      return {u:side*a,v:lerp(end,.981,v),d:2.5+.81*lip,color:cut.edge,shade:1-.22*lip};
    },side<0);
  }
  if(id===1){
    const u=-.113,v=.525;
    // A small chased rosette on the medallist's pocket.
    metal.grid(72,10,(a,t)=>{
      const phase=a*PI*2;
      const r=lerp(9,24+2.6*cos(10*phase),t);
      const x=u+r*cos(phase)/150,y=v-r*sin(phase)/length;
      const estimate=bag(.5+.5*(x-centre)/span,(y-lip-.014)/height);
      return {u:x,v:y,d:estimate.d+2.1+1.55*sin(t*PI*3),shade:.76+.21*cos(10*phase),
        color:0xd5a45e};
    });
    pin(u,v,10,16.9);
  }
  if(id===5){
    // Slipped into the end two pockets, with stepped collars and dark caps.
    for(const [x,h] of [[-.61,.105],[.635,.143]]){
      const p=bag((x+1)*.5,0);
      metal.grid(20,18,(s,t)=>{
        const a=s*2*PI,w=5.1+.75*bell((t-.164)/.073)-.84*bell((t-.23)/.055);
        return {u:p.u+w*cos(a)/132-.027*(1-t),v:p.v-h*(1-t)+.014,
          d:7.3+w*sin(a),shade:t>.2&&t<.29?.53:1,color:t<.18?0x453123:t<.34?0xe2ba78:0x9a7946};
      },true);
    }
  }
  const cloth=skin.finishCut(),trims=metal.finishCut();
  return ()=>{cloth();trims()};
}

export function apronPanel(worker:Object3D,harness:Object3D,id:Trade,leather:MeshStandardMaterial,lite=false){
  const cut=patterns[id],pattern=new PlaneGeometry(1,1,cols,rows);
  const position=pattern.attributes.position;
  const material=workwear(leather,'bib',id===5?17:id,id);
  material.name='Tanned apron hide';
  material.side=DoubleSide;material.vertexColors=true;
  const tone:number[]=[];
  for(let k=0;k<position.count;k++){
    const u=position.getX(k)*2,v=.5-position.getY(k),a=Math.abs(u);
    const side=ease(v,.22,.56),flare=ease(v,.58,.94);
    const width=lerp(cut.chest,cut.waist,side)+(cut.hem-cut.waist)*flare;
    const scoop=(id===4?22:14)*(1-u*u)*bell(v/.108);
    const corner=ease(a,.77,1)*ease(v,.895,1);
    const slit=(id===1?9:id===4?15:19)*bell((u-(id===5?.23:0))/.117)*ease(v,.864,1);
    const x=u*(width-(id===1?13:15)*corner+5*bell((v-.021)/.081)-6*bell((v-.193)/.123));
    const hem=12*corner+slit+ease(v,.71,1)*(3.1*sin(u*6+id)+5*u);
    const y=lerp(cut.top,cut.bottom,v)-scoop+hem;
    const z=222-64*(x/170)**2-48*v+66*flare+3*cos(.094*x+.009*y);
    position.setXYZ(k,x*.001,y*.001,z*.001);
    const dark=.14*bell((a-.919)/.035)+.18*bell((v-.961)/.018)+.12*bell((v-.027)/.014);
    const abrasion=bell((a-.851)/.096)*(.52+.3*sin(16*v-7*u)+.18*cos(62*v+11*u));
    const polish=bell((v-.84-.08*u)/.091)*bell((u+.42)/.51);
    const light=1+.088*sin(12*u+id)*v+.043*cos(25*u+9*v)-dark+.44*abrasion+.17*polish;
    tone.push(light,light*(1-.07*a),light*(1-.09*v));
  }
  pattern.setAttribute('color',new Float32BufferAttribute(tone,3));
  pattern.computeVertexNormals();
  const panel=place(harness,new Mesh(pattern,material));
  const drape=drapePanel(worker,panel,cols,rows,id);
  if(lite)return drape;
  const follow=leatherwork(panel,id);
  follow();
  return (time:number)=>{drape(time);follow()};
}
