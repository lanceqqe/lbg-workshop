import type { Object3D, PerspectiveCamera, Vector3 } from 'three';

// One coordinate system for the cast frame, its lamps and the live type.
// The projected enamel is 360 units wide between x=-.442 and +.442.
export function lampsFor(index:number){
  const count=index===9?7:index%3+1;
  return Array.from({length:count},(_,i)=>({
    x:.72*((i+.5)/count-.5),y:index===9?.449:.454,
  }));
}
export function ruleFor(index:number,caption:HTMLElement){
  const narrow=index===5;
  return {
    mid:narrow?108:180,span:narrow?75:129,h:index===0?282:222,
    bar:index===0?133:narrow?110:caption.querySelector('.scene-list')?69:91,
  };
}
export type Sight={x:number;y:number};
export function sight(plate:Object3D,camera:PerspectiveCamera,temp:Vector3,centreY=0):Sight {
  plate.worldToLocal(temp.copy(camera.position));
  temp.y-=centreY;
  temp.multiply(plate.scale).normalize();
  return {x:temp.x,y:temp.y};
}
