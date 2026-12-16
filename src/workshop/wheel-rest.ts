import { Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { towerCenter } from './views';

type Contact={x:number;z:number;lo:number;hi:number;floor:number};
type Lean={pivot:Object3D;to:Quaternion;y:number};
const up=new Vector3(0,1,0);
const cell=(x:number,z:number)=>Math.round(x*9)+512*Math.round(z*9);

// Retain the footprint of the actual broken web. A circle would also
// support the missing part of a wheel on a step or on another casting.
function footprint(pivot:Object3D){
  const cells=new Map<number,Contact>(),p=new Vector3();
  pivot.updateMatrixWorld(true);
  pivot.traverseVisible(mesh=>{
    if(!(mesh instanceof Mesh))return;
    const a=mesh.geometry.attributes.position;
    if(!a)return;
    const stride=Math.max(1,Math.floor(a.count/3400));
    for(let i=0;i<a.count;i+=stride){
      p.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld).sub(pivot.position);
      const key=cell(p.x,p.z),c=cells.get(key);
      if(!c)cells.set(key,{x:p.x,z:p.z,lo:p.y,hi:p.y,floor:0});
      else{c.lo=Math.min(c.lo,p.y);c.hi=Math.max(c.hi,p.y);}
    }
  });
  return Array.from(cells.values());
}

export function seatWheels(pivots:Object3D[],ground:(x:number,z:number)=>number){
  const deck=new Map<number,number>(),lean:Lean[]=[];
  const q=new Quaternion(),normal=new Vector3(),p=new Vector3();
  const support=(x:number,z:number)=>Math.max(ground(x,z),deck.get(cell(x,z))??0);

  function fit(pivot:Object3D){
    const points=footprint(pivot);
    if(!points.length)return;
    const base=pivot.position;
    for(const c of points)c.floor=support(base.x+c.x,base.z+c.z);

    // Find the lowest centre of mass whose lower face clears every support.
    let u=0,v=0,cost=Infinity;
    for(let step=.32;step>.009;step*=.5){
      const a=u,b=v;
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const x=a+i*step,z=b+j*step,r2=x*x+z*z;
        if(r2>.43)continue;
        const vertical=Math.sqrt(1-r2);
        let y=-Infinity;
        for(const c of points)y=Math.max(y,c.floor-x*c.x-z*c.z-vertical*c.lo);
        const score=y+.072*r2;
        if(score<cost){cost=score;u=x;v=z;}
      }
    }
    q.setFromUnitVectors(up,normal.set(-u,Math.sqrt(1-u*u-v*v),-v));
    let height=-Infinity;
    for(const c of points){
      p.set(c.x,c.lo,c.z).applyQuaternion(q);
      height=Math.max(height,support(base.x+p.x,base.z+p.z)-p.y);
    }
    for(const c of points){
      p.set(c.x,c.hi,c.z).applyQuaternion(q);
      const id=cell(base.x+p.x,base.z+p.z);
      deck.set(id,Math.max(deck.get(id)??0,height+p.y));
    }
    lean.push({pivot,to:q.clone().multiply(pivot.quaternion),y:height+.002});
  }

  pivots.sort((a,b)=>b.position.y-a.position.y);
  return (dt:number)=>{
    if(pivots.length)fit(pivots.pop()!);
    const k=1-Math.exp(-dt*14);
    for(let i=lean.length-1;i>=0;i--){
      const {pivot,to,y}=lean[i];
      pivot.quaternion.slerp(to,k);
      pivot.position.y+=(y-pivot.position.y)*k;
      if(Math.abs(y-pivot.position.y)<.001&&pivot.quaternion.angleTo(to)<.002){
        pivot.position.y=y;
        pivot.quaternion.copy(to);
        lean.splice(i,1);
      }
    }
    return !pivots.length&&!lean.length;
  };
}

export function plinthHeight(x:number,z:number,r:number){
  if(r<1.68)return .551;
  if(r<2.005&&Math.cos(12*Math.atan2(x,z-towerCenter.z))>.663)return .69;
  if(Math.abs(r-2.058)<.061)return .697;
  return r<2.023?.551:.325;
}
