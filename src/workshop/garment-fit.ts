import { finish } from './parts';
import { Bone, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Matrix4, Mesh, PlaneGeometry,
  SkinnedMesh, Uint16BufferAttribute, Vector3, type MeshStandardMaterial, type Object3D } from 'three';

type Hit={depth:number;index:number;u:number;v:number};
const cache=new WeakMap<Bone,ReturnType<typeof measure>>();

// Sample the outermost jacket triangle in the unposed chest frame. Buckets
// keep fitting local to the pattern row. Sleeves and trousers are separate
// islands, so they cannot pull a button or the waistband onto a limb.
function measure(coat:SkinnedMesh,chest:Bone){
  const {geometry,skeleton,bindMatrix}=coat;
  const {position,skinWeight,skinIndex}=geometry.attributes;
  const index=geometry.index!.array;
  const {start}=geometry.groups[1];
  const torso=skeleton.bones.indexOf(chest);
  const inverse=skeleton.boneInverses[torso],bind=inverse.clone().invert();
  const toChest=inverse.clone().multiply(bindMatrix);
  const points:Vector3[]=[];
  const rows=new Map<number,number[]>();
  for(let k=0;k<index.length;k+=3){
    for(let i=k;i<k+3;i++){
      const n=index[i];
      points[n]??=new Vector3().fromBufferAttribute(position,n).applyMatrix4(toChest);
    }
    const a=points[index[k]],b=points[index[k+1]],c=points[index[k+2]];
    if(k<start&&Math.max(a.y,b.y,c.y)<-.39)continue;
    const last=Math.floor(Math.max(a.y,b.y,c.y)*100);
    for(let r=Math.floor(Math.min(a.y,b.y,c.y)*100);r<=last;r++){
      if(!rows.has(r))rows.set(r,[]);
      rows.get(r)!.push(k);
    }
  }
  function sample(x:number,y:number,face=1,trim=false){
    let result:Hit|undefined;
    for(const k of rows.get(Math.floor(y*100))??[]){
      if(k<start&&!trim)continue;
      const a=points[index[k]],b=points[index[k+1]],c=points[index[k+2]];
      const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y;
      const det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-10)continue;
      const u=((x-a.x)*ey-(y-a.y)*ex)/det;
      const v=((y-a.y)*dx-(x-a.x)*dy)/det;
      if(u< -1e-6||v< -1e-6||u+v>1+1e-6)continue;
      const depth=(1-u-v)*a.z+u*b.z+v*c.z;
      if(!result||face*(depth-result.depth)>0)result={depth,index:k,u,v};
    }
    return result;
  }
  function weights(hit:Hit){
    const map=new Map<number,number>();
    for(const [lane,amount] of [1-hit.u-hit.v,hit.u,hit.v].entries()){
      const n=index[hit.index+lane];
      for(let j=0;j<4;j++){
        const key=skinIndex.getComponent(n,j),influence=amount*skinWeight.getComponent(n,j);
        if(influence>0)map.set(key,(map.get(key)??0)+influence);
      }
    }
    return map;
  }
  // At the hip a front or back projection is tangent to the coat.
  // Rotate each cross section so the ray points along its own +Z.
  function crossSection(x:number,y:number,z:number){
    let result:Hit|undefined;
    for(const k of rows.get(Math.floor(y*100))??[]){
      if(k<start)continue;
      const a=points[index[k]],b=points[index[k+1]],c=points[index[k+2]];
      const ax=a.x*z-(a.z-.045)*x;
      const dx=(b.x-a.x)*z-(b.z-a.z)*x,ex=(c.x-a.x)*z-(c.z-a.z)*x;
      const dy=b.y-a.y,ey=c.y-a.y,det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-10)continue;
      const u=(-ax*ey-(y-a.y)*ex)/det,v=((y-a.y)*dx+ax*dy)/det;
      if(u< -1e-6||v< -1e-6||u+v>1+1e-6)continue;
      const depth=((1-u-v)*a.x+u*b.x+v*c.x)*x+((1-u-v)*a.z+u*b.z+v*c.z-.045)*z;
      if(depth>0&&(!result||depth>result.depth))result={index:k,depth,u,v};
    }
    return result;
  }
  return {coat,chest,skeleton,bind,torso,sample,weights,crossSection};
}

