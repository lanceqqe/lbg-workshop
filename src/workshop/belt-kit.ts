import { DoubleSide, MathUtils, Mesh, PlaneGeometry, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import { bead, bend, casting, turned } from './foundry';
import { batchDetails, box, brass, cylinder, dark, finish, group, place, steel } from './parts';
import { widthAt } from './build';
import type { Trade } from './bench-mechanism';

const {sin,cos,PI}=Math;
const shaped=(x:number,k:number)=>Math.sign(x)*Math.abs(x)**k;
const flax=finish(0xb78a58,.03,.77);
const binding=finish(0x301c19,.04,.57);
const leatherwork={
  1:[.058,.096,.047],2:[.059,.110,.052],4:[.071,.103,.057],
  7:[.064,.108,.045],9:[.065,.104,.052],
};

export function beltKit(harness:Object3D,id:Trade,leather:MeshStandardMaterial,band:MeshStandardMaterial){
  const side=id===2||id===4?1:-1;
  const pouch=group(harness,side*.074*widthAt(id,-.20));
  pouch.name='Belt pouch';
  const [radius,length,depth]=leatherwork[id];
  const open=id===1||id===7||id===9;
  const roll=id===4?.26:.18;
  const centre=-depth*.5-.008;
  function cut(cols:number,rows:number,f:(a:number,b:number)=>Vector3,m=leather){
    const g=new PlaneGeometry(1,1,cols,rows);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const q=f((i%(cols+1))/cols,Math.floor(i/(cols+1))/rows);
      p.setXYZ(i,q.x,q.y,q.z);
    }
    g.computeVertexNormals();
    m.side=DoubleSide;
    return place(pouch,new Mesh(g,m));
  }
  // The split bellows make a soft case with an open, rolled mouth
  // and a continuous bottom. The local origin is the belt attachment.
  const profile=[[.01,.01,0],[.7,.74,.018],[.88,.89,.05],[.96,.97,.094],
    [.983,.99,.16],[1,.99,.32],[.994,.984,.53],[1,.987,.73],[.981,.952,.85],
    [.971,.964,.92],[.979,.998,.958],[.984,1,.987],[.967,.94,1],[.942,.886,1],
    [.914,.84,.973],[.908,.794,.84],[.86,.75,.22],[.06,.08,.14]];
  const edge=(u:number,t:number)=>{
    const [wide,thick,h]=profile[Math.round(t*(profile.length-1))];
    const theta=2*PI*u,x=shaped(sin(theta),.51),z=shaped(cos(theta),.5);
    const dart=Math.exp(-((z/.32)**2));
    return new Vector3(x*(radius*wide-.006*dart*h),.021-length*(1-h)+(.0024*x+.0022*cos(3*theta))*h,
      centre+z*thick*depth*.5+.0024*sin(theta*5+.36)*sin(3*PI*h)*h);
  };
  cut(56,profile.length-1,edge);
  for(const sign of [-1,1]){
    const x=sign*radius*.55;
    bend(pouch,[[x,.019,-.005],[x,.013,-.009],[x,-.011,-.01],[x,-.027,-.01]],.002,band,12);
    const line=Array.from({length:10},(_,i)=>edge(.5+sign*.118,(i+2)/(profile.length-1)).toArray());
    bend(pouch,line,.00158,binding,19);
  }
  const flap=(u:number,t:number)=>{
    const s=2*u-1;
    const cliff=(open?.037:.055)+.019*(1-s*s);
    const fall=.022-t*cliff+.003*s;
    const rounded=1-roll*s**6*MathUtils.smoothstep(t,.7,1);
    const reach=depth+.012-.016*(1-MathUtils.smoothstep(t,0,.19))+.0025*sin(PI*t);
    return new Vector3(s*radius*rounded,fall,-reach+.007*s**4+.002*MathUtils.smoothstep(t,.91,1));
  };
  cut(40,18,flap);
  for(const t of [.934,.989]){
    const path=Array.from({length:24},(_,j)=>flap(.018+.964*j/23,t).add(new Vector3(0,0,-.00094)).toArray());
    bend(pouch,path,t>.96?.0018:.00073,t>.96?binding:flax,40);
  }
  // Pierced gauge, chalk, folding rule or medallist's punches. Keep
  // frequently used tools upright rather than tilting with the outer flap.
  if(id===2){
    const x=-.006,y=-.035,z=-depth-.019;
    cylinder(pouch,.03,.004,band,x,y,z,48).rotation.x=PI/2;
    bead(pouch,.028,.0014,brass,x,y,z-.0028);
    for(let n=0;n<12;n++){
      const a=PI*n/6;
      cylinder(pouch,.0015+.00024*n,.0011,dark,x+.021*sin(a),y+.021*cos(a),z-.0021,12).rotation.x=PI/2;
    }
  }else if(open){
    for(let i=0;i<3;i++){
      const x=.025*(i-1),h=(id===1?.044:.059)+.013*sin(i*3.1+id);
      const tilt=(1-i)*.163;
      if(id===1){
        const punch=turned(pouch,[[.006,-.043],[.005,-.025],[.006,.012],[.009,.019],[.009,.027],
          [.007,.028],[.007,.032],[.009,.033],[.009,.038],[.003,.039]],steel,x,h-.039,centre,10);
        punch.rotation.z=tilt;
        cylinder(pouch,.0095,.0039,band,x-.022*tilt,h-.017,centre,12).rotation.z=tilt;
      }else{
        const rule=casting(pouch,.017,h+.015,.012,.0024,i===1?flax:band,x,h*.5-.007,centre);
        rule.rotation.z=tilt;
        for(let n=0;n<6;n++){
          const y=h-.005-.0045*n;
          box(pouch,n%3?.004:.009,.001,.0012,binding,x-tilt*(y-rule.position.y)+.004,y,centre-.006).rotation.z=tilt;
        }
      }
    }
  }
  const at=id===2?[-.006,-.035,-depth-.022]:flap(.5,.71).toArray();
  const button=turned(pouch,[[0,0],[.0093,.0005],[.0103,.0021],[.0096,.0039],[.008,.0042],[.007,.0036],
    [.005,.0046],[.002,.0056],[0,.0056]],brass,at[0],at[1],at[2]);
  button.rotation.x=-PI/2;
  for(const sign of [-1,1]){
    const mount=flap(.5+sign*.397,.28);
    cylinder(pouch,.0036,.0036,brass,mount.x,mount.y,mount.z,12).rotation.x=PI/2;
  }
  if(id===4||id===9){
    // Individual oval links of the safety chain are alternately turned.
    for(let i=0;i<=24;i++){
      const u=i/24,x=radius*.81*(2*u-1),y=.006-.064*4*u*(1-u),z=-depth-.021-.004*sin(u*PI);
      const link=bead(pouch,.0043,.00098,band,x,y,z);
      link.rotation.set(i%2?.41:1.04,0,Math.atan2(.256*(2*u-1),1.62*radius),'ZXY');
      link.scale.set(1.43,.79,1);
      if(!i||i===24)cylinder(pouch,.0054,.014,band,x,y,z+.006).rotation.x=PI/2;
    }
  }
  batchDetails(pouch,0);
  // Loop tops are fitted to the actual belt after the case is seated.
  // Keep the two loops as one mesh distinct from the rigid bellows.
  const first=pouch.children.length;
  for(const sign of [-1,1]){
    const profile=[[6,1],[10,1],[15,.96],[19,.84],[21,.64],[20,.24],[17,0],[-26,0],
      [-30,.16],[-26,.48],[-16,.84],[-10,1],[6,1]];
    cut(8,profile.length-1,(u,t)=>{
      const [y,across]=profile[Math.round((profile.length-1)*t)];
      return new Vector3(sign*radius*.55+.025*(u-.5),y*.001,across);
    },binding);
  }
  batchDetails(pouch,first);
  pouch.children[first].name='Belt loops';
}
