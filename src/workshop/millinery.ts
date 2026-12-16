import {
  CatmullRomCurve3, DoubleSide, MathUtils, Mesh, PlaneGeometry, SphereGeometry, TubeGeometry,
  Vector3, type MeshStandardMaterial, type Object3D,
} from 'three';
import { batchRigid, cylinder, finish, group, place, ring } from './parts';
import { casting, turned } from './foundry';
import { textureMaterial } from './material-maps';
import type { Role } from './rounds';

const tau=Math.PI*2;
const {sin,cos}=Math;
const {smoothstep:smooth,lerp}=MathUtils;
const felt=textureMaterial(finish(0xffffff,.01,.95),'tweed',4,1.8,.019);
const leather=textureMaterial(finish(0x39211d,.05,.69),'leather',4,1,.024);
const binding=finish(0x231b1a,.08,.72);
const warm=finish(0xc28b47,.69,.32);
const antique=finish(0x795335,.61,.41);
const thread=finish(0xad8459,.06,.91);
const enamel=finish(0x192729,.37,.27);
const ball=new SphereGeometry(1,32,20);
type Cloth=MeshStandardMaterial;
type P=[number,number,number];
type Surface=(angle:number,t:number)=>P;

function oval(parent:Object3D,material:Cloth,x:number,y:number,z:number,rx:number,ry:number,rz:number){
  const piece=place(parent,new Mesh(ball,material),x,y,z);
  piece.scale.set(rx,ry,rz);
  return piece;
}
function pipe(parent:Object3D,material:Cloth,r:number,points:P[],closed=false){
  const path=new CatmullRomCurve3(points.map(([x,y,z])=>new Vector3(x,y,z)),closed);
  return place(parent,new Mesh(new TubeGeometry(path,Math.max(14,points.length),r,7,closed),material));
}
function border(parent:Object3D,material:Cloth,r:number,fn:(a:number)=>P){
  pipe(parent,material,r,Array.from({length:96},(_,i)=>fn(i*tau/96)),true);
}

// A blocked felt or sewn cloth form with an actual turned edge. The
// crowns, binding and button seams use the same sections of the pattern.
function sweep(parent:Object3D,material:Cloth,rows:number,fn:Surface,around=96){
  const g=new PlaneGeometry(1,1,around,rows);
  const p=g.attributes.position,uv=g.attributes.uv;
  for(let j=0;j<=rows;j++)for(let i=0;i<=around;i++){
    const k=j*(around+1)+i,u=i/around,t=1-j/rows;
    const [x,y,z]=fn(tau*u,t);
    p.setXYZ(k,x,y,z);uv.setXY(k,u,t);
  }
  g.computeVertexNormals();
  const n=g.attributes.normal;
  const avg=new Vector3(),end=new Vector3();
  for(let j=0;j<=rows;j++){
    const k=j*(around+1);
    avg.fromBufferAttribute(n,k).add(end.fromBufferAttribute(n,k+around)).normalize();
    for(const i of [k,k+around])n.setXYZ(i,avg.x,avg.y,avg.z);
  }
  material.side=DoubleSide;
  return place(parent,new Mesh(g,material));
}

function band(parent:Object3D,mat:Cloth,base:number,height:number,width:number,depth:number,centre:number,pitch:number,tilt:number){
  const cut=(a:number,t:number):P=>{
    const f=cos(a),x=sin(a);
    const form=1.6*sin(Math.PI*t)+.64*cos(a*3+1.24*t)-1.3*(2*t-1)**6;
    return [x*(width+form),base+t*height+pitch*f+tilt*x+1.15*sin(a*2),centre+f*(depth+form)];
  };
  sweep(parent,mat,12,cut);
  border(parent,binding,1.63,a=>cut(a,.04));
  border(parent,binding,1.26,a=>cut(a,.98));
  // The inside of the sweatband disappears under the hair and touches
  // the forehead. No floating cylinder or cap across the back of the hair.
  sweep(parent,binding,5,(a,t)=>{
    const [x,y,z]=cut(a,0);
    return [x*(1-.28*t),y+3.3*t-1.6*sin(Math.PI*t),centre+(z-centre)*(1-.24*t)];
  });
  return cut;
}