// A continuous waist strap underneath the bib and pouch. Press a
// shallow groove into each rolled edge and follow the jacket weights
// instead of stretching a rigid box through the wearer when they bend.
export function waistStrap(pattern:ReturnType<typeof measure>,leather:MeshStandardMaterial,height:number,clasp:boolean){
  const {skeleton,bind,coat,torso}=pattern;
  const columns=88,rows=8,geometry=new PlaneGeometry(1,1,columns,rows);
  const p=geometry.attributes.position,uv=geometry.attributes.uv;
  const bone=new Uint16BufferAttribute(new Uint16Array(p.count*4),4);
  const weight=new Float32BufferAttribute(new Float32Array(p.count*4),4);
  const toModel=coat.bindMatrix.clone().invert().multiply(bind);
  const point=new Vector3();
  for(let r=0;r<=rows;r++){
    const edge=Math.min(r,rows-r);
    const profile=[.005,.008,.006,.007,.007][edge];
    const row=Array.from({length:columns},(_,c)=>{
      const angle=Math.PI*2*c/columns;
      const x=Math.sin(angle),z=Math.cos(angle),y=height+.019-.038*r/rows+.009*z;
      return {x,y,z,hit:pattern.crossSection(x,y,z)};
    });
    const depth=row.map(({hit})=>hit?.depth??0);
    for(let i=0;i<5;i++){
      const source=depth.slice();
      for(let k=0;k<columns;k++){
        const l=source[(k+columns-1)%columns],h=source[(k+1)%columns];
        depth[k]=Math.max(depth[k],(l+h)*.5);
      }
    }
    for(let c=0;c<=columns;c++){
      const k=c%columns,n=r*(columns+1)+c;
      const {x,y,z,hit}=row[k],radius=depth[k]+profile;
      point.set(x*radius,y,.045+z*radius).applyMatrix4(toModel);
      p.setXYZ(n,point.x,point.y,point.z);
      uv.setXY(n,c/columns*6,r/rows*.28);
      const blend=hit?pattern.weights(hit):new Map([[torso,1]]);
      const top=[...blend].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const sum=top.reduce((s,pair)=>s+pair[1],0);
      top.forEach(([joint,w],i)=>{bone.setComponent(n,i,joint);weight.setComponent(n,i,w/sum)});
    }
  }
  geometry.setAttribute('skinIndex',bone);
  geometry.setAttribute('skinWeight',weight);
  geometry.computeVertexNormals();
  leather.side=DoubleSide;
  const band=new SkinnedMesh(geometry,leather);
  band.name='Waist strap';
  band.bind(skeleton,coat.bindMatrix);
  coat.parent!.add(band);
  if(clasp)buckle(band,columns,rows);
  return band;
}

// Wrap each casting around the same set of belt sections. Blending the
// existing weights keeps the buckle centred when the wearer leans forward.
function buckle(band:SkinnedMesh,columns:number,rows:number){
  const vertices:number[]=[],triangles:number[]=[],colours:number[]=[],uv:number[]=[],bones:number[]=[],weights:number[]=[];
  const {position,skinWeight,skinIndex}=band.geometry.attributes;
  const centre=new Vector3(),p=new Vector3(),tint=new Color();
  const metal=finish(0xffffff,.68,.32);
  metal.vertexColors=true;metal.side=DoubleSide;metal.name='Brass belt clasp';
  function draw(cols:number,steps:number,shape:(s:number,t:number)=>number[]){
    for(let j=0;j<=steps;j++)for(let i=0;i<=cols;i++){
      const [x,y,z,shade,pigment]=shape(i/cols,j/steps);
      const along=x*.001/Math.max(.115,position.getX(2)*columns/(4*Math.PI));
      const column=columns*(along/(2*Math.PI)+1)%columns;
      const row=MathUtils.clamp((.5-y/38)*rows,0,rows);
      const a=Math.floor(column),b=Math.min(rows-1,Math.floor(row));
      const u=column-a,v=row-b,k=b*(columns+1)+a;
      const mix=new Map<number,number>();
      centre.setScalar(0);
      for(const [w,node] of [[(1-u)*(1-v),k],[u*(1-v),k+1],[(1-u)*v,k+columns+1],[u*v,k+columns+2]]){
        centre.addScaledVector(p.fromBufferAttribute(position,node),w);
        for(let lane=0;lane<4;lane++){
          const joint=skinIndex.getComponent(node,lane);
          mix.set(joint,(mix.get(joint)??0)+w*skinWeight.getComponent(node,lane));
        }
      }
      const top=[...mix].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const sum=top.reduce((s,p)=>s+p[1],0);
      for(let lane=0;lane<4;lane++){
        bones.push(top[lane]?.[0]??0);
        weights.push((top[lane]?.[1]??0)/sum);
      }
      const id=vertices.length/3,first=id-cols-2;
      if(i&&j)triangles.push(first,first+1,id-1,id-1,first+1,id);
      vertices.push(centre.x,centre.y+.001*(y-MathUtils.clamp(y,-19,19)),centre.z+z*.001);
      tint.setHex(pigment??0xce9652).multiplyScalar(shade);
      colours.push(tint.r,tint.g,tint.b);
      uv.push(i/cols,j/steps);
    }
  }
  draw(72,10,(s,t)=>{
    const a=2*Math.PI*s,b=2*Math.PI*t;
    const sc=(n:number)=>Math.sign(n)*Math.abs(n)**.372;
    return [(32+3.6*Math.cos(b))*sc(Math.sin(a)),(20+3.4*Math.cos(b))*sc(Math.cos(a)),
      3.9+3.2*Math.sin(b),.8+.21*Math.sin(b)+.068*Math.cos(32*a)];
  });
  for(const sign of [-1,1]){
    draw(10,22,(s,t)=>{
      const a=2*Math.PI*s;
      return [sign*(48+2.25*Math.cos(a)),(2*t-1)*19,2+1.9*Math.sin(a)+2.4*Math.sin(Math.PI*t),.91];
    });
    draw(12,18,(s,t)=>{
      const a=2*Math.PI*s;
      return [67*t-33,sign*8+1.68*Math.cos(a),4.3+1.68*Math.sin(a)+2.84*Math.cos(t*2*Math.PI),.88];
    });
  }
  const geo=new BufferGeometry();
  geo.setIndex(triangles);
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new Float32BufferAttribute(colours,3));
  geo.setAttribute('skinIndex',new Uint16BufferAttribute(bones,4));
  geo.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  geo.computeVertexNormals();
  const clasp=new SkinnedMesh(geo,metal);
  clasp.name='Fitted harness';
  clasp.bind(band.skeleton,band.bindMatrix);
  band.parent!.add(clasp);
}


