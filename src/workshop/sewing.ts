import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, type MeshStandardMaterial } from 'three';
import { updateNormals } from './dynamic-normals';
import { place } from './parts';

type Point={u:number;v:number;d:number;color:number;shade?:number};

// Sew details to a dynamic grid. U runs from -1 to 1, V from 0 to 1.
// D is the offset along the normal in millimetres. Store the barycentric
// coordinates just once. The gussets and fastenings then move with the hide
// even across a diagonal and the fillets keep their thickness as it curls.
export function sew(panel:Mesh,mat:MeshStandardMaterial,name:string,cols:number,rows:number){
  const indices:number[]=[],refs:number[]=[],bary:number[]=[],offset:number[]=[],rgb:number[]=[],uv:number[]=[];
  const pigment=new Color();
  function grid(width:number,height:number,form:(s:number,t:number)=>Point,reverse=false){
    for(let j=0;j<=height;j++)for(let i=0;i<=width;i++){
      const point=form(i/width,j/height);
      const u=MathUtils.clamp((1+point.u)/2,0,1)*cols,v=MathUtils.clamp(point.v,0,1)*rows;
      const a=Math.min(cols-1,Math.floor(u)),b=Math.min(rows-1,Math.floor(v));
      const x=u-a,y=v-b,stride=cols+1,corner=b*stride+a;
      if(x+y<=1){
        refs.push(corner,corner+1,corner+stride);
        bary.push(1-x-y,x,y);
      }else{
        refs.push(corner+stride+1,corner+stride,corner+1);
        bary.push(x+y-1,1-x,1-y);
      }
      pigment.setHex(point.color).multiplyScalar(point.shade??1);
      const k=offset.length;
      offset.push(point.d*.001);
      rgb.push(pigment.r,pigment.g,pigment.b);
      uv.push(u/cols,1-v/rows);
      if(!i||!j)continue;
      const p=k-width-2;
      if(reverse)indices.push(p,p+1,k-1,k-1,p+1,k);
      else indices.push(p,k-1,p+1,k-1,k,p+1);
    }
  }
  function finishCut(){
    const g=new BufferGeometry();
    g.setIndex(indices);
    const pos=new Float32BufferAttribute(new Float32Array(offset.length*3),3);
    g.setAttribute('position',pos);
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
    g.setAttribute('color',new Float32BufferAttribute(rgb,3));
    g.boundingSphere=panel.geometry.boundingSphere;
    mat.vertexColors=true;mat.side=DoubleSide;
    place(panel,new Mesh(g,mat)).name=name;
    const source=panel.geometry.attributes;
    const points=source.position.array;
    const b=Float32Array.from(bary),d=Float32Array.from(offset);
    const at=source.position.count*3>65535?Uint32Array.from(refs,n=>n*3):Uint16Array.from(refs,n=>n*3);
    return ()=>{
      const normals=source.normal.array;
      for(let i=0;i<d.length;i++){
        const j=i*3,a=at[j],c=at[j+1],e=at[j+2],z=d[i];
        for(let k=0;k<3;k++){
          pos.array[j+k]=b[j]*(points[a+k]+z*normals[a+k])
            +b[j+1]*(points[c+k]+z*normals[c+k])+b[j+2]*(points[e+k]+z*normals[e+k]);
        }
      }
      pos.needsUpdate=true;
      updateNormals(g);
    };
  }
  return {grid,finishCut};
}
