import { profiles } from './face-pattern';
import { followTips } from './groom';
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3, type Bone } from 'three';

// Project every ribbon sample onto the individual upper lip. Barycentric
// coordinates transfer the actual lip morphs, even near the cheek crease.
export function whiskers(head:Bone,face:Mesh,id:number,shade:number){
  if(!(face instanceof SkinnedMesh))return;
  const lipRise=profiles[id as 1|5|9].lip*.001;
  const source:BufferGeometry=face.geometry, p=source.attributes.position, indices=source.index!;
  const origin=new Vector3().setFromMatrixPosition(face.skeleton.boneInverses[face.skeleton.bones.indexOf(head)].clone().invert());
  const rows=new Map<number,number[]>();
  for(let f=0;f<indices.count;f+=3){
    const i=indices.getX(f),j=indices.getX(f+1),k=indices.getX(f+2);
    const lo=Math.min(p.getY(i),p.getY(j),p.getY(k)),hi=Math.max(p.getY(i),p.getY(j),p.getY(k));
    if(hi<1.522||lo>1.61||Math.max(p.getZ(i),p.getZ(j),p.getZ(k))<.10)continue;
    const left=Math.floor(Math.min(p.getX(i),p.getX(j),p.getX(k))*200);
    const right=Math.floor(Math.max(p.getX(i),p.getX(j),p.getX(k))*200);
    for(let row=Math.floor(lo*1000);row<=Math.floor(hi*1000);row++)for(let col=left;col<=right;col++){
      const cell=row*64+col;
      if(!rows.has(cell))rows.set(cell,[]);
      rows.get(cell)!.push(f);
    }
  }
  const positions:number[]=[],colours:number[]=[],coords:number[]=[],triangles:number[]=[];
  const targets=source.morphAttributes.position!.map(()=>[] as number[]);
  const pigment=new Color(shade);
  let seed=3506+id;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function sample(x:number,y:number,gap:number){
    let a=0,b=0,c=0,wa=0,wb=0,wc=0,z=-1;
    for(const f of rows.get(Math.floor(y*1000)*64+Math.floor(x*200))??[]){
      const i=indices.getX(f),j=indices.getX(f+1),k=indices.getX(f+2);
      const dx=p.getX(j)-p.getX(i),dy=p.getY(j)-p.getY(i);
      const ex=p.getX(k)-p.getX(i),ey=p.getY(k)-p.getY(i);
      const det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-12)continue;
      const u=((x-p.getX(i))*ey-(y-p.getY(i))*ex)/det;
      const v=((y-p.getY(i))*dx-(x-p.getX(i))*dy)/det;
      if(u<0||v<0||u+v>1)continue;
      const height=(1-u-v)*p.getZ(i)+u*p.getZ(j)+v*p.getZ(k);
      if(height>z){z=height;a=i;b=j;c=k;wa=1-u-v;wb=u;wc=v;}
    }
    // At the corners of the mouth a narrow slit separates the lip islands.
    if(z<0)z=.163-.48*Math.abs(x);
    positions.push(x-origin.x,y-origin.y,z-origin.z+gap);
    source.morphAttributes.position!.forEach((m,t)=>{
      const delta=(axis:number)=>wa*(m.getComponent(a,axis)-p.getComponent(a,axis))+
        wb*(m.getComponent(b,axis)-p.getComponent(b,axis))+wc*(m.getComponent(c,axis)-p.getComponent(c,axis));
      targets[t].push(delta(0),delta(1),delta(2));
    });
  }
  for(const s of [-1,1])for(let i=0;i<306;i++){
    const backing=i>=245;
    // The part only reaches the first few millimetres of the upper lip.
    // Short, downward hairs in the centre overlap the longer swept ends.
    const band=rnd(),centre=rnd()<.18;
    const start=(centre?.00004:.00027)+rnd()*(centre?.0048:.0128);
    const root=1.5838+.69*lipRise-.0069*band-.003*rnd()+.00068*s;
    const sweep=Math.sin(band*12+s*.72);
    const end=id===1?.037:id===9?.029:.025;
    const tip=centre?start+.003+.009*rnd():end+.011*rnd()+.0024*sweep-(backing?.008:0);
    const sag=centre?.0055+.005*rnd():.006+.010*band+.0056*rnd()+.0017*sweep;
    const turn=centre?0:id===1?.0065:id===9?-.0018:.0014;
    const lift=.0016+.0028*rnd(),phase=rnd()*6.28;
    const light=(.55+.72*rnd())*(backing?.68:1)*(id===1?.83:1);
    const width=(.00024+.00033*rnd())*(backing?2.12:.94);
    for(let j=0;j<=18;j++){
      const t=j/18,offset=positions.length/3;
      const x=s*(start+(tip-start)*t);
      const y=root-sag*(.85*t+.15*t*t)+.0012*Math.sin(phase+t*4)*t+turn*t**5+.0014*sweep*t*t;
      // Bridge the slit between the lip islands while the lower lip moves
      // on a breath. Keep the root bonded to the upper lip.
      const gap=.00223*Math.exp(-(((y-1.5618-lipRise)/.0048)**2))*Math.min(1,t*2);
      // At the nostril the tip of a centre hair can be above a different
      // triangle when the upper lip lifts. Arch over the alar crease.
      const alar=Math.exp(-(((Math.abs(x)-.0128)/.0062)**2+((y-1.5838)/.0048)**2));
      const arch=id===5?.00215*alar*Math.min(1,2.2*t):0;
      const stand=.000128+arch+gap+(.0016+lift*Math.sin(2.84*t))*Math.min(1,t*6)+.00052*t*Math.sin(t*6+phase);
      for(const edge of [-1,1]){
        sample(x,y+edge*width*(1-t*t)*(.32+.68*Math.min(1,t*6)),stand);
        const tone=light*(.31+.74*Math.sin(t*2.36));
        colours.push(pigment.r*tone,pigment.g*tone,pigment.b*tone);
        coords.push(edge*.5+.5,t);
      }
      if(j)triangles.push(offset-2,offset-1,offset,offset,offset-1,offset+1);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colours,3));
  geo.setAttribute('uv',new Float32BufferAttribute(coords,2));
  geo.setIndex(triangles);geo.computeVertexNormals();
  geo.morphTargetsRelative=true;
  geo.morphAttributes.position=targets.map((values,i)=>{
    const attribute=new Float32BufferAttribute(values,3);
    attribute.name=source.morphAttributes.position![i].name;
    return attribute;
  });
  const follow=new Float32BufferAttribute(new Float32Array(positions.length),3);
  follow.name='Whisker tip inertia';
  for(let i=0;i<follow.count;i++){
    const t=coords[2*i+1]**2;
    follow.setXYZ(i,Math.sign(positions[3*i])*.00024*t,.00057*t,.00027*t);
  }
  geo.morphAttributes.position.push(follow);
  const fibre=new MeshStandardMaterial({side:DoubleSide,roughness:.88,vertexColors:true,alphaToCoverage:true});
  fibre.customProgramCacheKey=()=> 'whisker-coverage';
  fibre.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vWhisker;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvWhisker=uv;');
    shader.fragmentShader='varying vec2 vWhisker;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      float edge=min(vWhisker.x,1.-vWhisker.x);
      float tip=smoothstep(.72,1.,vWhisker.y);
      diffuseColor.a*=smoothstep(-.4,.46,edge/max(.01,fwidth(vWhisker.x)))*(1.-.52*tip);`);
  };
  const mesh=new Mesh(geo,fibre);
  mesh.name='Moustache · lip anchors';
  followTips(head,lag=>{
    const w=mesh.morphTargetInfluences!;
    face.morphTargetInfluences!.forEach((value,k)=>w[k]=value);
    w[w.length-1]=Math.tanh(32*lag.x+14*lag.y);
  });
  head.add(mesh);
  return mesh;
}
