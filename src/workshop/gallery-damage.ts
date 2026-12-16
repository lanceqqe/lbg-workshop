import {
  Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, MathUtils, Matrix4,
  Mesh, Quaternion, Sphere, Vector3, type Scene,
} from 'three';
import { railProfile, railSections, type RailSection } from './balustrade';
import { pieces, type Mount, type Piece } from './parts-index';
import { fittedSpan } from './picked-part';
import { terraces, towerCenter } from './views';

const {clamp,smoothstep}=MathUtils;
type Kind='cabinet'|'case'|'instrument'|'book'|'panel'|'bend'|'post';
type Selection={kind:Kind;parts:Map<Mesh,Piece[]>;rail?:RailSection};
type Loose={node:Group;half:Vector3;kind:Kind;wait:number};
type Step=(time:number,dt:number)=>boolean;
const axisX=new Vector3(1,0,0),axisY=new Vector3(0,1,0);

function indices(source:BufferGeometry,spans:Piece[]){
  const original=source.index?.array;
  const n=spans.reduce((sum,p)=>sum+p.count,0);
  const out=source.attributes.position.count>65535?new Uint32Array(n):new Uint16Array(n);
  let cursor=0;
  for(const part of spans){
    if(original)out.set(original.subarray(part.start,part.start+part.count),cursor);
    else for(let i=0;i<part.count;i++)out[cursor+i]=part.start+i;
    cursor+=part.count;
  }
  return out;
}

// The hall is batched by finish, not object. Keep matching spans from
// different metals, glass and wood on a single physical pivot.
function recover(group:Selection){
  const node=new Group(),box=new Box3(),axis=new Vector3(),point=new Vector3();
  const shapes=new Map<Mesh,BufferGeometry>();
  for(const [mesh,parts] of group.parts){
    const source=mesh.geometry,subset=indices(source,parts);
    const g=new BufferGeometry();
    g.attributes={...source.attributes};
    g.setIndex(new BufferAttribute(subset,1));
    const bounds=g.boundingBox=new Box3();
    for(const id of subset)bounds.expandByPoint(point.fromBufferAttribute(source.attributes.position,id));
    g.boundingSphere=bounds.getBoundingSphere(new Sphere());
    box.union(bounds.clone().applyMatrix4(mesh.matrixWorld));
    shapes.set(mesh,g);
  }
  const centre=box.getCenter(new Vector3());
  const angle=group.rail?.angle??Math.atan2(-centre.x,towerCenter.z-centre.z);
  node.quaternion.setFromAxisAngle(axisY,angle);
  const inverse=new Matrix4().makeRotationY(-angle),local=new Matrix4();
  box.makeEmpty();
  for(const [mesh,g] of shapes){
    local.multiplyMatrices(inverse,mesh.matrixWorld);
    for(const id of g.index!.array)box.expandByPoint(point.fromBufferAttribute(g.attributes.position,id).applyMatrix4(local));
  }
  box.getCenter(node.position).applyQuaternion(node.quaternion);
  const half=box.getSize(axis).multiplyScalar(.5);
  node.updateMatrix();
  inverse.copy(node.matrix).invert();
  for(const [mesh,g] of shapes){
    const piece=new Mesh(g,mesh.material);
    piece.matrixAutoUpdate=false;
    piece.matrix.multiplyMatrices(inverse,mesh.matrixWorld);
    piece.layers.mask=mesh.layers.mask&~(1<<7);
    if(half.length()<.45)piece.layers.disable(6);
    if(half.length()<.19)piece.layers.disable(1);
    piece.receiveShadow=mesh.receiveShadow;
    piece.castShadow=mesh.castShadow;
    node.add(piece);
  }
  node.name='Wreckage · '+group.kind;
  return {node,half};
}