function visor(parent:Object3D,material:Cloth,officer:boolean){
  const shape=(u:number,t:number):P=>{
    const a=1.312*(2*u-1),c=cos(a),s=sin(a),w=Math.max(0,c-.254);
    const splay=t**.88*(officer?1:.86);
    return [s*(91+25*splay*w), (officer?106:111)+3*c-(officer?21:10)*t*c*c-6*s*s,
      34+c*106+(officer?66:58)*splay*w];
  };
  const arc=(t:number)=>Array.from({length:58},(_,i)=>shape(i/57,t));
  for(const sign of [-1,1]){
    const g=new PlaneGeometry(1,1,58,14),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const u=.5+p.getX(i),v=.5-p.getY(i);
      const [x,y,z]=shape(u,v);
      p.setXYZ(i,x,y+sign*(1.9+.67*sin(v*Math.PI)),z);
    }
    g.computeVertexNormals();
    place(parent,new Mesh(g,sign>0?material:binding));
  }
  pipe(parent,binding,2.1,arc(1));
  pipe(parent,officer?antique:thread,.64,arc(.88).map(([x,y,z])=>[x,y+2.32,z]));
}

function bowler(parent:Object3D,cloth:Cloth){
  band(parent,binding,105,24,88,111,33,3,1.7);
  const brim=(a:number,t:number):P=>{
    const x=sin(a),f=cos(a),curl=15*x*x-5.6*f+3.3*sin(3*a);
    return [x*(81+50*t),117+curl*t**2+4*t**9+2.7*x,34+f*(104+49*t)];
  };
  sweep(parent,cloth,18,brim);
  border(parent,binding,3.2,a=>brim(a,1));
  border(parent,leather,.87,a=>brim(a,.963));
  const crown=(a:number,t:number):P=>{
    const turn=Math.max(0,(t-.325)/.675)*Math.PI*.4998;
    const r=cos(turn)**.87*(1-.024*sin(Math.min(1,t*3.1)*Math.PI));
    const s=sin(a),f=cos(a);
    return [s*94*r,113+Math.min(t,.325)*144+81*sin(turn)+2.7*s*r,34+f*113*r-4*t];
  };
  sweep(parent,cloth,30,crown);
  band(parent,leather,121,22,94,113,34,0,2.7);
  // Folded grosgrain bow with a worn keeper and stickpin.
  for(const s of [-1,1]){
    const wing=oval(parent,leather,-95,134,39+s*20,5,12,24);
    wing.rotation.x=s*.111;wing.rotation.y=s*-.177;
  }
  casting(parent,9,25,11,2.7,binding,-100,134,39);
  oval(parent,warm,-105,136,39,2.8,4,4);
}

function flatCap(parent:Object3D,cloth:Cloth){
  band(parent,leather,101,26,88,108,33,5.3,-1.3);
  visor(parent,binding,false);
  const cut=(a:number,t:number):P=>{
    const x=sin(a),f=cos(a),r=cos(t*1.5706),h=sin(t*1.5706);
    const turn=sin(Math.PI*Math.min(1,4*t));
    const ease=2.1*cos(8*a+.19*h)*r*r+3*turn+1.43*sin(13*a-6*t)*r**5;
    const pull=4.8*sin(3*a+1.1*h)*sin(t*Math.PI)*r;
    return [x*(99+ease+pull+13*sin(3.1*t))*r-3*h,
      119+79*h-12*f*r-11*h*r*f-2.7*x*r+1.36*cos(8*a)*r**4,
      35+(120+ease+pull)*r*f+25*r*Math.max(f,0)**3-19*h];
  };
  const hat=sweep(parent,cloth,35,cut);
  hat.name='Fitter cap';
  border(parent,binding,1.57,a=>cut(a,0));
  for(let i=0;i<8;i++){
    const angle=(i+.5)*tau/8;
    const seam=Array.from({length:24},(_,j)=>cut(angle-.023*sin(j*.137),j/23));
    pipe(parent,leather,1.26,seam);
  }
  oval(parent,cloth,-3,198.8,16,8.2,3.9,8.2);
  for(const s of [-1,1])oval(parent,antique,86*s,113,61,3,5,5);
}

