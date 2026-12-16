import {
  BufferGeometry, Float32BufferAttribute, Mesh, Quaternion, TorusGeometry, Vector3,
  type Material, type Object3D,
} from 'three';
import { batchRigid, brass, cylinder, dark, edge, finish, group, place, steel } from './parts';
import { fitting } from './parts-index';
import { casting, machinedEnd, turned } from './foundry';
import { radial, towerCenter, floorAt } from './views';
import { gripOf, lineInput, transmits } from './manual-drive';

const tau=Math.PI*2,up=new Vector3(0,1,0);
const headerRadius=2.087,elevation=.46;
const reach=(p:Vector3)=>Math.hypot(p.x,p.z-towerCenter.z);
const azimuth=(p:Vector3)=>Math.atan2(p.x,p.z-towerCenter.z);
const site=(deg:number,r:number,y:number)=>radial(deg*Math.PI/180,r,y);

// Millimetre clearances behind each bench are different. z is the plane
// of the connecting rod in station coordinates. The pipe always turns
// outside the rear edge of the actual top, including the offset press.
const seats:Record<number,[number,number]>={
  1:[-.619,1],2:[-.592,1],3:[-.601,-1],5:[-.599,-1],8:[-.534,1],10:[-.612,1],
};
export function inlet(station:Object3D){
  const id=Number(station.name.slice(8));
  const [z,side]=seats[id];
  const axle=station.getObjectByName(id===1?'Drive · crank':'Flywheel')!;
  if(!lineInput(station)||!transmits(station,gripOf(axle)))throw Error('Uncoupled inlet '+id);
  const axis=station.worldToLocal(axle.getWorldPosition(new Vector3()));
  const centre=new Vector3(axis.x,axis.y,z);
  const toWorld=(dx:number,dy:number,dz=0)=>station.localToWorld(centre.clone().add(new Vector3(dx,dy,dz)));
  const admission=toWorld(side*.051,-.304);
  const riser=toWorld(side*.138,-.304);
  const foot=toWorld(side*.138,elevation-axis.y-station.position.y);
  const bearing=azimuth(foot);
  // Two dog-legs pass between stair cheeks, beside the shelf of the
  // metering desk. Cross over the second rail on the last vertical elbow.
  const arc:Vector3[]=[];
  // The inner service walk crosses these pipes. Drop the line after the
  // shutoff flange and bring it back up at the far cheek. The union, shoe
  // and tube stay below the height of one stair tread.
  function crossing(angle:number,end:number){
    arc.push(radial(angle,2.303,elevation),radial(angle,2.303,.103),
      radial(angle,end,.103),radial(angle,end,elevation));
  }
  let tap=bearing;
  if(id===2||id===3||id===5){
    const lead=id===2?-17:id===3?-74:-110;
    tap=lead*Math.PI/180;
    crossing(tap,3.487);
    arc.push(site(lead,3.89,elevation),site(lead,3.89,.774),site(lead,4.248,.774));
    if(id===5){
      arc.push(radial(bearing,4.25,.774),foot.clone().setY(.774));
    }else{
      const path=id===2?-22:-64.9;
      arc.push(site(path,4.255,.774),site(path,5.39,.774),radial(bearing,5.99,.774),
        radial(bearing,6.129,.774),radial(bearing,6.129,riser.y-.144),
        foot.clone().setY(riser.y-.144));
    }
  }else{
    arc.push(radial(tap,2.303,elevation),radial(tap,2.303,.103),foot.clone().setY(.103));
  }
  const socket=radial(tap,headerRadius,elevation);
  const feed=[socket,...arc,riser,admission];
  // A smaller gravity return leaves the bottom trap and ends in a bolted
  // drain shoe, always clear of the feed and the moving crank.
  const drain=toWorld(0,-.383);
  const toe=toWorld(0,-.429);
  const bottom=toe.clone().setY(floorAt(reach(toe))+.027);
  const returnRun=[drain,toe,bottom];
  return {station,id,axle,axis,centre,side,tap,feed,returnRun};
}
export type Inlet=ReturnType<typeof inlet>;

export const copper=finish(0xb66434,.78,.43);
copper.userData.alloy='copper';
export const marine=finish(0x204d4b,.28,.49);
marine.userData.alloy='enamel';
const leather=finish(0x321f12,.04,.75);

