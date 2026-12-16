import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, Vector3, type Object3D } from 'three';
import { fabric } from './textiles';
import { finish, place } from './parts';
import type { Role } from './rounds';

const {sin,cos,PI}=Math;
const {lerp,clamp,smoothstep:ease}=MathUtils;
const spot=(x:number)=>Math.exp(-x*x);
const dyes={1:0x5c3626,2:0x633825,4:0x482f25,5:0x573a2d,7:0x3f2726,9:0x372b29};
const upper=finish(0xffffff);
upper.side=DoubleSide;
upper.vertexColors=true;
upper.name='Creased boot leather';

// The knots follow the longitudinal curve of the last. The much longer
// path over the toe gets more texture space than the short heel seam.
const sections=[
  [.018,.060,-.072,.226],[.023,.061,-.071,.225],[.031,.061,-.071,.223],[.045,.061,-.070,.218],
  [.055,.060,-.069,.212],[.064,.059,-.067,.202],[.071,.058,-.065,.187],
  [.075,.057,-.064,.164],[.078,.056,-.063,.138],[.083,.055,-.062,.116],
  [.090,.055,-.061,.102],[.099,.054,-.060,.093],[.106,.054,-.059,.087],
  [.118,.054,-.059,.081],[.13,.055,-.060,.080],[.142,.057,-.062,.081],[.158,.06,-.065,.082],
];
const last=sections.length-1;
function section(r:number){
  r=clamp(r,0,last);
  const k=Math.min(last-1,Math.floor(r)),t=r-k;
  const a=sections[Math.max(0,k-1)],b=sections[k],c=sections[k+1],d=sections[Math.min(last,k+2)];
  return b.map((x,i)=>lerp(x,c[i],t*t*(3-2*t))+.5*t*(1-t)*((1-t)*(c[i]-a[i])+t*(b[i]-d[i])));
}

type Anchor={r:number;a:number;lift:number;shade:number;color?:number};

