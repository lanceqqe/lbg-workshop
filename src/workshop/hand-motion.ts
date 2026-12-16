import { MathUtils, Vector2, Vector3, type PerspectiveCamera, type Object3D } from 'three';
import type { Grip } from './manual-drive';

export const stallTime=2.6;
const arrows=['→','↘','↓','↙','←','↖','↑','↗'];
const radius=new Vector3(),axis=new Vector3(),centre=new Vector3();
const from=new Vector3(),to=new Vector3(),tangent=new Vector2();

// Express forward movement in the current camera, including a view from
// the rear of the press. The tangent to the paper changes around the reel.
export function projectDrive(g:Grip,hit:Vector3,root:Object3D,feed:Vector3|undefined,web:boolean,
  camera:PerspectiveCamera,rect:DOMRect,x:number,y:number){
  const {width,height}=rect;
  const pivot=new Vector2();
  g.node.getWorldPosition(centre);
  axis.set(0,0,0);axis[g.axis]=1;
  axis.transformDirection(g.node.matrixWorld);
  const facing=axis.dot(radius.subVectors(camera.position,centre).normalize());
  from.copy(centre).project(camera);
  pivot.set(rect.left+(1+from.x)*width*.5,rect.top+(1-from.y)*height*.5);
  const radial=!feed&&Math.abs(facing)>(g.radius?.44:.88)&&Math.hypot(x-pivot.x,y-pivot.y)>11;
  const direction=g.hub.direction*(feed?1:Math.sign(g.ratio))||1;
  const sign=Math.sign(facing)||1;
  const linear=new Vector2(.016,-.016);
  if(!radial&&(feed||g.hub.direction)){
    if(feed){
      // The press sheet already carries a world-space surface tangent.
      radius.copy(feed);
      if(!web)radius.transformDirection(root.matrixWorld);
    }else radius.subVectors(hit,centre).crossVectors(axis,radius);
    const r=radius.length();
    if(r>.0001){
      from.copy(hit).project(camera);
      to.copy(hit).addScaledVector(radius,.04/r).project(camera);
      tangent.set((to.x-from.x)*width*.5,(from.y-to.y)*height*.5);
      const pixels=tangent.length();
      if(pixels>.25){
        const rate=feed&&!web?.019:MathUtils.clamp(.04/(pixels*(web?.134:Math.max(.04,r))),.001,.042);
        linear.copy(tangent).multiplyScalar(rate/pixels);
      }
    }
  }
  const arrow=radial?(sign*direction>0?'↺':'↻')
    :arrows[Math.round(Math.atan2(linear.y*direction,linear.x*direction)*4/Math.PI+8)%8];
  return {arrow,delta(a:Vector2,bx:number,by:number){
    if(!radial)return (bx-a.x)*linear.x+(by-a.y)*linear.y;
    const dx=a.x-pivot.x,dy=a.y-pivot.y;
    bx-=pivot.x;by-=pivot.y;
    // Crossing the hub has no well-defined turn. Never count a half turn
    // in reverse when the pointer passes straight through the centre.
    const dot=dx*bx+dy*by;
    if(dot<0||dx*dx+dy*dy<64||bx*bx+by*by<64)return 0;
    return -sign*Math.atan2(dx*by-dy*bx,dot);
  }};
}

// Count a sustained opposing stroke independently of event frequency.
// A few pixels of trackpad jitter or a brief change of grip cost no load.
export class HandMotion {
  private anchor=new Vector2();
  private reverse=0;
  held=0;
  grab(x:number,y:number){
    this.anchor.set(x,y);
    this.held=this.reverse=0;
  }
  travel(x:number,y:number){
    if(Math.hypot(x-this.anchor.x,y-this.anchor.y)>1.6){
      this.held=0;
      this.anchor.set(x,y);
    }
  }
  oppose(angle:number){
    const slack=.12;
    const previous=this.reverse;
    this.reverse+=Math.abs(angle);
    return Math.max(0,this.reverse-slack)-Math.max(0,previous-slack);
  }
  advance(angle:number){this.reverse=Math.max(0,this.reverse-2*Math.abs(angle));}
}
