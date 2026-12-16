import { plinthHeight, seatWheels } from './wheel-rest';
import { overheadDamage } from './overhead-damage';
import { prepareGallery } from './gallery-damage';
import { fractureGlobe } from './globe-fracture';
import { planWheels } from './gear-fracture';
import {
  Box3, BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh, MathUtils, Matrix4, Mesh,
  MeshStandardMaterial, Object3D, Quaternion, Sphere, Vector3, type Scene,
} from 'three';
import { batchPieces, pieceBounds, pieces, type Piece } from './parts-index';
import { floorAt, terraces, towerCenter } from './views';
import { stairBearings } from './tower';
import { railProfile } from './balustrade';
import type { Surface } from './sound-events';
import { isMachine } from './line-shaft';

const {random,sqrt,cos,sin}=Math;
const tau=Math.PI*2;
type Damage='ash'|'shattered'|'stripped';
export type Strike={root:Object3D;point:Vector3;wait:number;power:number;damage:Damage};

// Two advancing fronts, from the jam and the central engine. The nearest
// stations and those facing the main jet take the brunt. Individual mounts
// have different breaking strengths on every run.
export function planDamage(room:Scene,first:Object3D,origin:Vector3,direction?:Vector3){
  const jet=direction?Math.atan2(direction.x,direction.z):random()*tau;
  const strength=.92+.27*random();
  const strikes:Strike[]=room.children.filter(isMachine).map(root=>{
    const central=root.name==='central-engine';
    const point=root===first&&!central?origin.clone():root.position.clone();
    if(root!==first||central)point.y+=central?2.54:root.name.includes('extractor')?.78:1.48;
    const distance=point.distanceTo(origin);
    const radius=Math.hypot(point.x,point.z-towerCenter.z);
    const facing=cos(Math.atan2(point.x,point.z-towerCenter.z)-jet);
    const energy=.4+1.43/(1+.29*radius)+.83/(1+.47*distance)+.19*facing;
    const power=central?1.63*strength:MathUtils.clamp(energy*strength*(.69+.54*random()),.57,1.91);
    const wait=central?0:root===first?.045:
      Math.min(.34+.11*radius,.22+.122*distance)/strength+.218*random();
    return {root,point,power,wait,damage:central||power>1.02?'shattered':'stripped'};
  });
  const benches=strikes.filter(s=>s.root.name.startsWith('station-')).sort((a,b)=>b.power-a.power);
  // Even in a weak run some casings disintegrate and some frames survive.
  const gone=MathUtils.clamp(benches.filter(s=>s.power>1.39).length,2,4);
  for(const [i,s] of benches.entries()){
    if(i<gone)s.damage='ash';
    else if(i<gone+3)s.damage='shattered';
    else if(i>=benches.length-2)s.damage='stripped';
  }
  return strikes;
}

type Body={
  pivot:Object3D;half:Vector3;v:Vector3;axis:Vector3;spin:number;wait:number;settled:boolean;
  chip:number;rest?:Quaternion;paper:boolean;lastHit:number;
};

