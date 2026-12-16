import {
  DataTexture, FloatType, LinearFilter, MathUtils, Quaternion, Ray, RedFormat, RepeatWrapping, RGBAFormat,
  Vector3, type BufferGeometry, type Object3D,
} from 'three';

export type HairLock = {root:Vector3; middle:Vector3; tip:Vector3; hold:number};
type Particle = {arm:Vector3; axis:Vector3; offset:Vector3; velocity:Vector3; stiffness:number; damping:number; travel:number; hold:number};

export function lockMotion(head:Object3D,locks:HairLock[]){
  const particles:Particle[]=locks.flatMap(({root,middle,tip,hold},index)=>
    [middle,tip].map((point,i)=>{
      const arm=point.clone().sub(root), length=arm.length();
      const frequency=MathUtils.lerp(18,9,MathUtils.clamp(length/.1,0,1))
        *(1+.14*Math.sin(index*2.399));
      return {arm,hold,axis:arm.clone().normalize(),offset:new Vector3(),velocity:new Vector3(),
        stiffness:frequency**2,damping:frequency*(i===0?1.12:.87),
        travel:Math.min(length*.24,i===0?.009:.016)};
    }));
  const data=new Float32Array(particles.length*4);
  const texture=new DataTexture(data,particles.length,1,RGBAFormat,FloatType);
  texture.needsUpdate=true;
  const previousRotation=new Quaternion(), rotation=new Quaternion(), inverse=new Quaternion(), delta=new Quaternion();
  const previousPosition=new Vector3(), position=new Vector3();
  const oldAngular=new Vector3(), oldLinear=new Vector3(), angularChange=new Vector3(), linearChange=new Vector3();
  const impulse=new Vector3(),gravity=new Vector3();
  let time=-Infinity;
  return {texture,update(now:number){
    const elapsed=now-time;
    if(!elapsed)return;
    head.getWorldPosition(position);
    head.getWorldQuaternion(rotation).normalize();
    if(elapsed<0||elapsed>.18){
      for(const p of particles){p.offset.setScalar(0);p.velocity.setScalar(0);}
      data.fill(0);oldAngular.setScalar(0);oldLinear.setScalar(0);
    }else{
      // Changes in head velocity drive the springs. A turn accelerates
      // the roots first, then the tips catch up when the head stops.
      inverse.copy(rotation).invert();
      delta.copy(inverse).multiply(previousRotation);
      // Both impulses are relative to the moving root. A lock must trail
      // a new turn and overshoot only when the root slows down.
      const sign=delta.w<0?-1:1;
      const angular=angularChange.set(delta.x,delta.y,delta.z).multiplyScalar(2*sign/elapsed).clampLength(0,4);
      const linear=linearChange.subVectors(previousPosition,position)
        .applyQuaternion(inverse).multiplyScalar(1/elapsed).clampLength(0,.95);
      oldAngular.applyQuaternion(delta);
      oldLinear.applyQuaternion(delta);
      angular.sub(oldAngular);
      linear.sub(oldLinear);
      oldAngular.add(angular);
      oldLinear.add(linear);
      gravity.set(0,-1,0).applyQuaternion(inverse);
      gravity.y+=1; // The neutral groom already hangs under its own weight.
      const steps=Math.ceil(elapsed*144), dt=elapsed/steps;
      for(const [i,p] of particles.entries()){
        p.offset.applyQuaternion(delta);
        p.velocity.applyQuaternion(delta);
        impulse.crossVectors(angular,p.arm).addScaledVector(linear,.23).multiplyScalar(.86*p.hold);
        impulse.addScaledVector(gravity,elapsed*p.hold*.76);
        // A fibre bends across its length much more easily than it stretches.
        impulse.addScaledVector(p.axis,-.84*impulse.dot(p.axis));
        p.velocity.add(impulse).clampLength(0,.27);
        const drag=Math.exp(-p.damping*dt);
        for(let step=0;step<steps;step++){
          p.velocity.addScaledVector(p.offset,-p.stiffness*dt).multiplyScalar(drag);
          p.offset.addScaledVector(p.velocity,dt).clampLength(0,p.travel);
        }
        p.offset.addScaledVector(p.axis,-.34*p.offset.dot(p.axis));
        data[i*4]=p.offset.x; data[i*4+1]=p.offset.y; data[i*4+2]=p.offset.z;
      }
    }
    previousPosition.copy(position);
    previousRotation.copy(rotation);
    time=now;
    texture.needsUpdate=true;
  }};
}