// Constant radius bends meet the straight stock tangentially. Sections
// and Rapier capsules use the very same world-space centreline.
export function elbows(path:Vector3[],r:number) {
  const points=[path[0].clone()];
  for(let i=1;i<path.length-1;i++){
    const p=path[i];
    const a=path[i-1].clone().sub(p),b=path[i+1].clone().sub(p);
    const max=.425*Math.min(a.length(),b.length());
    a.normalize();b.normalize();
    const turn=Math.PI-a.angleTo(b);
    if(turn<.003){points.push(p.clone());continue;}
    const k=Math.tan(turn*.5),d=Math.min(max,r*k);
    const start=p.clone().addScaledVector(a,d);
    const mid=p.clone().addScaledVector(a.clone().add(b).normalize(),Math.hypot(d,d/k));
    const normal=new Vector3().crossVectors(b,a).normalize();
    const radial=start.sub(mid);
    const count=Math.max(3,Math.ceil(turn*7));
    for(let j=0;j<=count;j++)points.push(radial.clone().applyAxisAngle(normal,turn*j/count).add(mid));
  }
  points.push(path.at(-1)!.clone());
  return points;
}

function stock(path:Vector3[],r:number,n:number){
  const pos:number[]=[],normal:number[]=[],uv:number[]=[],indices:number[]=[];
  const binormal=new Vector3(),tangent=new Vector3(),axis=new Vector3(),direction=new Vector3();
  let along=0;
  for(let j=0;j<path.length;j++){
    const p=path[j];
    tangent.set(0,0,0);
    if(j){
      along+=p.distanceTo(path[j-1]);
      tangent.subVectors(p,path[j-1]).normalize();
    }
    if(j+1<path.length)tangent.add(direction.subVectors(path[j+1],p).normalize());
    tangent.normalize();
    if(!j)axis.set(Math.abs(tangent.y)>.88?1:0,Math.abs(tangent.y)>.88?0:1,0);
    binormal.crossVectors(tangent,axis).normalize();
    axis.crossVectors(binormal,tangent);
    for(let i=0;i<=n;i++){
      const a=tau*i/n;
      direction.copy(axis).multiplyScalar(Math.cos(a)).addScaledVector(binormal,Math.sin(a));
      normal.push(...direction.toArray());uv.push(r*a,along);
      pos.push(...direction.multiplyScalar(r).add(p).toArray());
      const k=j*(n+1)+i;
      if(i&&j)indices.push(k-n-2,k-n-1,k,k,k-1,k-n-2);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new Float32BufferAttribute(normal,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));geo.setIndex(indices);
  return geo;
}
export type PipeSpan={a:Vector3;b:Vector3;r:number};
const obstacles=new WeakMap<Object3D,PipeSpan[]>();
export function pipeSpans(root:Object3D){return obstacles.get(root)??[];}

function at(parent:Object3D,p:Vector3,axis:Vector3){
  const item=group(parent,p.x,p.y,p.z);
  item.quaternion.setFromUnitVectors(up,axis.clone().normalize());
  return item;
}
function flange(parent:Object3D,p:Vector3,dir:Vector3,r:number,lite:boolean){
  const joint=at(parent,p,dir);
  cylinder(joint,r*1.39,.0036,leather);
  for(const s of [-1,1]){
    cylinder(joint,r*1.50,r*.345,brass,0,s*(.0018+.172*r),0,28);
    cylinder(joint,r*1.125,r*.36,marine,0,s*(.0018+.518*r),0,22);
  }
  if(!lite)for(let j=0;j<6;j++){
    const x=r*1.27*Math.sin(j*tau/6),z=r*1.27*Math.cos(j*tau/6);
    cylinder(joint,r*.101,r*1.24,steel,x,0,z,8);
    cylinder(joint,r*.154,r*.183,edge,x,r*.545,z,6);
  }
}
function pedestal(parent:Object3D,p:Vector3,dir:Vector3,r:number){
  const y=floorAt(reach(p)),length=p.y-y;
  if(length<.068)return;
  const collar=at(parent,p,dir);
  machinedEnd(collar,r+.008,r-.001,.033,marine);
  cylinder(parent,.012,length-r,steel,p.x,(y+p.y-r)/2,p.z,12);
  cylinder(parent,.041,.013,brass,p.x,y+.007,p.z,8);
  cylinder(parent,.02,.021,marine,p.x,y+.02,p.z,12);
}

// The geometry is authored in metres in room space. Convert just once
// into the station, so unbolting a part or breaking a bench cannot leave
// a freestanding inlet in the central aisle.
export function supply(run:Inlet,lite:boolean){
  const {station,id,feed,returnRun}=run;
  const frame=group(station);
  frame.name='Line · supply '+id;
  frame.position.copy(station.worldToLocal(new Vector3()));
  frame.quaternion.copy(station.getWorldQuaternion(new Quaternion())).invert();
  const spans:PipeSpan[]=[];
  for(const [path,r,material] of [[feed,.0245,copper],[returnRun,.013,steel]] as const){
    const curve=elbows(path,r*2.74);
    place(frame,new Mesh(stock(curve,r,lite?10:r<.02?16:24),material));
    for(let i=1;i<curve.length;i++)spans.push({a:curve[i-1],b:curve[i],r});
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],d=b.clone().sub(a),l=d.length();
      if(i===1&&path===feed)flange(frame,a.clone().lerp(b,Math.min(.54,.145/l)),d,r,lite);
      else if(l>.72)flange(frame,a.clone().lerp(b,.41),d,r,lite);
      if(l>.88&&Math.abs(d.y)<.04&&path===feed){
        const count=Math.ceil(l/1.33);
        for(let k=0;k<count;k++)pedestal(frame,a.clone().lerp(b,(k+.74)/count),d,r);
      }
      if(Math.abs(d.y)>.64){
        for(const t of [.24,.8])machinedEnd(at(frame,a.clone().lerp(b,t),d),r*1.23,r-.001,.021,brass);
      }
    }
  }
  const shoe=returnRun.at(-1)!;
  cylinder(frame,.038,.027,marine,shoe.x,shoe.y-.0135,shoe.z,8);
  cylinder(frame,.021,.023,brass,shoe.x,shoe.y,shoe.z,22);
  const dir=feed[0].clone().sub(towerCenter).setY(0).normalize();
  const tap=at(frame,feed[0].clone().addScaledVector(dir,.05),dir);
  cylinder(tap,.041,.064,marine);
  cylinder(tap,.045,.012,brass,0,.024);
  batchRigid(frame);fitting('support',frame);
  frame.traverse(o=>{if(o instanceof Mesh)o.receiveShadow=o.castShadow=!lite;});
  obstacles.set(station,spans);
  return frame;
}

