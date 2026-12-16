import { BufferGeometry, Float32BufferAttribute } from 'three';
import { towerRadius } from './views';

type Vertex={x:number;y:number;h:number};
type Edge={x:number;y:number};
const sides=224,halfStep=Math.PI/sides;
const directions=Array.from({length:sides},(_,i)=>({
  x:Math.cos((2*i+1)*halfStep),y:Math.sin((2*i+1)*halfStep),
}));
const width=towerRadius/18;

// Split a flat face in the slab's own XY frame. Boundary vertices keep
// their bevel height even where a tile is cut by the curved gallery edge.
function split(poly:Vertex[],plane:Edge,d:number){
  const inner:Vertex[]=[],outer:Vertex[]=[];
  let p=poly[poly.length-1],prev=p.x*plane.x+p.y*plane.y-d;
  for(const q of poly){
    const value=q.x*plane.x+q.y*plane.y-d;
    if((value<0)!==(prev<0)){
      const u=prev/(prev-value);
      const edge={x:p.x+(q.x-p.x)*u,y:p.y+(q.y-p.y)*u,h:p.h+(q.h-p.h)*u};
      inner.push(edge);outer.push(edge);
    }
    (value<0?inner:outer).push(q);
    p=q;
    prev=value;
  }
  return {inner,outer};
}

export function flagstones(inner:number,outer:number,level:number){
  const vertices:number[]=[],uv:number[]=[],colours:number[]=[];
  const low=inner*Math.cos(halfStep),high=outer*Math.cos(halfStep);
  let seed=81221+level*313;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  let count=0;
  for(let j=-19;j<19;j++)for(let i=-19;i<20;i++){
    const x=(i+.5-.5*(j&1))*width,y=(j+.5)*width;
    const min=Math.hypot(Math.max(0,Math.abs(x)-width*.5),Math.max(0,Math.abs(y)-width*.5));
    const max=Math.hypot(Math.abs(x)+width*.5,Math.abs(y)+width*.5);
    if(min>=outer||max<=low)continue;
    const nearby=(d:number)=>directions.filter(n=>n.x*x+n.y*y+width*.5*(Math.abs(n.x)+Math.abs(n.y))>=d);
    const rim=max<high?[]:nearby(high);
    const shaft=inner>0&&min<inner?nearby(low):[];
    const tone=.817+rand()*.327;
    const amber=rand()-.5;
    const dx=.0027+.0023*rand(),dy=.002+.003*rand();
    const corners=Array.from({length:4},()=>.004+.028*rand()**3);
    const bevel=.005+.005*rand();
    const h=-.00015-.0014*rand();
    const boundary=(inset:number,height:number)=>{
      const w=width*.5-dx-inset,b=width*.5-dy-inset;
      const [a,c,d,e]=corners.map(n=>n+inset*.4);
      return [[-w+a,-b],[w-c,-b],[w,-b+c],[w,b-d],[w-d,b],[-w+e,b],[-w,b-e],[-w,-b+a]]
        .map(([u,v])=>({x:x+u,y:y+v,h:height}));
    };
    function triangles(poly:Vertex[],exposure:number){
      const emit=(p:Vertex)=>{
        vertices.push(p.x,p.y,p.h);
        uv.push(.5+p.x/(towerRadius*2),.5+p.y/(towerRadius*2));
        colours.push((tone+amber*.12)*exposure,tone*exposure,(tone-amber*.083)*exposure);
      };
      for(let k=2;k<poly.length;k++){
        const a=poly[0],b=poly[k-1],c=poly[k];
        if(Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))<1e-10)continue;
        emit(a);emit(b);emit(c);
      }
    }
    function cut(face:Vertex[],exposure:number){
      for(const edge of rim){
        face=split(face,edge,high).inner;
        if(face.length<3)return;
      }
      if(!shaft.length){triangles(face,exposure);return;}
      // The material outside the inner ring is a union of half-planes.
      // Emit each fragment once, then clip only what is left.
      for(const edge of shaft){
        const pieces=split(face,edge,low);
        triangles(pieces.outer,exposure);
        face=pieces.inner;
        if(face.length<3)return;
      }
    }
    const foot=boundary(0,-.013),shoulder=boundary(.0017,h-.005),face=boundary(bevel,h);
    const start=vertices.length;
    cut(face,1);
    for(let k=0;k<8;k++){
      const n=(k+1)%8;
      cut([foot[k],foot[n],shoulder[n],shoulder[k]],.52);
      cut([shoulder[k],shoulder[n],face[n],face[k]],1.177);
    }
    if(vertices.length>start)count++;
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new Float32BufferAttribute(colours,3));
  geo.computeVertexNormals();
  geo.userData.slabs=count;
  return geo;
}

// Sweep a section along the curved tread. The UVs are in metres, so the
// grain and the wear on a quarter-round do not stretch at the nosing.
export function curvedSection(radius:number,sweep:number,profile:number[][],span=48){
  const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
  let length=0;
  for(let j=0;j<profile.length;j++){
    const [offset,height]=profile[j],r=radius+offset;
    if(j)length+=Math.hypot(offset-profile[j-1][0],height-profile[j-1][1]);
    for(let i=0;i<=span;i++){
      const a=sweep*(i/span-.5);
      vertices.push(r*Math.sin(a),height,r*Math.cos(a));
      uv.push(.27+(i/span)*radius*sweep/2.26,.162+length/1.26);
      const n=j*(span+1)+i;
      if(j&&i)indices.push(n-span-2,n-1,n,n-span-2,n,n-span-1);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