export function patternFor(worker:Object3D,chest:Object3D){
  if(!(chest instanceof Bone))return;
  const pattern=cache.get(chest);
  if(pattern)return pattern;
  let coat:SkinnedMesh|undefined;
  worker.traverse(o=>{if(o instanceof SkinnedMesh&&Array.isArray(o.material))coat=o});
  if(!coat)return;
  const result=measure(coat,chest);
  cache.set(chest,result);
  return result;
}

// Place a rigid case against the tangent plane of the belt. The case and
// tools remain a single object, so the folding rule cannot bend with the back.
export function seatPouch(pouch:Object3D,pattern:ReturnType<typeof measure>,belt:SkinnedMesh){
  const x=pouch.position.x,y=-.203;
  const back=(x:number,y:number)=>pattern.sample(x,y,-1)?.depth??-.078;
  const dx=MathUtils.clamp((back(x+.026,y)-back(x-.026,y))/.052,-.68,.68);
  const dy=MathUtils.clamp((back(x,y+.033)-back(x,y-.033))/.066,.14,.56);
  const across=new Vector3(1,0,dx).normalize();
  const normal=new Vector3(-dx,-dy,1).normalize();
  const up=new Vector3().crossVectors(normal,across);
  pouch.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(across,up,normal));
  pouch.position.set(x,y,back(x,y)-.0085);
  pouch.updateMatrix();
  const loops=pouch.getObjectByName('Belt loops');
  if(loops instanceof Mesh){
    // Project in the case frame. The belt curves away from the back of
    // the case by a different amount on the two sides of the sacrum.
    const toCase=pouch.matrix.clone().invert().multiply(pattern.bind.clone().invert()).multiply(belt.bindMatrix);
    const p=belt.geometry.attributes.position;
    const points=Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i).applyMatrix4(toCase));
    const index=belt.geometry.index!.array;
    const strap=loops.geometry.attributes.position;
    for(let i=0;i<strap.count;i++){
      const x=strap.getX(i),y=MathUtils.clamp(strap.getY(i),-.009,.009);
      let depth=Infinity;
      for(let j=0;j<index.length;j+=3){
        const a=points[index[j]],b=points[index[j+1]],c=points[index[j+2]];
        const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y;
        const det=dx*ey-dy*ex;
        if(Math.abs(det)<1e-10)continue;
        const u=((x-a.x)*ey-(y-a.y)*ex)/det;
        const v=((y-a.y)*dx-(x-a.x)*dy)/det;
        if(u>=0&&v>=0&&u+v<=1)depth=Math.min(depth,a.z+u*(b.z-a.z)+v*(c.z-a.z));
      }
      const seat=Math.min(.019,depth)+.0011;
      strap.setZ(i,MathUtils.lerp(-.013,seat,strap.getZ(i)));
    }
    loops.geometry.computeVertexNormals();
  }
  const waist=pattern.skeleton.bones.find(b=>b.name==='spine');
  if(waist)waist.attach(pouch);
}