// Only the heavy wheels need pairwise contacts. Project a short cylinder
// onto the two axle directions and the directions between the rims. This
// lets discs stack face to face without using a sphere the size of the rim.
function wheelContacts(bodies:Body[]){
  const wheels=bodies.filter(b=>b.chip<0&&/Gear · |flywheel/i.test(b.pivot.name)).map(body=>{
    const {x,y,z:h}=body.half;
    const r=body.pivot.name.includes('Fractured')?.82*sqrt(x*y):Math.max(x,y);
    return {body,r,h,bound:Math.hypot(r,h),inverse:1/Math.max(.00001,r*r*h),axis:new Vector3()};
  });
  const up=new Vector3(0,1,0),gap=new Vector3(),normal=new Vector3(),speed=new Vector3();
  const axes=Array.from({length:6},()=>new Vector3());
  function support(w:typeof wheels[number],axis:Vector3){
    const d=Math.abs(w.axis.dot(axis));
    return w.h*d+w.r*sqrt(Math.max(0,1-d*d));
  }
  return (t:number)=>{
    for(const w of wheels)w.axis.set(0,0,1).applyQuaternion(w.body.pivot.quaternion);
    for(let i=0;i<wheels.length;i++)for(let j=0;j<i;j++){
      const a=wheels[i],b=wheels[j],A=a.body,B=b.body;
      if(t<A.wait||t<B.wait)continue;
      gap.subVectors(B.pivot.position,A.pivot.position);
      if(gap.lengthSq()>=(a.bound+b.bound)**2)continue;
      // Two discs can settle on the same tread in the same substep. The
      // floor prevents a downward correction, so carry the upper one.
      if(A.settled&&B.settled){
        const lift=a.h+b.h-Math.abs(gap.y);
        if(lift>.0001&&gap.x*gap.x+gap.z*gap.z<(a.r+b.r-.004)**2)
          (gap.y>0?B:A).pivot.position.y+=Math.min(lift,.026);
        continue;
      }
      axes[0].copy(a.axis);axes[1].copy(b.axis);axes[2].copy(gap);
      axes[3].copy(gap).addScaledVector(a.axis,-a.axis.dot(gap));
      axes[4].copy(gap).addScaledVector(b.axis,-b.axis.dot(gap));
      axes[5].crossVectors(a.axis,b.axis);
      let depth=Infinity;
      for(const axis of axes){
        if(axis.lengthSq()<1e-8)continue;
        axis.normalize();
        const d=gap.dot(axis);
        const overlap=support(a,axis)+support(b,axis)-Math.abs(d);
        if(overlap<depth){
          depth=overlap;
          normal.copy(axis).multiplyScalar(d<0?-1:1);
          if(depth<=0)break;
        }
      }
      if(depth<=0)continue;
      const wa=A.settled?0:a.inverse,wb=B.settled?0:b.inverse;
      const closing=speed.subVectors(B.v,A.v).dot(normal);
      const impulse=-1.24*Math.min(0,closing)/(wa+wb);
      const correction=Math.min(depth,.11)/(wa+wb);
      A.pivot.position.addScaledVector(normal,-correction*wa);
      B.pivot.position.addScaledVector(normal,correction*wb);
      A.v.addScaledVector(normal,-impulse*wa);
      B.v.addScaledVector(normal,impulse*wb);
      if(Math.abs(normal.y)<.93||Math.abs(closing)>1.5)continue;
      const upper=normal.y>0?b:a,lower=normal.y>0?a:b;
      if(!lower.body.settled||upper.body.settled)continue;
      const body=upper.body,q=body.pivot.quaternion;
      if(!body.rest){
        normal.copy(upper.axis);
        if(normal.y<0)normal.negate();
        body.rest=new Quaternion().setFromUnitVectors(normal,up).multiply(q);
      }
      body.v.multiplyScalar(.81);
      if(body.v.lengthSq()<.014&&q.angleTo(body.rest)<.018)body.settled=true;
    }
  };
}

// A material batch often spans a whole machine. Reuse its original GPU
// buffers but draw only one physical casting, with bounds for that range.
// Masked-out (already removed) parts have only degenerate triangles.
function casting(mesh:Mesh,part:Piece){
  const source=mesh.geometry,attr=source.attributes.position;
  const start=Math.max(source.drawRange.start,part.start);
  const end=Math.min(source.drawRange.start+source.drawRange.count,part.start+part.count);
  if(start>=end)return;
  const p=new Vector3();
  const batch=batchPieces(source);
  const cached=batch&&start===part.start&&end-start===part.count&&batch.includes(part);
  const bounds=cached?pieceBounds(source,part):new Box3();
  if(!cached)for(let j=start;j<end;j++){
    p.fromBufferAttribute(attr,source.index?.getX(j)??j);
    bounds.expandByPoint(p);
  }
  const size=bounds.getSize(p).multiplyScalar(.5).length()*mesh.matrixWorld.getMaxScaleOnAxis();
  if(!Number.isFinite(size)||size<.047||size>1.16)return;
  const geometry=new BufferGeometry();
  for(const [key,attribute] of Object.entries(source.attributes))geometry.setAttribute(key,attribute);
  geometry.setIndex(source.index);
  geometry.setDrawRange(start,end-start);
  geometry.boundingBox=bounds;
  geometry.boundingSphere=bounds.getBoundingSphere(new Sphere());
  const fragment=new Mesh(geometry,mesh.material);
  fragment.castShadow=mesh.castShadow;fragment.receiveShadow=mesh.receiveShadow;
  fragment.layers.mask=mesh.layers.mask;
  fragment.name=mesh.name||'casting';
  fragment.matrixWorld.copy(mesh.matrixWorld);
  return fragment;
}

