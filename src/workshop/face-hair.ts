import { eye } from './face-pattern';
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3, type Bone } from 'three';
import type { Role } from './rounds';

const smooth=MathUtils.smoothstep;
const brows={
  // Start, end, height, arch, thickness (millimetres), ends, pigment.
  1:[11,55,17,3.8,7.6,-2.1,0x897463],
  2:[12,54,18,5.1,4.7,-1.7,0x67331e],
  4:[10,55,15,2.4,6.6,-.7,0x2a1812],
  5:[11,54,16,3.4,6.1,-2.6,0x41251c],
  7:[12,53,16,2.2,5.5,-1.4,0x302320],
  9:[10,56,15,3.7,6.3,-1.5,0x4b2d21],
};

type Anchor={x:number;y:number;z:number;triangle:number;u:number;v:number};

// Keep roots on the rendered skin through all the facial poses. A root
// is a point in one triangle, never an offset from an approximate sphere.
export function faceHair(head:Bone,face:Mesh,id:Role){
  if(!(face instanceof SkinnedMesh))return;
  const inverse=face.skeleton.boneInverses[face.skeleton.bones.indexOf(head)];
  const origin=new Vector3().setFromMatrixPosition(inverse.clone().invert());
  const source:BufferGeometry=face.geometry, p=source.attributes.position;
  const triangles=source.index!.array,morphs=source.morphAttributes.position!;
  const cells=new Map<number,number[]>();
  const row=(y:number)=>Math.floor((y-1.659)*400)*80;
  const col=(x:number)=>Math.floor(x*400);
  for(let f=0;f<triangles.length;f+=3){
    const i=triangles[f],j=triangles[f+1],k=triangles[f+2];
    if(p.getY(i)<1.64||p.getY(i)>1.70||p.getZ(i)<.103)continue;
    const left=col(Math.min(p.getX(i),p.getX(j),p.getX(k))),right=col(Math.max(p.getX(i),p.getX(j),p.getX(k)));
    const lo=row(Math.min(p.getY(i),p.getY(j),p.getY(k))),hi=row(Math.max(p.getY(i),p.getY(j),p.getY(k)));
    for(let r=lo;r<=hi;r+=80)for(let c=left;c<=right;c++){
      const bin=cells.get(r+c);
      if(bin)bin.push(f);
      else cells.set(r+c,[f]);
    }
  }
  function project(x:number,y:number):Anchor{
    const hit={x,y,z:-1,triangle:-1,u:0,v:0};
    for(const f of cells.get(row(y)+col(x))??[]){
      const i=triangles[f],j=triangles[f+1],k=triangles[f+2];
      const a=p.getX(i),b=p.getY(i);
      const dx=p.getX(j)-a,dy=p.getY(j)-b,ex=p.getX(k)-a,ey=p.getY(k)-b;
      const det=dx*ey-dy*ex;
      if(det<1.e-13)continue;
      const u=((x-a)*ey-(y-b)*ex)/det, v=(dx*(y-b)-dy*(x-a))/det;
      if(u<0||v<0||u+v>1)continue;
      const z=p.getZ(i)*(1-u-v)+p.getZ(j)*u+p.getZ(k)*v;
      if(z<=hit.z)continue;
      hit.z=z;hit.u=u;hit.v=v;hit.triangle=f;
    }
    return hit;
  }
  const pos:number[]=[],tint:number[]=[],indices:number[]=[],targets=morphs.map(()=>[] as number[]);
  function point(root:Anchor,dx:number,dy:number,dz:number,colour:Color,value:number,curl=0){
    const {x,y,z,triangle:f,u,v}=root;
    pos.push(x-origin.x+dx,y-origin.y+dy,z-origin.z+dz);
    tint.push(colour.r*value,colour.g*value,colour.b*value);
    const i=triangles[f],j=triangles[f+1],k=triangles[f+2];
    for(let m=0;m<morphs.length;m++){
      const shape=morphs[m];
      targets[m].push(
        shape.getX(i)*(1-u-v)+shape.getX(j)*u+shape.getX(k)*v-x,
        shape.getY(i)*(1-u-v)+shape.getY(j)*u+shape.getY(k)*v-y-(m?0:curl),
        shape.getZ(i)*(1-u-v)+shape.getZ(j)*u+shape.getZ(k)*v-z);
    }
  }
  function connect(){
    const n=pos.length/3;
    indices.push(n-4,n-3,n-2,n-2,n-3,n-1);
  }
  let seed=id*1837+319;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const jitter=()=>rand()*2-1;
  const [start,end,level,arch,thickness,fall,hue]=brows[id];
  const base=new Color(hue),lash=new Color(id===2?0x321d15:id===1?0x48362c:0x211711);
  for(const s of [-1,1]){
    // The medial hairs rise from the root of the nose. Beyond the arch,
    // taper the density and let both rows converge into a single tail.
    const path=(t:number)=>level+arch*Math.sin(t*2.85)+fall*t**3+s*.67;
    for(let n=0;n<232;n++){
      const a=.898*rand(),x=start+(end-start)*a+jitter()*1.9;
      const root=thickness*.53*(1-.42*a)*jitter();
      const direction=1.6+7.3*smooth(a,0,.59)+jitter()*1.46;
      const rise=2.2-3.63*a+1.63*jitter()-.56*root;
      const width=(.088+.087*rand())*(id===2?.8:1)*(.13+.87*smooth(a,0,.155));
      const light=(.83+rand()**2*1.65)*(id===1?.58+1.45*rand():1);
      const before=pos.length;
      for(let j=0;j<=5;j++){
        const t=j/5,run=direction*(.57*t+.43*t*t);
        const h=path(a+run/(end-start))+root+rise*t+.72*Math.sin(t*2.7);
        const anchor=project(s*(x+run)*.001,1.659+h*.001);
        if(anchor.triangle<0)break;
        const w=width*.001*(1-t*t*.965);
        const z=.00009+Math.sin(t*2.8)*.00072;
        for(const edge of [-1,1])point(anchor,-edge*s*w*rise/direction,edge*w,z,base,light*(.63+.42*t));
        if(pos.length-before>6)connect();
      }
    }
    // Locate the real boundary with the spherical cornea in each section.
    // The upper row folds down as the lid rolls over the eye on a blink.
    for(const upper of [true,false]){
      const total=upper?94:45;
      for(let n=0;n<total;n++){
        const t=(n+.5+.42*jitter())/total;
        const x=s*(.02215+.02285*t);
        const sign=upper?1:-1;
        let lo=0,hi=.0086;
        for(let j=0;j<8;j++){
          const mid=(lo+hi)*.5;
          const root=project(x,1.659+sign*mid);
          const z=eye.z*.001+Math.sqrt(Math.max(0,(eye.r*.001)**2-(x-s*eye.x*.001)**2-(root.y-eye.y*.001)**2));
          if(root.z<z+.00006)lo=mid;
          else hi=mid;
        }
        const root=project(x,1.659+sign*(hi+.00022+rand()*.00027));
        if(root.triangle<0||hi>.0081)continue;
        const reach=(upper?id===2?.0062:.0043:.00246)*(.42+.68*Math.sin(2.6*t))*(.71+.46*rand());
        const drift=t*.84-.23+.14*jitter();
        const roll=upper?.53+.3*rand():.34+.23*rand();
        const light=.56+.57*rand();
        for(let j=0;j<=5;j++){
          const u=j/5,w=(1-.96*u**1.4)*(upper?.000094:.000054);
          const rise=sign*reach*u*(roll*u-.15);
          const lateral=s*reach*u*drift;
          for(const edge of [-1,1])point(root,lateral+w*edge,rise-edge*drift*w,.00009+reach*u*(1-.35*u),lash,light,upper?reach*u*.91:0);
          if(j)connect();
        }
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new Float32BufferAttribute(tint,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=targets.map((array,i)=>{
    const a=new Float32BufferAttribute(array,3);a.name=morphs[i].name;return a;
  });
  const mat=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.92});
  const detail=new Mesh(geometry,mat);
  detail.name='Brows and lashes';
  detail.morphTargetInfluences=face.morphTargetInfluences;
  head.add(detail);
}