// Cut and stack leather on the curved last. Each additional layer is
// lifted along the surface normal in millimetres, including the toe box.
export function bootUpper(parent:Object3D,id:Role,side:number,point:(row:number[],a:number)=>Vector3){
  const vertices:number[]=[],indices:number[]=[],uv:number[]=[],dye:number[]=[];
  const pigment=new Color(),colour=dyes[id],heavy=id===4||id===1,wing=id===7||id===2;
  const phase=side*.955+id*2.7;
  const surface=(row:number[],a:number)=>{
    const p=point(row,a);
    const arch=p.z-.112+.27*p.x+.003*sin(67*p.x+phase);
    const wrinkle=.0027*spot((arch-.004)/.009)-.0031*spot((arch+.007)/.006)
      +.0019*spot((arch+.016)/.009);
    p.y+=wrinkle*ease(row[0],.05,.08)*ease(cos(a),-.02,.71);
    const crease=spot((p.y-.094-.014*sin(3*a+phase))/.018)*(1-ease(cos(a),0,.8));
    p.x+=.0023*crease*sin(a);p.z+=.0028*crease*cos(a);
    return p;
  };
  function position(r:number,a:number,lift:number){
    const row=section(r),p=surface(row,a);
    if(lift===0)return p;
    const u=surface(row,a+.002).sub(surface(row,a-.002));
    const v=surface(section(r+.026),a).sub(surface(section(r-.026),a));
    return p.addScaledVector(u.cross(v).normalize(),lift*.001);
  }
  function grid(cols:number,rows:number,shape:(u:number,t:number)=>Anchor){
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const {r,a,lift,shade,color}=shape(i/cols,j/rows);
      const p=position(r,a,lift);
      const k=vertices.length/3,prev=k-cols-2;
      vertices.push(p.x,p.y,p.z);
      const front=(cos(a)+1)*.5;
      const row=section(r);
      const path=row[0]+front*(.226-row[3]);
      uv.push(.51+.29*a+side*.17,path*3.35);
      // Dry toe scuffs, darkened creases, dust near the welt and wear
      // from the opposite shoe along the inside of the heel.
      const grit=.46+.23*sin(147*p.x+78*p.y+phase)+.21*cos(141*p.z-115*p.x)+.1*sin(351*p.y+55*a);
      const toe=ease(p.z,.167,.224)*(.48+grit)*(.81+.28*side*sin(a*5));
      const heel=spot((p.z+.05)/.038)*spot((p.y-.052)/.032)*ease(-p.x*side,.006,.04);
      const fold=spot((p.z-.104+.28*p.x)/.011)*ease(p.y,.056,.079);
      const chalk=spot((p.y-.045-.33*p.x)/.011)*ease(p.z,.156,.198);
      const rub=(heavy?1.18:.86)*(.58*toe+.69*heel+.43*spot((p.y-.03)/.009)*grit+.29*chalk*grit);
      pigment.setHex(color??colour).multiplyScalar(shade*(.91+.14*grit-.28*fold));
      dye.push(pigment.r+rub*.087,pigment.g+rub*.051,pigment.b+rub*.026);
      if(i&&j)indices.push(prev,prev+1,k-1,k-1,prev+1,k);
    }
  }
  grid(72,48,(s,t)=>{
    const r=last*t,a=PI*(s*2-1);
    const tongue=ease(r,8.4,10.5)*(1-ease(Math.abs(a),.25,.51));
    return {r,a,lift:0,shade:1-.49*tongue-.41*spot((r-1)/.55)};
  });
  const cap=(u:number)=>7.78-2.8*u*u-3.89*u**6+(wing?.39*spot(u/.185)-.49*spot((Math.abs(u)-.47)/.21):0);
  // A stiffened toe with a skived return, sunk thread and a rolled edge.
  grid(64,22,(s,t)=>{
    const u=2*s-1,r=lerp(.98,cap(u),t);
    const rim=spot((t-.948)/.052),thread=spot((t-.862)/.036);
    return {r,a:1.074*u,lift:1.66+.6*rim-.45*thread-(t===1?1.28:0),
      shade:(heavy?.7:.84)+.34*rim-.33*thread-.32*spot((t-1)/.032)};
  });
  for(let i=0;i<32;i++){
    grid(2,1,(s,t)=>{
      const u=(i+.13+.73*s)/16-1;
      return {r:lerp(.98,cap(u),.864+.007*(2*t-1)),a:1.074*u,lift:2.08+.31*sin(s*PI),
        shade:.54+.33*sin(s*PI),color:0xb48253};
    });
  }
  // Wrap the heel counter continuously around the back of the quarters.
  grid(46,15,(s,t)=>{
    const a=PI+(2*s-1)*(1.56-.24*t*t);
    const row=lerp(.97,3.4+3.5*spot((a-PI)/1.22),t);
    const dart=spot((t-.864)/.047);
    const returnEdge=t===1||s===0||s===1;
    return {r:row,a,lift:1.76-.46*dart-(returnEdge?1.91:0),shade:.84-.35*dart+.38*spot((t-.929)/.047)};
  });
  const holes=heavy?4:5;
  const eye=(j:number)=>9.95+j*4.58/(holes-1);
  const line=(r:number)=>.534+.036*sin(r-9);
  for(const sign of [-1,1]){
    // Raised lace stays. The curved edges continue around the ankle.
    grid(24,22,(s,t)=>{
      const r=8.27+7.57*t;
      const arc=lerp(line(r)-.212+.39*(1-ease(t,0,.24)),1.44+.48*t,s);
      const dart=spot((s-.073)/.037)+spot((s-.922)/.041);
      const fold=Math.min(1,Math.min(s,1-s,t)*18);
      return {a:sign*arc,r,lift:.39+2.05*fold-.49*dart,shade:.79-.28*dart+.39*spot((s-.041)/.04)};
    });
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new Float32BufferAttribute(dye,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  place(parent,new Mesh(geo,fabric(upper,'hide',1,1,.74))).name='Vamp';
  const lacePoint=(j:number,t:number,lift:number)=>position(eye(j),t*line(eye(j)),lift);
  return {holes,lacePoint,position};
}