export const scalpMinY=-.014;
export const scalpMaxY=.155;
export const scalpCentreZ=.027;
export const scalpRange=.185;
const angles=128, levels=64;

// Sample the actual shaped skin, including the ears, in head space. A
// radial map lets both edges of every moving ribbon follow the same surface.
export function scalpProfile(face?:BufferGeometry){
  const samples=new Uint8Array(angles*levels);
  const index=face?.index, position=face?.attributes.position;
  if(index&&position){
    const origin=new Vector3(0,1.591,.017);
    const points=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i).sub(origin));
    const heightToRow=(y:number)=>(y-scalpMinY)/(scalpMaxY-scalpMinY)*(levels-1);
    const columns=points.map(v=>(Math.atan2(v.z-scalpCentreZ,v.x)/Math.PI+1)*angles*.5-.5);
    const directions=Array.from({length:angles},(_,i)=>{
      const theta=(i+.5)*Math.PI*2/angles-Math.PI;
      return new Vector3(Math.cos(theta),0,Math.sin(theta));
    });
    const ray=new Ray(),point=new Vector3();
    // Scan the small angular interval occupied by the triangle instead
    // of retesting every face on the far side of the head for every ray.
    for(let i=0;i<index.count;i+=3){
      const ia=index.getX(i),ib=index.getX(i+1),ic=index.getX(i+2);
      const a=points[ia],b=points[ib],c=points[ic];
      const first=Math.max(0,Math.ceil(heightToRow(Math.min(a.y,b.y,c.y))));
      const last=Math.min(levels-1,Math.floor(heightToRow(Math.max(a.y,b.y,c.y))));
      if(first>last)continue;
      const t=columns[ia];
      const u=columns[ib]+angles*Math.round((t-columns[ib])/angles);
      const v=columns[ic]+angles*Math.round((t-columns[ic])/angles);
      let left=Math.ceil(Math.min(t,u,v)),right=Math.floor(Math.max(t,u,v));
      if(Math.abs(u-v)>=angles/2){left=0;right=angles-1}
      for(let y=first;y<=last;y++){
        ray.origin.set(0,MathUtils.lerp(scalpMinY,scalpMaxY,y/(levels-1)),scalpCentreZ);
        for(let x=left;x<=right;x++){
          const col=(x+angles)%angles,k=y*angles+col;
          ray.direction.copy(directions[col]);
          if(ray.intersectTriangle(a,b,c,false,point)){
            const depth=Math.round(255*Math.min(1,point.distanceTo(ray.origin)/scalpRange));
            samples[k]=Math.max(samples[k],depth);
          }
        }
      }
    }
  }
  const texture=new DataTexture(samples,angles,levels,RedFormat);
  texture.wrapS=RepeatWrapping; // Repeat across the nape seam.
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  return {texture,radiusAt(angle:number,y:number){
    // Sample at texel centres, with the same bilinear filter and seam
    // as the vertex shader. Nearest-neighbour gives a jagged hairline.
    const row=MathUtils.clamp((y-scalpMinY)/(scalpMaxY-scalpMinY),0,1)*(levels-1);
    const col=MathUtils.euclideanModulo(angle+Math.PI,Math.PI*2)/(Math.PI*2)*angles-.5;
    const x=Math.floor(col),a=(x+angles)%angles,b=(a+1)%angles;
    const at=(k:number)=>MathUtils.lerp(samples[k*angles+a],samples[k*angles+b],col-x);
    return MathUtils.lerp(at(Math.floor(row)),at(Math.ceil(row)),row-Math.floor(row))*scalpRange/255;
  }};
}