export function cutBib(worker:Object3D,panel:Mesh,columns:number,rows:number){
  const pattern=patternFor(worker,panel.parent!.parent!);
  if(!pattern)return;
  const {chest,skeleton,bind,torso}=pattern;
  const p=panel.geometry.attributes.position;
  const stride=columns+1;
  const radii=new Float32Array(p.count);
  const bones=new Map<number,{joint:Bone;transform:Matrix4;fromChest:Matrix4;indices:number[];values:number[]}>();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),h=p.getY(i)+panel.position.y;
    // The skirt overhangs the coat. Continue the line of the seat
    // instead of snapping it to each independently moving trouser leg.
    const y=Math.max(h,-.336);
    let hit=pattern.sample(x,y,1,true);
    // Keep an overhanging corner at the depth of the nearest stitch
    // inside the coat silhouette, never behind the torso.
    for(let j=1;(!hit||hit.depth<.065)&&j<=6;j++)hit=pattern.sample(x*(1-j*.044),y,1,true);
    if(!hit)continue;
    radii[i]=hit.depth+(y-h)*.31;
    const free=MathUtils.smoothstep(Math.floor(i/stride),1,5);
    for(const [index,value] of pattern.weights(hit)){
      if(index===torso||free===0)continue;
      if(!bones.has(index))bones.set(index,{joint:skeleton.bones[index],transform:new Matrix4(),
        fromChest:skeleton.boneInverses[index].clone().multiply(bind),indices:[],values:[]});
      const link=bones.get(index)!;
      link.indices.push(i);link.values.push(free*value);
    }
  }
  // Stretch across gaps in the double-breasted jacket. At a V opening
  // there can be a large jump from the lapel to the shirt underneath.
  // Relax a copy of the pattern, projecting it back outside after each
  // pass so no stitch can sink below the button or lapel it bridges.
  const cut=radii.slice(),previous=radii.slice();
  for(let pass=0;pass<21;pass++){
    previous.set(cut);
    for(let i=0;i<cut.length;i++){
      const r=Math.floor(i/stride),c=i%stride;
      const left=previous[c>0?i-1:i],right=previous[c<columns?i+1:i];
      const above=previous[r>0?i-stride:i],below=previous[r<rows?i+stride:i];
      cut[i]=Math.max(radii[i],(3*(left+right)+above+below)/8,Math.max(left,right)-.0058,Math.max(above,below)-.0051);
    }
  }
  // Stretch the hide lengthways over the belt and pocket welts. A leather
  // bib bridges the hollows between them, even on a stooped figure.
  for(let i=0;i<p.count;i++){
    const h=p.getY(i)+panel.position.y;
    const belt=.010*Math.exp(-(((h+.182)/.072)**2));
    cut[i]+=.0145+belt+.0032*MathUtils.smoothstep(-h,.215,.324);
  }
  for(let pass=0;pass<62;pass++){
    previous.set(cut);
    for(let i=stride;i<p.count-stride;i++){
      const chord=(previous[i-stride]+previous[i+stride])*.5;
      cut[i]=Math.max(cut[i],chord-.000081);
    }
  }
  for(let i=0;i<p.count;i++){
    const r=Math.floor(i/stride),c=i%stride;
    const x=p.getX(i),h=p.getY(i);
    const u=2*c/columns-1,v=r/rows;
    const drape=.0018*Math.sin(61*x+6*h)+.0028*Math.sin(47*x-9*h)*v;
    const turned=.005*MathUtils.smoothstep(Math.abs(u),.68,1)*v;
    const skirt=MathUtils.smoothstep(-h,.163,.402);
    const flare=skirt*(.0063*Math.sin(12*u+4*h)+.0033*Math.cos(22*u-6*h));
    const bias=Math.abs(u)-.84+.57*v+.065*Math.sin(5*v+u);
    const pull=(.0037*Math.exp(-((bias/.091)**2))-.0014*Math.exp(-(((bias+.127)/.081)**2)))
      *(1-MathUtils.smoothstep(v,.15,.41));
    p.setZ(i,cut[i]+turned+drape+flare+pull);
  }
  p.needsUpdate=true;
  panel.geometry.computeVertexNormals();
  const base=Float32Array.from(p.array),ref=base.slice();
  const inverse=new Matrix4(),point=new Vector3(),pos=new Vector3();
  return ()=>{
    // Only the spine and pelvis normally contribute. Transfer their
    // displacements to a thin collision surface underneath the simulation.
    chest.updateWorldMatrix(true,false);
    inverse.copy(chest.matrixWorld).invert();
    ref.set(base);
    for(const {joint,transform,fromChest,indices,values} of bones.values()){
      transform.copy(inverse).multiply(joint.matrixWorld).multiply(fromChest);
      for(let k=0;k<indices.length;k++){
        const n=3*indices[k];
        pos.fromArray(base,n).add(panel.position);
        point.copy(pos).applyMatrix4(transform).sub(pos).multiplyScalar(values[k]);
        ref[n]+=point.x;ref[n+1]+=point.y;ref[n+2]+=point.z;
      }
    }
    return ref;
  };
}