function wrap(parent:Object3D,cloth:Cloth,hair:Cloth){
  oval(parent,hair,0,138,29,95,79,109).rotation.z=-.08;
  oval(parent,hair,4,132,-110,56.5,51,41);
  const fold=(a:number,t:number):P=>{
    const x=sin(a),f=cos(a),rise=sin(t*Math.PI);
    const knot=Math.exp(-((x+.93)**2+f*f)*2);
    const ripple=3.1*sin(17*t+1.33*f+4*x)+1.4*cos(27*t-3*x)+1.18*sin(9*a+3.7*t);
    const r=4.6*rise+ripple+11*knot*rise;
    return [x*(99+r),101+48*t+5*f+6*x+2.17*cos(3*a+6.6*t)-.22*r,31+f*(116+r)];
  };
  sweep(parent,cloth,36,fold,112);
  border(parent,antique,1.51,a=>fold(a,.026));
  border(parent,cloth,2.6,a=>fold(a,.989));
  for(const d of [.15,.28,.59]){
    border(parent,cloth,1.27,a=>fold(a,d+.079*sin(a-.4+d*4)));
  }
  // Bias-cut knot gathers over the left temple.
  for(const s of [-1,1]){
    oval(parent,cloth,-103,123+s*13,49+s*9,13,16,24).rotation.x=.67;
  }
  oval(parent,cloth,-112,123,49,11,12,17).rotation.x=-.48;
  const pin=cylinder(parent,2.15,148,warm,0,137,-125,16);
  pin.rotation.z=-1.13;
  for(const s of [-1,1])oval(parent,warm,s*67,137+s*31.7,-125,5,5,5);
  oval(parent,warm,-122,124,50,5,10,10);
  oval(parent,enamel,-125,124,50,5,6.6,6.6);
}

function beret(parent:Object3D,cloth:Cloth){
  band(parent,leather,101,26,88,107,34,3.6,2.7);
  const top=(a:number,t:number):P=>{
    const f=cos(a),x=sin(a),h=sin(t*Math.PI*.5);
    const drape=sin(Math.PI*t),sag=cos(t*1.5706);
    const fold=cos(7*a+.67*t)*3.2*drape+1.6*sin(a*11+8*t)*drape;
    const r=sag**.73;
    const curl=(12*x-13*x*x)*drape;
    return [x*(88+55*drape+fold)*r-27*h,117+81*h**1.54+curl+17*x*drape-6*f*drape+fold,
      34+f*(107+51*drape+fold)*r-7*h];
  };
  sweep(parent,cloth,40,top,112);
  for(let k=0;k<7;k++){
    const a=tau*(k+.5)/7;
    pipe(parent,cloth,1.28,Array.from({length:32},(_,i)=>top(a-.07*i/31,i/31)));
  }
  oval(parent,cloth,-27,199,27,9,6.7,9);
  // Small cockade. The deep pleats remain visible against the felt.
  for(let i=0;i<12;i++){
    const a=tau*i/12;
    const p=oval(parent,leather,-86,117+8*sin(a),66+8*cos(a),3,3,7);
    p.rotation.x=-a;
  }
  oval(parent,warm,-90,117,66,2.5,7,7);
}

