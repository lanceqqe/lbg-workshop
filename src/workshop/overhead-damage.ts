import { MathUtils, Mesh, Quaternion, SpotLight, Vector3, type Scene } from 'three';
import { towerCenter } from './views';

const tau=2*Math.PI;

// When one stay lets go, the remaining two form a hinge along a chord.
export function overheadDamage(room:Scene,jet:Vector3){
  const crown=room.getObjectByName('Hall · crown')!;
  const centre=crown.position.clone(),rotation=new Quaternion();
  const stays=Array.from({length:3},(_,i)=>{
    const a=i*tau/3;
    return {rod:room.getObjectByName('Crown · stay '+i)!,out:new Vector3(Math.sin(a),0,Math.cos(a))};
  });
  const {rod,out}=stays.reduce((a,b)=>a.out.dot(jet)>b.out.dot(jet)?a:b);
  const hinge=centre.clone().addScaledVector(out,-1.31),axis=new Vector3(out.z,0,-out.x);
  const angle=.21+Math.random()*.23;
  const lamps=room.children.filter((n):n is SpotLight=>n instanceof SpotLight&&n.name.startsWith('Crown lantern ')).map(light=>({
    light,eye:light.position.clone(),aim:light.target.position.clone(),
  }));
  const pendants=room.children.filter(n=>n.name.startsWith('Hall · gas pendant')).map(arm=>{
    const origin=arm.rotation.clone();
    const distance=arm.position.distanceTo(towerCenter);
    const wait=.051*distance+.024*Math.random(),phase=Math.random()*tau;
    const span=Math.abs(arm.children[0]?.position.y??3);
    const frequency=Math.sqrt(9.81/Math.max(1,span));
    const amount=.124+.146*Math.random();
    const broken=Math.random()<.39;
    return {arm,origin,wait,phase,frequency,amount,broken};
  });
  const roll=(p:Vector3,initial:Vector3)=>p.copy(initial).sub(hinge).applyQuaternion(rotation).add(hinge);
  let final=false;
  return {
    rod,
    tick(t:number){
      if(final)return;
      const time=Math.max(0,t-.13),stop=1-MathUtils.smoothstep(t,6.7,9.95);
      const swing=angle*(1-Math.exp(-1.5*time)*Math.cos(4.15*time)*stop);
      rotation.setFromAxisAngle(axis,swing);
      roll(crown.position,centre);
      crown.quaternion.copy(rotation);
      for(const {light,eye,aim} of lamps){
        roll(light.position,eye);roll(light.target.position,aim);
      }
      for(const item of pendants){
        const {arm,origin,wait,phase,frequency,amount}=item;
        const age=t-wait;
        if(age<=0)continue;
        const decay=Math.exp(-.42*age)*amount*stop;
        arm.rotation.x=origin.x-decay*Math.sin(frequency*age);
        arm.rotation.z=origin.z+decay*.53*Math.sin(frequency*age*1.08)*Math.cos(phase);
        if(item.broken&&age>.16){
          arm.traverse(n=>{
            if('isSprite' in n||n instanceof Mesh&&n.material.name==='Opaline mantle')n.visible=false;
          });
          item.broken=false;
        }
      }
      if(t>=9.95){final=true;room.userData.shadowChange=true;}
    },
  };
}