function warpRail(node:Group,rail:RailSection,wait:number):Step{
  const tracks:Array<{start:Float32Array;change:Float32Array;attr:BufferAttribute}>=[];
  const delta=new Vector3(),p=new Vector3(),world=new Matrix4(),local=new Matrix4();
  const buckle=.24+.45*Math.random(),torsion=Math.random()-.5;
  for(const mesh of node.children){
    if(!(mesh instanceof Mesh))continue;
    const g:BufferGeometry=mesh.geometry,ids=g.index!.array,map=new Map<number,number>();
    for(const id of ids)if(!map.has(id))map.set(id,map.size);
    for(const [name,attr] of Object.entries(g.attributes)){
      const data=new Float32Array(map.size*attr.itemSize);
      for(const [old,id] of map)for(let i=0;i<attr.itemSize;i++)
        data[id*attr.itemSize+i]=attr.getComponent(old,i);
      g.setAttribute(name,new BufferAttribute(data,attr.itemSize));
    }
    for(let i=0;i<ids.length;i++)ids[i]=map.get(ids[i])!;
    const attr=g.attributes.position as BufferAttribute;
    attr.setUsage(DynamicDrawUsage);
    const start=new Float32Array(attr.array),change=new Float32Array(start.length);
    world.multiplyMatrices(node.matrix,mesh.matrix);
    local.copy(world).invert();
    for(let i=0;i<attr.count;i++){
      p.fromBufferAttribute(attr,i).applyMatrix4(world);
      const height=clamp((p.y-terraces[rail.level].floor)/railProfile.height,0,1);
      delta.subVectors(p,towerCenter).setY(0).normalize();
      const along=Math.abs(delta.x*Math.cos(rail.angle)-delta.z*Math.sin(rail.angle));
      const u=rail.span?clamp(2*along/rail.span,0,1):0;
      const bend=rail.span?Math.pow(1-u,1.42):.67;
      const shift=buckle*bend*height;
      p.addScaledVector(delta,shift).addScaledVector(axisY,-shift*(.36+.62*height));
      p.x+=torsion*shift*delta.z;p.z-=torsion*shift*delta.x;
      p.applyMatrix4(local).sub(delta.fromBufferAttribute(attr,i)).toArray(change,3*i);
    }
    g.boundingSphere!.radius+=buckle;
    tracks.push({attr,start,change});
  }
  return time=>{
    const t=time-wait;
    if(t<0)return false;
    const k=t>.48?1:1.-Math.exp(-t*13)*Math.cos(t*19);
    for(const {attr,start,change} of tracks){
      for(let i=0;i<start.length;i++)attr.array[i]=start[i]+k*change[i];
      attr.needsUpdate=true;
    }
    if(t<.48)return false;
    for(const m of node.children)if(m instanceof Mesh)m.geometry.computeVertexNormals();
    return true;
  };
}

function overturn(room:Scene,item:Loose):Step{
  const {node,half,wait}=item;
  const base=node.position.clone(),rotation=node.quaternion.clone();
  const inward=new Vector3(0,0,1).applyQuaternion(rotation);
  const r=Math.hypot(base.x,base.z-towerCenter.z),upper=r>9;
  const floor=upper?1.92:1.24,inner=upper?8.76:6.55,outer=upper?11.87:8.41;
  const shift=r-clamp(r-.4-.59*Math.random(),inner+half.y,outer-half.y);
  const yaw=(Math.random()-.5)*.22;
  let speed=1.23+Math.random()*.98,angle=0,hits=0;
  const tip=new Quaternion(),turn=new Quaternion();
  return (time,dt)=>{
    const age=time-wait;
    if(age<=0)return false;
    speed+=dt*7.35*Math.sin(angle+.14)/half.y;
    angle+=speed*dt;
    if(angle>=Math.PI/2){
      angle=Math.PI/2;
      if(!hits){
        room.userData.debrisSound?.(node.position,half.y,speed*half.y,'stone',
          {mass:12,impulse:15*speed,slip:1.8,height:0,edge:0});
        room.userData.splash?.(node.position.clone().setY(floor));
      }
      speed*=-.16;hits++;
    }
    const sn=Math.sin(angle),cs=Math.cos(angle);
    const clearance=outer-r-half.y*sn-half.z*cs;
    node.position.copy(base).addScaledVector(inward,Math.max(-clearance,shift*sn*sn-.19*sn*cs));
    node.position.y=floor+half.y*cs+half.z*sn;
    node.quaternion.copy(rotation).multiply(turn.setFromAxisAngle(axisY,sn*yaw)).multiply(tip.setFromAxisAngle(axisX,-angle));
    return hits>=3;
  };
}