export function header(tower:Object3D,lite:boolean){
  const inlet=group(tower);
  inlet.name='Line · distributor';
  inlet.scale.set(1/tower.scale.x,1/tower.scale.y,1/tower.scale.z);
  inlet.position.y=(elevation-tower.position.y)/tower.scale.y;
  const hoop=(r:number,t:number,m:Material,y:number)=>{
    place(inlet,new Mesh(new TorusGeometry(r,t,lite?10:20,192),m),0,y).rotation.x=Math.PI/2;
  };
  hoop(headerRadius,.045,copper,0);
  const spans:PipeSpan[]=[];
  for(let j=0;j<72;j++)spans.push({a:radial(tau*j/72,headerRadius,elevation),
    b:radial(tau*(j+1)/72,headerRadius,elevation),r:.045});
  obstacles.set(tower,spans);
  for(let j=0;j<24;j++){
    const a=tau*(j+(j===2?.51:.19))/24;
    const bracket=group(inlet);
    bracket.rotation.y=a;
    const saddle=group(bracket,0,0,headerRadius);
    machinedEnd(saddle,.052,.044,.049,marine).rotation.z=Math.PI/2;
    casting(saddle,.059,.066,.044,.004,steel,0,0,-.052);
    cylinder(saddle,.011,.013,brass,0,0,.053,6).rotation.x=Math.PI/2;
  }
  // The pressure chest is the source. Its spigots end at the plinth
  // casting on the inside and the common steam ring on the outside.
  for(let i=0;i<3;i++){
    const tap=group(inlet);
    tap.rotation.y=tau*i/3;
    turned(tap,[[.031,2.015],[.049,2.015],[.055,2.024],[.044,2.039],
      [.038,2.048],[.038,2.079],[.031,2.079],[.031,2.015]],brass).rotation.x=Math.PI/2;
  }
  batchRigid(inlet);fitting('support',inlet);
  inlet.traverse(n=>{if(n instanceof Mesh)n.receiveShadow=n.castShadow=!lite;});
  return inlet;
}

// Foot and head clearance for the first-person walk. A low run can be
// stepped over, but a waist-high service pipe cannot be walked through.
export function pipeClearance(scene:Object3D){
  const runs=scene.children.flatMap(pipeSpans).map(({a,b,r})=>{
    const dx=b.x-a.x,dz=b.z-a.z;
    const inv=1/Math.max(1e-10,dx*dx+dz*dz);
    return {x:a.x,z:a.z,dx,dz,inv,r:r+.141,lo:Math.min(a.y,b.y)-r,hi:Math.max(a.y,b.y)+r};
  });
  return (x:number,y:number,z:number)=>{
    for(const pipe of runs){
      if(pipe.hi<y+.219||pipe.lo>y+1.77)continue;
      const u=x-pipe.x,v=z-pipe.z;
      const t=Math.max(0,Math.min(1,(u*pipe.dx+v*pipe.dz)*pipe.inv));
      if((u-t*pipe.dx)**2+(v-t*pipe.dz)**2<pipe.r*pipe.r)return false;
    }
    return true;
  };
}