// Tear a bent plate along a different outline for each batch and run.
// Separate front, broken rim and back faces keep the fracture catching light
// as the piece turns. All profiles fill the unit box used by the floor test.
function shardShape(sides:number){
  const top:Vector3[]=[],bottom:Vector3[]=[],vertices:number[]=[],colours:number[]=[];
  const bend=.18+.53*random(),angle=tau*random();
  for(let i=0;i<sides;i++){
    const a=(i+.46*random())*tau/sides;
    const radius=.55+.45*random();
    const x=cos(a)*radius,z=sin(a)*radius;
    const y=bend*Math.cos(2*a+angle),depth=.22+.53*random();
    top.push(new Vector3(x,y+depth,z));
    bottom.push(new Vector3(x*(.73+.27*random()),y-depth,z*(.78+.22*random())));
  }
  function face(a:Vector3,b:Vector3,c:Vector3,light:number){
    for(const p of [a,b,c]){
      vertices.push(p.x,p.y,p.z);
      colours.push(light,light,light);
    }
  }
  const upper=new Vector3(0,.59,0),lower=new Vector3(0,-.59,0);
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides;
    face(upper,top[j],top[i],1);
    face(lower,bottom[i],bottom[j],.53);
    face(bottom[i],top[i],top[j],1.51);
    face(bottom[i],top[j],bottom[j],1.32);
  }
  const shape=new BufferGeometry();
  shape.setAttribute('position',new Float32BufferAttribute(vertices,3));
  shape.setAttribute('color',new Float32BufferAttribute(colours,3));
  shape.center();
  const extents=shape.boundingBox!.getSize(new Vector3());
  shape.scale(2/extents.x,2/extents.y,2/extents.z);
  shape.computeVertexNormals();
  return shape;
}

// Prepare geometry gradually. The current pose and velocities are
// sampled only at rupture, so cancelling never changes the scene.
export function prepareFractures(room:Scene){
  const queue:BufferGeometry[]=[],wheels:Object3D[]=[];
  for(const root of room.children)if(isMachine(root))root.traverseVisible(node=>{
    if(node.name.startsWith('Gear · '))wheels.push(node);
    if(!(node instanceof Mesh))return;
    const g=node.geometry;
    if(batchPieces(g)||g.userData.gear)queue.push(g);
  });
  const damage=planWheels(wheels);
  const gallery=prepareGallery(room);
  const globe=room.getObjectByName('Tower · globe');
  const shell=globe?fractureGlobe(globe):[];
  return {wheels:damage.results,gallery,shell,step(){
    damage.step();
    gallery.step();
    let budget=110000;
    while(queue.length&&budget>0){
      const g=queue.pop()!;
      if(!g.boundingBox)g.computeBoundingBox();
      const parts=batchPieces(g);
      if(parts)for(const part of parts)if(part.kind!=='screw')pieceBounds(g,part);
      budget-=g.index?.count??g.attributes.position.count;
    }
  }};
}

// Prepare the actual instanced batches and their vertex colours before
// the flash. At release only counts, transforms and tints need filling.
export function prepareShards(rack:Object3D,roots:number,lite:boolean){
  const finish=new MeshStandardMaterial({roughness:.68,metalness:.49,vertexColors:true});
  const profiles=[5,7,9,11];
  const capacity=Math.ceil((roots+4)*(lite?32:64)/profiles.length);
  const chips=profiles.map(sides=>{
    const batch=new InstancedMesh(shardShape(sides),finish,capacity);
    batch.name='Shrapnel · iron, brass and cinders';
    batch.frustumCulled=false;
    batch.instanceMatrix.setUsage(DynamicDrawUsage);
    batch.instanceMatrix.array.fill(0);
    batch.count=0;
    batch.setColorAt(0,new Color());
    rack.add(batch);
    return batch;
  });
  return {chips,dispose(){
    for(const batch of chips){batch.removeFromParent();batch.dispose();batch.geometry.dispose();}
    finish.dispose();
  }};
}

