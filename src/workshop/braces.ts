import { Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, PlaneGeometry, Vector3,
  type CatmullRomCurve3, type MeshStandardMaterial, type Object3D } from 'three';
import { fabric } from './textiles';
import { place } from './parts';

const bell=(x:number)=>Math.exp(-x*x);

// A leather cross-section, starting at the underside of the left edge.
// Raised edges, two sunk stitch channels and a softly rounded centre.
const edge=[[-1,-1.26,.28],[-1,-.28,.6],[-.962,.39,1.3],[-.921,.64,1.37],
  [-.869,.38,.84],[-.817,-.17,.54],[-.78,.18,.77],[-.744,-.14,.49],[-.7,.07,1.1],
  [-.55,.29,1.06],[-.26,.39,1.03]];
const section=[...edge,[0,.46,1],...edge.slice().reverse().map(([x,h,c])=>[-x,h,c])];

export function bridleMaterial(base:MeshStandardMaterial){
  const m=fabric(base.clone(),'hide',1,1,1.05);
  m.vertexColors=true;m.side=DoubleSide;
  m.name='Buffed harness straps';
  return m;
}

export function shoulderBrace(parent:Object3D,path:CatmullRomCurve3,w:number,side:number,id:number,leather:MeshStandardMaterial){
  // Length in the flat pattern, before it is moulded onto the coat.
  const length=path.getLength(),rows=Math.ceil(length/.0026),cols=section.length-1;
  const g=new PlaneGeometry(1,1,cols,rows);
  const {position,uv}=g.attributes;
  const dye=new Float32BufferAttribute(new Float32Array(position.count*3),3);
  const lift=new Float32BufferAttribute(new Float32Array(position.count),1);
  const withApron=id===5,phase=side*1.7+.61*id;
  const thread=new Color(0xc79a61);
  thread.r/=leather.color.r;thread.g/=leather.color.g;thread.b/=leather.color.b;
  const p=new Vector3();
  for(let j=0;j<=rows;j++){
    const r=j/rows,t=path.getUtoTmapping(r,0);
    path.getPoint(t,p);
    const back=MathUtils.smoothstep(t,.45,.71);
    const tip=1-MathUtils.smoothstep(t,0,.036);
    const wear=bell((t-.404)/.084)+.66*bell((t-.092)/.061);
    for(let i=0;i<=cols;i++){
      const n=j*(cols+1)+i,[u,h,shade]=section[i];
      const rise=w*(id===9?.98:.78)*tip*(1-Math.sqrt(Math.max(0,1-u*u)));
      const z=withApron?.0019:.005-.017*back;
      const x=w*u*(1-.17*tip)+side*.14*rise;
      position.setXYZ(n,p.x+x,p.y+rise,p.z+z*(withApron?1-2*back:1));
      uv.setXY(n,.46+side*.21+x/.32,r*length/.32);
      const stitch= Math.abs(Math.abs(u)-.78)<.001 && (j+id+(u>0?1:0))%3;
      const edge=Math.abs(u)**5;
      const rub=(.5+.25*Math.sin(52*t+u*5+phase)+.25*Math.cos(114*t-u*3+phase))*wear;
      const value=shade*(.79+.31*rub+.56*edge*rub+.09*Math.sin(117*t+phase+u*5));
      if(stitch)dye.setXYZ(n,thread.r*.67,thread.g*.63,thread.b*.59);
      else dye.setXYZ(n,value*(1+.11*edge),value,value*(1-.16*edge));
      lift.setX(n,.001*(h+(stitch?.58:0)));
    }
  }
  g.setAttribute('color',dye);g.setAttribute('welt',lift);
  g.computeVertexNormals();
  place(parent,new Mesh(g,leather));
}