function workCap(parent:Object3D,cloth:Cloth,officer:boolean){
  const cut=(a:number,t:number):P=>{
    const f=cos(a),x=sin(a),h=sin(t*Math.PI*.5);
    const r=cos(t*1.5706)**(officer?.485:.94);
    const ease=(officer?20:11)*sin(3.2*t)+2.73*cos(a*7-t*1.86)*sin(Math.PI*t)+1.4*sin(11*a-5*t);
    const fold=officer?sin(5*a+2.2*t)*4.2:1.75*cos(6*a);
    const roll=officer?13*f+4.5*x:4.7*f;
    const rim=smooth(t,.018,.32);
    const shaping=lerp(-4,ease,rim);
    return [x*(95+shaping)*r-7*h,123+(officer?84:93)*h+(roll+fold)*r*rim-4.9*t*t,34+f*(113+shaping)*r+6*h];
  };
  sweep(parent,cloth,36,cut);
  const belt=band(parent,officer?binding:leather,officer?102:101,officer?38:33,94,113,34,4,-1.7);
  for(const t of [.09,.89])border(parent,officer?antique:leather,1.58,a=>belt(a,t));
  if(!officer){
    for(let i=0;i<6;i++)pipe(parent,cloth,1.34,
      Array.from({length:28},(_,k)=>cut((i+.5)*tau/6,k/27)));
    oval(parent,cloth,-7,211,40,9,4,9);
    return;
  }
  visor(parent,leather,true);
  border(parent,binding,1.73,a=>cut(a,.47));
  // Twisted cord under the badge, turned through two side keepers.
  for(const offset of [0,Math.PI]){
    pipe(parent,antique,1.71,Array.from({length:132},(_,i)=>{
      const a=2.92*(i/131-.5),twist=offset+i*1.23;
      const [x,y,z]=belt(a,.31+.19*a*a);
      return [x+3*sin(a),y+1.35*sin(twist),z+3*cos(a)+1.3*cos(twist)];
    }));
  }
  for(const s of [-1,1])oval(parent,warm,97*s,125,48,3.8,7.4,7.4);
  // A stamped gear with six open spokes and an enamel centre.
  const badge=group(parent,0,150,159.5);
  badge.rotation.x=.114;
  oval(badge,binding,0,0,-1.5,18.3,18.3,4);
  ring(badge,15.5,1.7,warm,0,0,2.1);
  ring(badge,10.2,1.3,antique,0,0,2.3);
  for(let i=0;i<12;i++){
    const a=tau*i/12;
    casting(badge,2.2,3.5,1.5,.51,warm,12*sin(a),12*cos(a),2.7).rotation.z=-a;
    if(i%2===0)casting(badge,1.63,7.3,1.4,.51,warm,6*sin(a),6*cos(a),2.7).rotation.z=-a;
  }
  oval(badge,warm,0,0,2.7,4.2,4.2,2);
}

function goggles(parent:Object3D){
  const lens=finish(0x244744,.48,.126);
  const light=finish(0x68837a,.29,.2);
  for(const side of [-1,1]){
    const cup=group(parent,side*40,137,142);
    cup.rotation.y=side*.28;
    cup.rotation.x=-.11;
    const tube=(mat:Cloth,points:number[][])=>{
      const m=turned(cup,points,mat,0,0,0,64);
      m.rotation.x=Math.PI/2;
    };
    tube(leather,[[32,-24],[35,-20],[36,-11],[37,-8],[36,-4],[38,0],[36,5],[34,6]]);
    tube(antique,[[34,-2],[36,-1],[36,1],[35,2],[35,18],[36,19],[36,23],[33,26],[28,26],[28,20]]);
    for(const z of [1,6,17,21])ring(cup,35.6,z===6?.87:1.26,z===6?binding:warm,0,0,z);
    ring(cup,30.5,1.2,binding,0,0,25.9);
    ring(cup,28.5,1.09,warm,0,0,26);
    oval(cup,lens,0,0,23.5,29.3,29.3,5.2);
    for(let i=0;i<8;i++){
      const a=tau*(i+.22)/8;
      const x=32.76*sin(a),y=32.76*cos(a);
      oval(cup,warm,x,y,26,1.7,1.7,.74);
      casting(cup,2.29,.53,.45,.16,binding,x,y,26.76).rotation.z=a+.39;
    }
    // Raised edge on the curved green glass.
    pipe(cup,light,.32,Array.from({length:16},(_,i)=>{
      const a=.39+i/16*.78;
      return [-21*cos(a),21*sin(a),27.15];
    }));
    const hinge=group(parent,side*78,134,131);
    hinge.rotation.y=side*.62;
    casting(hinge,15,21,6,2.8,leather,0,0,-3);
    cylinder(hinge,3.1,19,warm,0,0,1.1,16);
    for(const d of [-1,1])oval(hinge,antique,0,10*d,1.1,4,2.4,4);
    pipe(parent,leather,7.1,[[side*81,133,129],[side*88,128,106],[side*95,120,67]]);
    oval(parent,warm,side*97,119,63,3.7,5.6,5.6);
  }
  pipe(parent,leather,4.3,[[-11,136,148],[-6,142,156],[0,143,159],[6,142,156],[11,136,148]]);
  pipe(parent,warm,1.46,[[-11,141,151],[0,146,160],[11,141,151]]);
}

