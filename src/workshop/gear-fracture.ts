import { Group, Mesh, Path, Shape, TorusGeometry, Vector2, type Object3D } from 'three';
import { gearBlank, gearOutline, lighteningCount } from './machines';

const tau=Math.PI*2;
const polar=(angle:number,r:number)=>new Vector2(Math.cos(angle)*r,Math.sin(angle)*r);
const pick=(length:number)=>Math.floor(Math.random()*length);

function damagedWheel(wheel:Object3D,blank:Mesh,split:boolean){
  const pitch=Number(wheel.userData.pitch),teeth=Number(wheel.name.slice(7));
  const detail=!!blank.geometry.attributes.gearSite;
  const holes=lighteningCount(teeth),offset=holes===6 ? .5 : 0;
  const outline=gearOutline(teeth,pitch,detail?5:3);
  const stride=outline.length/teeth,root=1-2.44/teeth;
  const valley=(k:number)=>Math.round((k+offset-.5)*teeth/holes+.5);
  const notch=pick(teeth),lost=1+pick(Math.max(2,Math.round(teeth*.16)));
  const second=(notch+Math.floor(teeth*.43)+pick(3))%teeth;

  function rim(i:number){
    i=(i+teeth)%teeth;
    const points=outline.slice(i*stride,(i+1)*stride);
    if((i+teeth-notch)%teeth>=lost&&i!==second)return points;
    const depth=(root-.7)*(.32+.64*Math.random());
    return [-.86,-.48,-.27,.17,.62,1].map((step,j)=>
      polar((i+.5*step)*tau/teeth,pitch*(j===5?root:root-depth*(.5+.5*Math.random()))));
  }
  function sector(profile:Vector2[],from:number,to:number,whole:boolean){
    const shape=new Shape(profile);
    shape.closePath();
    if(whole){
      const bore=new Path();
      bore.absarc(0,0,pitch*.171,0,tau,true);shape.holes.push(bore);
    }
    for(let k=from;k<to;k++){
      const centre=polar((k+offset)*tau/holes,pitch*.53),hole=new Path();
      hole.absarc(centre.x,centre.y,pitch*.148,0,tau,true);
      shape.holes.push(hole);
    }
    const geometry=gearBlank(shape,teeth,pitch,detail,true);
    geometry.computeBoundingBox();
    return geometry;
  }
  if(!split){
    const profile=Array.from({length:teeth},(_,i)=>rim(i)).flat();
    return {kind:'chipped' as const,blank,replacement:sector(profile,0,holes,true)};
  }

  // Adjacent sectors share a crack between the lightening holes.
  const paths=new Map<number,Vector2[]>();
  function crack(k:number){
    const key=k%holes;
    if(!paths.has(key)){
      const angle=(valley(key)-.5)*tau/teeth;
      const bend=(Math.random()-.5)*.39;
      const path=[polar(angle+bend,.171*pitch)];
      for(let i=1;i<16;i++){
        const t=(i+.4*Math.random())/16;
        const r=.171+(root-.171)*t;
        const deflect=bend*Math.max(0,1-t*3.7)+(.5-Math.random())*(r<.39?.14:r>.69?.12:.052);
        path.push(polar(angle+deflect,r*pitch));
      }
      path.push(polar(angle,root*pitch));
      paths.set(key,path);
    }
    return paths.get(key)!;
  }
  const start=pick(holes),end=start+holes;
  const edges=[start,end];
  const count=(teeth>=28?3:2)+pick(2);
  const cuts=Array.from({length:holes-1},(_,i)=>start+i+1);
  for(let i=1;i<count&&cuts.length;i++)edges.push(cuts.splice(pick(cuts.length),1)[0]);
  edges.sort((a,b)=>a-b);
  const parts:Group[]=[];
  const trim=wheel.children.find((node):node is Mesh=>node instanceof Mesh&&node!==blank);
  for(let n=1;n<edges.length;n++){
    const a=edges[n-1],b=edges[n];
    const lo=valley(a),hi=valley(b),first=crack(a),last=crack(b);
    const profile=[...first];
    for(let i=lo;i<hi;i++)profile.push(...rim(i));
    profile.push(...last.slice(0,-1).reverse());
    const left=first[0].angle(),delta=(last[0].angle()-left+tau)%tau;
    const steps=Math.ceil(13*delta);
    for(let j=1;j<steps;j++)profile.push(polar(left+delta*(1-j/steps),pitch*.171));
    const part=new Group();
    part.name='Fractured gear · '+teeth+' · '+n;
    const web=new Mesh(sector(profile,a,b,false),blank.material);
    web.castShadow=blank.castShadow;web.receiveShadow=blank.receiveShadow;
    web.layers.mask=blank.layers.mask;
    part.add(web);
    if(trim&&teeth===34){
      const length=(hi-lo)*tau/teeth-.085;
      const band=new Mesh(new TorusGeometry(.755,.024,8,Math.ceil(16*length),length),trim.material);
      band.rotation.z=(lo-.5)*tau/teeth+.0425;
      band.position.z=.112;
      band.receiveShadow=true;
      part.add(band);
    }
    parts.push(part);
  }
  return {kind:'split' as const,parts};
}

type WheelDamage=ReturnType<typeof damagedWheel>;
export function planWheels(wheels:Object3D[]){
  const primary=wheels.filter(w=>w.name==='Gear · 34');
  const split=primary.splice(pick(primary.length),1)[0];
  const chipped=primary[pick(primary.length)];
  const jobs:Array<()=>void>=[];
  const results=new Map<Object3D,WheelDamage>();
  for(const wheel of wheels){
    const blank=wheel.children.find((n):n is Mesh=>n instanceof Mesh&&n.geometry.userData.gear);
    if(!blank||!blank.visible||blank.geometry.index?.version)continue;
    const event=wheel===split ? 0 : wheel===chipped ? .60 : Math.random();
    if(event>.79)continue;
    jobs.push(()=>results.set(wheel,damagedWheel(wheel,blank,event<.43)));
  }
  return {results,step(){jobs.pop()?.();}};
}
