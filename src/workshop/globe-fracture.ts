import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3, type Object3D } from 'three';

const tau=Math.PI*2;

export function fractureGlobe(globe:Object3D){
  const shell=globe.children.find((n):n is Mesh=>n instanceof Mesh&&n.geometry.type==='SphereGeometry');
  if(!shell)return [];
  const bands=6+Math.floor(Math.random()*3),rows=18,cols=9;
  const edges=Array.from({length:bands},(_,i)=>{
    const phase=Math.random()*tau;
    return Array.from({length:rows+1},(_,j)=>
      (i+.19*Math.sin(j*.52+phase)+.15*(Math.random()-.5))/bands);
  });
  const equator=edges.map(()=>7+Math.floor(Math.random()*5));
  const fragments:Mesh[]=[];
  for(let band=0;band<bands;band++)for(let strip=0;strip<2;strip++){
    const xyz:number[]=[],uv:number[]=[],indices:number[]=[];
    const lo=strip?equator[band]:0,hi=strip?rows:equator[band];
    const count=(hi-lo+1)*(cols+1);
    const p=new Vector3();
    for(const r of [.355,.341])for(let j=lo;j<=hi;j++)for(let i=0;i<=cols;i++){
      const next=band+1;
      const a=edges[band][j],b=next===bands?edges[0][j]+1:edges[next][j];
      const u=a+(b-a)*i/cols,v=(j+(j>0&&j<rows?.112*Math.sin(i*2.1+band)*Math.sin(i*Math.PI/cols):0))/rows;
      const theta=Math.PI*v,phi=u*tau;
      p.set(-Math.cos(phi)*Math.sin(theta),Math.cos(theta),Math.sin(phi)*Math.sin(theta));
      xyz.push(p.x*r,p.y*r,p.z*r);
      uv.push(u,1-v);
    }
    const edge=(a:number,b:number)=>indices.push(a,b,a+count,b,b+count,a+count);
    for(let j=0;j<hi-lo;j++)for(let i=0;i<cols;i++){
      const a=j*(cols+1)+i,b=a+1,c=a+cols+1,d=c+1;
      indices.push(a,c,b,b,c,d,a+count,b+count,c+count,b+count,d+count,c+count);
      if(!i)edge(c,a);
      if(i===cols-1)edge(b,d);
      if(!j)edge(a,b);
      if(j===hi-lo-1)edge(d,c);
    }
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(xyz,3));
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
    g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();
    const piece=new Mesh(g,shell.material);
    piece.name='Globe · enamel shard';
    piece.castShadow=piece.receiveShadow=true;
    fragments.push(piece);
  }
  return fragments;
}