function spectacles(parent:Object3D,printer:boolean){
  const glass=finish(0xc0e0df,.07,.17);
  glass.transparent=true;glass.opacity=.044;glass.depthWrite=false;
  const metal=printer?antique:warm;
  const z=printer?143.8:145.6;
  for(const side of [-1,1]){
    const rim=group(parent,side*33.1,67,z);
    rim.rotation.y=side*.121;
    rim.rotation.x=-.061;
    const r=printer?23.6:22.45;
    const squash=printer?.945:.867;
    ring(rim,r,1.26,metal).scale.y=squash;
    ring(rim,r-.74,.41,antique,0,0,-.8).scale.y=squash;
    oval(rim,glass,0,0,0,r-.5,squash*r-.48,1.79);
    const x=side*r;
    casting(rim,5.7,4.3,2.8,1.1,metal,x+1.8*side,2,-.54);
    cylinder(rim,1.71,5.9,antique,x+4.19*side,2,-.6,14);
    oval(rim,warm,x+4.19*side,4.96,-.6,1.65,.71,1.65);
    const end=side*(printer?60.5:59.4);
    pipe(parent,metal,1.06,[[end,69,z-3.8],[side*66,70,z-10],[side*73,70.6,107],
      [side*77,70.1,68],[side*77,67,39],[side*74,58,27]]);
    pipe(parent,leather,1.76,[[side*77,68.6,48],[side*76,65,35],[side*74,58,27],[side*74,44.5,25]]);
    pipe(parent,metal,.91,[[side*12,68,z+2],[side*11,64,z-3],[side*10,62,z-11]]);
    oval(parent,antique,side*10,62,z-11.42,1.12,3.8,2.32).rotation.z=-side*.33;
  }
  pipe(parent,metal,1.47,[[-13,74,z+2],[-8,78,z+3.1],[0,80.3,z+4.3],[8,78,z+3.1],[13,74,z+2]]);
}

export function headwear(head:Object3D,id:Role,hue:number,hair?:Cloth){
  const assembly=group(head);
  assembly.scale.setScalar(.001);
  assembly.name=({1:'Rolled bowler',2:'Silk head wrap',4:'Roller goggles',5:'Fitter cap',7:'Velvet beret',9:'Turner cap'})[id];
  const cloth=felt.clone();
  cloth.name=assembly.name;
  cloth.color.setHex(hue);
  switch(id){
    case 1:bowler(assembly,cloth);break;
    case 2:hair!.color.multiplyScalar(.36);wrap(assembly,cloth,hair!);break;
    case 4:workCap(assembly,cloth,false);goggles(assembly);break;
    case 5:flatCap(assembly,cloth);spectacles(assembly,false);break;
    case 7:beret(assembly,cloth);spectacles(assembly,true);break;
    case 9:workCap(assembly,cloth,true);break;
  }
  batchRigid(assembly);
}