export function prepareGallery(room:Scene){
  const sources=room.children.filter(n=>n.name==='Pattern stores and steam manifold'||n.name==='Hall · columns and trusses');
  const groups=new Map<Mount,Selection>(),owners=new Map<Mount,Mount|null>();
  const updates=new Map<Mesh,{source:BufferGeometry;trimmed:BufferGeometry}>();
  const cabinets:Loose[]=[];
  const prepared:Loose[]=[],motion:Step[]=[],gaps:RailSection[]=[];
  const phase=Math.random()*Math.PI*2;
  const stats={cabinet:0,case:0,instrument:0,book:0,panel:0,bend:0,post:0};
  function select(link:Mount):Mount|null|undefined{
    if(owners.has(link))return owners.get(link);
    const rail=railSections.get(link);
    let kind:Kind|undefined;
    let root=link;
    while(root.parents.length)root=root.parents[0];
    let owner=link;
    if(rail){
      const a=rail.angle;
      const pressure=.52*Math.cos(4*a+phase)+.31*Math.sin(7*a+rail.level)+.17*Math.cos(13*a+phase);
      if(rail.span){
        if(pressure>.46)kind='panel';
        else if(pressure>-.03)kind='bend';
      }else if(pressure>.55)kind='post';
    }else if(link.name==='Store · case'){
      if(Math.random()<.48||link.parents[0]?.name==='Store · case'&&select(link.parents[0]))kind='case';
    }else if(link.name==='Store · book'){
      if(Math.random()<.17)kind='book';
    }else{
      const portable=link.handling==='carry';
      const gauge=/^(Switchboard · meter|Chart · dial|Condenser · gauge)/.test(link.name);
      if((portable||gauge)&&Math.random()<(portable?.38:.36))kind='instrument';
      else if(root.name==='Gallery · pedestal'){owner=root;kind='cabinet';}
    }
    owners.set(link,kind?owner:null);
    if(kind&&!groups.has(owner))groups.set(owner,{kind,parts:new Map(),rail});
    return kind?owner:null;
  }
  function index(){
    const source=sources.pop()!;
    source.traverseVisible(n=>{
      if(!(n instanceof Mesh)||!n.geometry.attributes.normal)return;
      const keep:Piece[]=[];
      let changed=false;
      for(const part of pieces(n)){
        const link=part.mount;
        const owner:Mount|null|undefined=link&&!link.detached&&fittedSpan(n,part)?select(link):null;
        if(!owner){keep.push(part);continue;}
        const parts:Map<Mesh,Piece[]>=groups.get(owner)!.parts;
        if(!parts.has(n))parts.set(n,[]);
        parts.get(n)!.push(part);
        changed=true;
      }
      if(changed){
        const source=n.geometry,trimmed=new BufferGeometry();
        trimmed.attributes={...source.attributes};
        trimmed.setIndex(new BufferAttribute(indices(source,keep),1));
        trimmed.boundingBox=source.boundingBox;
        trimmed.boundingSphere=source.boundingSphere;
        updates.set(n,{source,trimmed});
      }
    });
  }
  function stage(group:Selection){
    if(!group.parts.size)return;
    const {node,half}=recover(group);
    const distance=Math.hypot(node.position.x,node.position.z-towerCenter.z);
    const wait=.053+.051*distance+.076*Math.random();
    const item={node,half,wait,kind:group.kind};
    prepared.push(item);stats[item.kind]++;
    if(item.kind==='cabinet'){
      cabinets.push(item);
      motion.push(overturn(room,item));
    }
    if(item.kind==='bend'||item.kind==='post')motion.push(warpRail(node,group.rail!,wait));
    if(item.kind==='panel')gaps.push(group.rail!);
  }
  function step(){
    if(sources.length){index();return;}
    for(let i=0;i<2&&groups.size;i++){
      const [owner,group]=groups.entries().next().value!;
      groups.delete(owner);stage(group);
    }
  }
  return {
    step,
    release(launch:(item:Loose)=>void){
      while(sources.length||groups.size)step();
      room.userData.propDamage=stats;
      for(const [mesh,{trimmed}] of updates){
        mesh.geometry=trimmed;
        mesh.visible=!!trimmed.index!.count;
      }
      for(const item of prepared){
        room.add(item.node);
        if(item.kind!=='cabinet'&&item.kind!=='bend'&&item.kind!=='post')launch(item);
      }
      owners.clear();
    },
    gap(radius:number,normal:Vector3,t:number){
      if(t<.053+radius*.051)return false;
      for(const rail of gaps){
        if(Math.abs(terraces[rail.level].inner+railProfile.offset-radius)>.01)continue;
        if(normal.x*Math.sin(rail.angle)+normal.z*Math.cos(rail.angle)>Math.cos(rail.span*.5))return true;
      }
      return false;
    },
    integrate(time:number,dt:number){
      for(let i=motion.length-1;i>=0;i--)if(motion[i](time,dt))motion.splice(i,1);
    },
    support(p:Vector3,time:number,floor:number){
      if(time<.95||p.y<1.21||p.y>3.35)return floor;
      for(const {node,half,wait} of cabinets){
        const dx=p.x-node.position.x,dz=p.z-node.position.z;
        if(time-wait<.49||dx*dx+dz*dz>4.12)continue;
        const q=node.quaternion;
        const tilt=2*(q.w*q.x-q.y*q.z);
        if(tilt>-.982)continue;
        const top=node.position.y+half.z;
        if(top<=floor||p.y<top-.085)continue;
        const tx=1-2*(q.y*q.y+q.z*q.z),tz=2*(q.x*q.z-q.y*q.w);
        if(Math.abs(dx*tx+dz*tz)<half.x&&Math.abs(dz*tx-dx*tz)<half.y)floor=top;
      }
      return floor;
    },
    settled:()=>motion.length===0,
    dispose(){
      for(const [mesh,{source}] of updates){
        mesh.geometry.dispose();mesh.geometry=source;mesh.visible=true;
      }
      for(const {node} of prepared){
        for(const part of node.children)if(part instanceof Mesh)part.geometry.dispose();
        node.removeFromParent();
      }
      motion.length=prepared.length=0;
      updates.clear();
    },
  };
}
