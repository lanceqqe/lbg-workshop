import { LinearInterpolant, QuaternionKeyframeTrack, VectorKeyframeTrack, type TypedArray } from 'three';

// Uniform cubic B-spline. Match velocity and acceleration at every knot,
// whether the source is a physics tick, a 60 Hz bake or an ankle sample.
export function cubicSample(a:number,b:number,c:number,d:number,t:number){
  return (a+4*b+c+t*(3*(c-a)+t*(3*(a-2*b+c)+t*(3*(b-c)+d-a))))/6;
}

class CaptureSpline extends LinearInterpolant {
  constructor(times:TypedArray,values:TypedArray,size:number,out:TypedArray|undefined,private loop:boolean){
    super(times,values,size,out);
  }
  override interpolate_(i:number,t0:number,t:number,t1:number){
    const n=this.valueSize,last=this.parameterPositions.length-1;
    const q=this.sampleValues,dst=this.resultBuffer,u=(t-t0)/(t1-t0);
    // Both periodic clips include their first pose again at the end.
    // Extrapolate at the end of one-shot reaches to hit the exact target.
    for(let j=0;j<n;j++){
      const b=q[(i-1)*n+j],c=q[i*n+j];
      const a=i>1?q[(i-2)*n+j]:this.loop?q[(last-1)*n+j]:2*b-c;
      const d=i<last?q[(i+1)*n+j]:this.loop?q[n+j]:2*c-b;
      dst[j]=cubicSample(a,b,c,d,u);
    }
    if(n===4){
      const inv=1/Math.hypot(dst[0],dst[1],dst[2],dst[3]);
      for(let j=0;j<4;j++)dst[j]*=inv;
    }
    return dst;
  }
}

export class CaptureRotation extends QuaternionKeyframeTrack {
  loop=false;
  override InterpolantFactoryMethodLinear(out?:TypedArray){
    return new CaptureSpline(this.times,this.values,4,out,this.loop);
  }
}
export class CaptureOffset extends VectorKeyframeTrack {
  loop=false;
  override InterpolantFactoryMethodLinear(out?:TypedArray){
    return new CaptureSpline(this.times,this.values,3,out,this.loop);
  }
}