export function wreckage(room:Scene,eye:Vector3,strikes:Strike[],lite:boolean,shards:ReturnType<typeof prepareShards>,
  prepared:ReturnType<typeof prepareFractures>,jet:Vector3){
  const {gallery,shell,wheels}=prepared;
  const bodies:Body[]=[],events:Array<{at:number;hide:Object3D[];show:Object3D[]}>=[];
  const damageCount={intact:0,chipped:0,split:0,pieces:0};
  room.userData.wheelDamage=damageCount;
  const landings=terraces.slice(1).map(({inner,floor},i)=>({
    inner,floor,below:terraces[i].floor,rail:i>0?inner+railProfile.offset:0,
    stairCos:cos(.77/(inner-.54)),gapCos:cos(railProfile.opening),
    openings:stairBearings[i+1].map(a=>new Vector3(sin(a),0,cos(a))),
  }));
  const bounds=new Box3(),local=new Box3(),inv=new Matrix4(),relative=new Matrix4();
  const delta=new Vector3(),normal=new Vector3(),up=new Vector3(0,1,0);
  const offset=new Quaternion(),matrix=new Matrix4();
  const {chips}=shards;
  room.add(...chips);
  const tint=new Color();
  let count=0;
  function launch(pivot:Object3D,half:Vector3,s:Strike,chip=-1){
    const p=pivot.position,extent=half.length();
    const a=tau*random();
    const v=p.clone().sub(s.point).setY(0).normalize();
    v.add(delta.set(cos(a),0,sin(a)).multiplyScalar(.43+.91*random())).normalize();
    const wheel=/gear · |flywheel/i.test(pivot.name);
    const fragment=/Fractured gear|Globe · enamel shard/.test(pivot.name);
    const impulse=1.21*sqrt(s.power/(.36+extent));
    const paper=/web (in|out)|loose sheet/i.test(pivot.name);
    const heavy=1/(1+extent*extent*(wheel?.54:1.72));
    const speed=chip>=0?2.45+random()*3.69:((wheel?1.86:1.12)+random()*3.07)*heavy;
    if(wheel)v.addScaledVector(normal.subVectors(p,towerCenter).setY(0).normalize(),.78).normalize();
    v.multiplyScalar(speed*impulse);
    v.y=(1.73+random()*3.27)*impulse*(chip>=0?1:.84*heavy);
    if(paper){
      v.subVectors(p,towerCenter).setY(0).normalize().multiplyScalar(3.35);
      v.y=2.9;
    }
    // Deflect a trajectory that would cross the lens, without suppressing
    // other debris heading towards the foreground.
    delta.subVectors(eye,p).setY(0);
    const closest=MathUtils.clamp((v.x*delta.x+v.z*delta.z)/(v.x*v.x+v.z*v.z+.001),0,1.7);
    if(closest>0&&Math.hypot(delta.x-v.x*closest,delta.z-v.z*closest)<.62+extent){
      const side=random()>.5?1:-1;
      v.addScaledVector(normal.set(-delta.z,0,delta.x).normalize(),side*(.98+extent)/Math.max(.31,closest));
    }
    const axis=new Vector3(random()-.5,random()-.5,random()-.5).normalize();
    const wait=fragment?s.wait+(s.root.name==='central-engine'?.041:.057):
      paper?.08+p.distanceTo(towerCenter)*.052:s.wait+(s.root.name==='central-engine'?.012:.038)+.064*random();
    bodies.push({pivot,half,v,axis,spin:(1.9+6*random())*impulse*heavy,wait,
      settled:false,chip,paper,lastHit:-1});
  }
  function detach(node:Object3D,s:Strike){
    const pivot=new Group();
    pivot.name='Wreckage · '+node.name;
    // Bounds in the part's own axes allow long shafts and wheels to lie
    // flat. Keep the exact affine transform under non-uniform tower scale.
    pivot.quaternion.setFromRotationMatrix(relative.extractRotation(node.matrixWorld)).normalize();
    inv.makeRotationFromQuaternion(offset.copy(pivot.quaternion).invert());
    bounds.makeEmpty();
    node.traverseVisible(m=>{
      if(!(m instanceof Mesh)||!m.geometry.attributes.normal)return;
      if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
      local.copy(m.geometry.boundingBox!).applyMatrix4(relative.multiplyMatrices(inv,m.matrixWorld));
      bounds.union(local);
    });
    const half=bounds.getSize(new Vector3()).multiplyScalar(.5);
    if(bounds.isEmpty()||!Number.isFinite(half.length())||half.length()<.017||half.length()>2.45)return false;
    bounds.getCenter(pivot.position).applyQuaternion(pivot.quaternion);
    pivot.updateMatrix();
    node.matrix.copy(pivot.matrix).invert().multiply(node.matrixWorld);
    node.matrixAutoUpdate=false;
    pivot.visible=!!node.parent;
    pivot.add(node);room.add(pivot);
    launch(pivot,half,s);
    return true;
  }
  for(const s of strikes){
    const {root,point,damage}=s;
    const tower=root.name==='central-engine',bench=root.name.startsWith('station-');
    const hide:Object3D[]=[],show:Object3D[]=[],joints:Object3D[]=[];
    const parts:Array<{mesh:Mesh;part:Piece}>=[];
    const stripped=damage==='stripped',ash=damage==='ash';
    if(root.name==='station-8'){
      for(const name of ['Printer · web in','Printer · web out']){
        const sheet=root.getObjectByName(name);
        if(sheet?.visible&&sheet.parent)detach(sheet,s);
      }
    }
    if(!ash){
      root.traverseVisible(n=>{
        if(/^(Gear · |Tower · (link|piston|valve|globe|hand)|Flywheel$|Governor · rotating weights|Lathe · drive dogs|Test pump · flywheel|Gallery · flywheel|Extractor · impeller|Isolator · handwheel|Pressure reading|Winder · mandrel|Mill · (lower|upper) roll|Printer · engraved roller)/.test(n.name))
          joints.push(n);
      });
      for(const joint of joints.reverse()){
        if(joint.name==='Tower · globe'){
          joint.matrix.copy(joint.matrixWorld);joint.matrixAutoUpdate=false;
          room.add(joint);hide.push(joint);
          for(const panel of shell){
            panel.matrixWorld.copy(joint.matrixWorld);
            detach(panel,s);
          }
          room.userData.globeShards=shell.length;
          continue;
        }
        if(!joint.name.startsWith('Gear · ')){
          if(stripped||random()<.79)detach(joint,s);
          continue;
        }
        const failure=wheels.get(joint);
        if(!failure){damageCount.intact++;detach(joint,s);continue;}
        damageCount[failure.kind]++;
        if(failure.kind==='chipped'){
          const {blank,replacement}=failure;
          const damaged=blank.clone(false);
          damaged.geometry=replacement;
          damaged.visible=false;
          joint.add(damaged);
          hide.push(blank);show.push(damaged);
          detach(joint,s);
        }else{
          // Keep the original wheel on screen until the same substep in
          // which its pieces separate. Preserve the tower's unequal scales.
          joint.matrix.copy(joint.matrixWorld);joint.matrixAutoUpdate=false;
          room.add(joint);hide.push(joint);
          for(const part of failure.parts){
            part.matrix.copy(joint.matrixWorld);part.matrixAutoUpdate=false;
            part.updateMatrixWorld(true);
            if(detach(part,s))damageCount.pieces++;
          }
        }
      }
    }
    for(const branch of [...root.children]){
      if(tower&&bounds.setFromObject(branch).max.y<.85)continue;
      if(stripped&&bench&&(branch.name.startsWith('Worktop ')||branch.name==='Cast trestle')){
        if(detach(branch,s))continue;
      }
      if(stripped&&!bench&&root.name.includes('extractor'))continue;
      branch.traverseVisible(n=>{
        if('isSprite' in n||'isPoints' in n)hide.push(n);
        if(!(n instanceof Mesh))return;
        if(stripped&&!bench&&n.parent?.userData.bolted)return;
        hide.push(n);
        if(ash||!n.geometry.attributes.normal||!(n.material instanceof MeshStandardMaterial)||n.material.transparent)return;
        if(n.material.emissive.getHex()!==0) return;
        for(const part of pieces(n))if(part.kind!=='screw')parts.push({mesh:n,part});
      });
    }
    events.push({at:s.wait+(tower?.041:.057),hide,show});
    let budget=tower?(lite?49:94):stripped?(lite?7:12):(lite?17:29);
    while(parts.length&&budget){
      const j=Math.floor(random()*parts.length),{mesh,part}=parts[j];
      parts[j]=parts[parts.length-1];parts.pop();
      const bit=casting(mesh,part);
      if(!bit)continue;
      if(detach(bit,s))budget--;
      else bit.geometry.dispose();
    }
    // Small pieces share four draws. A pulverised station sheds mostly
    // black scale and splinters, with no intact mechanism left underneath.
    const n=Math.floor((lite?32:64)*(tower?4:ash?.98:stripped?.37:.81));
    for(let j=0;j<n;j++){
      const pivot=new Object3D(),a=random()*tau,r=random()*(tower?1.93:.92);
      pivot.position.copy(point).add(delta.set(r*cos(a),(random()-.5)*(tower?4.68:1.19),r*sin(a)));
      const size=(ash?.042:.109)*(.22+random()**2)*(tower?1.61:1);
      const batch=chips[count%chips.length];
      const splinter=batch===chips[0],sheet=batch===chips[3];
      const half=new Vector3(size*(.92+random()*(splinter?2.03:1.23)),
        size*(sheet?.096:.19+random()*.54),size*(splinter?.26:.47+random()*.78));
      pivot.quaternion.random();
      tint.setHex(ash?(random()<.84?0x292427:0x816a55):[0x875839,0x413b33,0x94a098,0xcd8e42,0x4a615a][j%5]);
      batch.setColorAt(batch.count++,tint);
      launch(pivot,half,s,count++);
    }
  }
  // A tool already removed by hand may still be lying on a bench that
  // has just disappeared. Transfer it from the paused throwing simulation.
  for(const item of [...room.children])if(item.name.startsWith('Loose · ')){
    const closest=strikes.reduce((a,b)=>item.position.distanceToSquared(a.point)<item.position.distanceToSquared(b.point)?a:b);
    detach(item,closest);
  }
  const rig=overheadDamage(room,jet);
  detach(rig.rod,{root:rig.rod,point:towerCenter,wait:.078,power:.98,damage:'shattered'});
  const table=room.getObjectByName('Optics stand');
  if(table){
    const wait=table.position.distanceTo(towerCenter)*.051+.053;
    const s:Strike={root:table,point:towerCenter,wait,power:.96,damage:'shattered'};
    for(const item of [...table.children])if(item instanceof Mesh&&item.visible)detach(item,s);
  }
  gallery.release(({node,half,kind,wait})=>{
    const normal=node.position.clone().sub(towerCenter).setY(0).normalize();
    const tangent=new Vector3(normal.z,0,-normal.x);
    const rail=kind==='panel',box=kind==='case';
    const speed=rail?1.6+random()*1.88:box?1.08+random()*1.31:1.44+random()*2.36;
    // Loose tools on the inner stands travel outwards. Objects in the
    // recessed wall shelves can only spill back onto the gallery.
    const recessed=Math.hypot(node.position.x,node.position.z-towerCenter.z)>11.5;
    const v=normal.multiplyScalar(recessed?-speed:speed).addScaledVector(tangent,(random()-.5)*(rail?2.1:3.3));
    v.y=rail?1.52+2.01*random():.39+random()*(box?1.12:1.67);
    const axis=tangent.clone().add(delta.set(random()-.5,random()-.5,random()-.5)).normalize();
    bodies.push({pivot:node,half,v,axis,spin:(rail?2.83:4.58)+random()*4.36,
      wait,settled:false,chip:-1,paper:false,lastHit:-1});
  });
  room.userData.fragments=bodies.length;
  room.userData.damage=Object.fromEntries(strikes.map(s=>[s.root.name,s.damage]));
  for(const batch of chips)batch.instanceColor!.needsUpdate=true;
  const collideWheels=wheelContacts(bodies);
  const rims=bodies.filter(b=>b.chip<0&&/Gear · |flywheel/i.test(b.pivot.name)&&b.half.length()>.23);
  let fit:ReturnType<typeof seatWheels>|undefined,seated=false;
  const sample=new Vector3();
  function supportAt(x:number,z:number){
    const dz=z-towerCenter.z,r=Math.hypot(x,dz);
    if(r<2.197)return plinthHeight(x,z,r);
    for(const {inner,floor,below,stairCos,openings} of landings){
      if(r>=inner||r<inner-1.114)continue;
      if(openings.some(v=>v.x*x+v.z*dz>r*stairCos))
        return below+(floor-below)*Math.min(3,1+Math.floor((r-inner+1.114)/.36))/3;
    }
    const floor=floorAt(r);
    return r>6.35?gallery.support(sample.set(x,floor+.6,z),Infinity,floor):floor;
  }
  events.sort((a,b)=>b.at-a.at);
  const contact=new Vector3(),lever=new Vector3(),angular=new Vector3(),basis=new Vector3();
  function sound(b:Body,t:number,surface:Surface,n:Vector3,depth:number,restitution:number){
    if(!room.userData.debrisSound||b.paper||t-b.lastHit<.082)return;
    const size=b.half.length();
    if(size<.047)return;
    // Support point of the oriented box. At an aligned face use its
    // centre, so an axle spinning parallel to the floor stays quiet.
    lever.setScalar(0);
    for(let i=0;i<3;i++){
      basis.setFromMatrixColumn(matrix,i);
      const along=basis.dot(n);
      if(Math.abs(along)>.015)lever.addScaledVector(basis,-Math.sign(along)*b.half.getComponent(i));
    }
    lever.addScaledVector(n,-depth-lever.dot(n));
    contact.copy(b.pivot.position).add(lever);
    angular.crossVectors(b.axis,lever).multiplyScalar(b.rest?0:b.spin).add(b.v);
    const speed=-angular.dot(n);
    if(speed<.85||b.v.dot(n)>-.32)return;
    b.lastHit=t;
    const mass=MathUtils.clamp(size*size*9,.045,12);
    const slip=angular.addScaledVector(n,speed).length();
    room.userData.debrisSound(contact,size,speed,surface,{
      mass,impulse:-(1+restitution)*mass*b.v.dot(n),slip,height:0,edge:0,
    });
  }
  function integrate(dt:number,t:number){
    gallery.integrate(t,dt);
    while(events.length&&events[events.length-1].at<=t){
      const {hide,show}=events.pop()!;
      for(const n of hide)n.visible=false;
      for(const n of show)n.visible=true;
    }
    for(const b of bodies){
      if(b.settled||t<b.wait)continue;
      const {pivot,half,v,chip}=b,p=pivot.position;
      pivot.visible=true;
      if(b.paper&&!b.rest){
        const age=t-b.wait;
        v.multiplyScalar(Math.exp(-dt*1.67));
        v.x+=Math.sin(age*8.4)*dt*2.9;
        v.z+=Math.cos(age*6.7)*dt*1.7;
        v.y-=dt*3.96;
      }else v.y-=9.81*dt;
      p.addScaledVector(v,dt);
      // Check the moving survey camera too, after rebounds and rail deflections.
      if(half.lengthSq()>.025){
        const clearance=half.length()+.21;
        delta.subVectors(p,eye);
        if(delta.lengthSq()<clearance*clearance){
          delta.y=0;
          if(delta.lengthSq()<1e-8)delta.x=1;
          delta.normalize();
          p.addScaledVector(delta,clearance-Math.hypot(p.x-eye.x,p.z-eye.z));
          v.addScaledVector(delta,-1.23*Math.min(0,v.dot(delta)));
        }
      }
      if(b.rest)pivot.quaternion.slerp(b.rest,1-Math.exp(-dt*12));
      else pivot.rotateOnWorldAxis(b.axis,b.spin*dt);
      matrix.makeRotationFromQuaternion(pivot.quaternion);
      const m=matrix.elements;
      const h=Math.abs(m[1])*half.x+Math.abs(m[5])*half.y+Math.abs(m[9])*half.z;
      normal.subVectors(p,towerCenter).setY(0);
      let r=normal.length();
      const limit=12.49-Math.min(.93,half.length()*.72);
      if(r>0)normal.divideScalar(r);
      if(r>limit){
        p.addScaledVector(normal,limit-r);r=limit;
        v.addScaledVector(normal,-1.39*Math.max(0,v.dot(normal)));
      }
      if(p.y+h>8.53){p.y=8.53-h;v.y=-Math.abs(v.y)*.32;}
      if(chip<0&&r>2.18&&r<3.55&&p.y-h<.538){
        const along=(k:number)=>normal.x*m[k]+normal.z*m[k+2];
        const width=Math.hypot(half.x*along(0),half.y*along(4),half.z*along(8));
        const margin=2.18+Math.min(.98,width);
        if(r<margin){
          p.addScaledVector(normal,margin-r);r=margin;
          v.addScaledVector(normal,-1.3*Math.min(0,v.dot(normal)));
        }
      }
      let step=0;
      for(const landing of landings){
        const {inner,floor,below,rail,openings}=landing;
        if(r<inner-1.14||r>inner+1.14||p.y-h>floor+railProfile.height)continue;
        let facing=-1;
        for(const gap of openings)facing=Math.max(facing,normal.dot(gap));
        if(facing>landing.stairCos&&r<inner){
          const tread=MathUtils.clamp(1+Math.floor((r-inner+1.114)/.36),0,3);
          step=below+(floor-below)*tread/3;
        }
        // Small flakes can pass between the bars. Deflect larger parts
        // with the radius of their oriented ellipsoid along the rail normal.
        if(!rail||facing>landing.gapCos||chip>=0&&half.x<.12)continue;
        const dx=half.x*(normal.x*m[0]+normal.z*m[2]);
        const dy=half.y*(normal.x*m[4]+normal.z*m[6]);
        const dz=half.z*(normal.x*m[8]+normal.z*m[10]);
        const width=Math.min(.94,.035+sqrt(dx*dx+dy*dy+dz*dz));
        const side=r<rail?-1:1;
        if(Math.abs(r-rail)>=width||gallery.gap(rail,normal,t))continue;
        const next=rail+side*width;
        p.addScaledVector(normal,next-r);r=next;
        sound(b,t,'metal',delta.copy(normal).multiplyScalar(side),width,.38);
        v.addScaledVector(normal,-side*1.38*Math.min(0,side*v.dot(normal)));
      }
      const ground=r<2.18?.55:Math.max(step,floorAt(r));
      const floor=chip<0&&r>6.35?gallery.support(p,t,ground):ground;
      const surface:Surface=floor>ground?'wood':r<2.18?'metal':'stone';
      if(p.y<floor+h){
        p.y=floor+h;
        sound(b,t,surface,up,h,.26);
        if(chip<0&&r>2.18&&v.y<-2.62&&floor===floorAt(r))room.userData.splash?.(delta.copy(p).setY(floor));
        if(!b.rest&&(v.y> -1.63||b.paper)){
          const axis=half.x<half.y&&half.x<half.z?0:half.y<half.z?1:2;
          normal.setFromMatrixColumn(matrix,axis);
          if(normal.y<0)normal.negate();
          b.rest=new Quaternion().setFromUnitVectors(normal,up).multiply(pivot.quaternion);
        }
        v.y=Math.max(0,-v.y)*.26;v.x*=.79;v.z*=.79;
        b.spin*=.73;
        if(b.rest&&v.lengthSq()<.014&&pivot.quaternion.angleTo(b.rest)<.018)b.settled=true;
      }
      if(chip>=0)chips[chip%chips.length].setMatrixAt(Math.floor(chip/chips.length),
        matrix.compose(p,pivot.quaternion,half));
    }
    if(!fit&&rims.every(w=>w.settled))fit=seatWheels(rims.map(w=>w.pivot),supportAt);
    if(!fit)collideWheels(t);
    else if(!seated)seated=fit(dt);
    for(const batch of chips)batch.instanceMatrix.needsUpdate=true;
  }
  return {integrate,moveLights:rig.tick,settled:()=>seated&&gallery.settled()&&bodies.every(b=>b.settled),dispose:gallery.dispose};
}
