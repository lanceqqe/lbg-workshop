import { BufferGeometry, Float32BufferAttribute, Mesh, Vector2, type Object3D } from 'three';
import { finish, place } from './parts';
import { daylight } from './daylight';

// Lead cames. Coordinates are the glass painter's datum, on the inner
// surface, in the same left-to-right order used by the orthographic atlas.
// All 28 bays share the vertex and index streams.
export function raisedLead(parent:Object3D,count:number,wall:number,halfBay:number,width:number,height:number){
  const pos:number[]=[],uv:number[]=[],indices:number[]=[],normals:number[]=[];
  const point=(x:number,y:number)=>new Vector2((2*x/width-1)*halfBay,
    daylight.head-(daylight.head-daylight.sill)*y/height);
  const curve=(a:Vector2,b:Vector2,c:Vector2,n:number)=>Array.from({length:n+1},(_,i)=>{
    const t=i/n;
    return a.clone().multiplyScalar((1-t)**2).addScaledVector(b,2*t*(1-t)).addScaledVector(c,t*t);
  });
  function strip(path:Vector2[],r:number,closed=false){
    let length=0;
    for(let i=0;i<path.length;i++){
      const p=path[i],before=path[i-1]??(closed?path.at(-2)!:p),after=path[i+1]??(closed?path[1]:p);
      length+=p.distanceTo(before);
      const side=after.clone().sub(before).normalize();
      const nx=-side.y,ny=side.x;
      for(let j=0;j<5;j++){
        const a=(j-2)*Math.PI/4,dx=Math.sin(a),rise=Math.cos(a);
        const v=pos.length/3;
        pos.push(p.x+r*nx*dx,p.y+r*ny*dx,wall-.024-r*.68*rise+.00006);
        uv.push(length*1.72,j*.123);
        const k=1/Math.hypot(.68*dx,rise);
        normals.push(.68*dx*nx*k,.68*dx*ny*k,-rise*k);
        if(i&&j)indices.push(v-6,v-5,v-1,v-5,v,v-1);
      }
    }
  }
  function round(x:number,y:number,r:number,w:number,n:number){
    strip(Array.from({length:n+1},(_,i)=>point(x+r*Math.cos(2*Math.PI*i/n),y+r*Math.sin(2*Math.PI*i/n))),w,true);
  }
  round(320,203,103,.0167,80);
  round(320,203,91,.0118,76);
  for(const s of [-1,1]){
    const x=320+148*s;
    const arch=(offset:number,base:number,knee:number,ctrl:number,peak:number,r:number)=>{
      const left=point(x-offset,base),right=point(x+offset,base),tip=point(x,peak);
      strip([point(x-offset,height),...curve(left,point(x-knee,ctrl),tip,19),
        ...curve(tip,point(x+knee,ctrl),right,19).slice(1),point(x+offset,height)],r);
    };
    arch(144,525,140,358,270,.0208);
    arch(116,520,113,384,309,.0083);
    const a=point(x,375),b=point(x,653);
    strip([...curve(a,point(x+177,506),b,22),...curve(b,point(x-177,506),a,22).slice(1)],.0118,true);
    round(x,508,45,.0091,48);
    for(const y of [462,621,739]){
      const l=y===462?132:144;
      strip([point(x-l,y),point(x+l,y)],.009);
    }
  }
  const solid=new BufferGeometry();
  solid.setAttribute('position',new Float32BufferAttribute(pos,3));
  solid.setAttribute('uv',new Float32BufferAttribute(uv,2));
  solid.setAttribute('normal',new Float32BufferAttribute(normals,3));solid.setIndex(indices);
  const metal=finish(0x3b4042,.62,.5);
  metal.name='Roof · pressed lead';
  for(let i=0;i<count;i++){
    const came=place(parent,new Mesh(solid,metal));
    came.name='Lead · bay '+i;came.rotation.y=(i+.5)*2*Math.PI/count;
    came.receiveShadow=true;
  }
}
