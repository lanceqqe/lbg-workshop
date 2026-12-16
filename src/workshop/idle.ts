import { MathUtils } from 'three';
import type { Trade } from './bench-mechanism';

type Role=Trade|5;
// Stable variation keyed by the event number, independent of render order.
export function variation(event:number,id:number){
  const n=Math.imul(event+173,1597334677)^Math.imul(id+17,3812015801);
  return ((n^(n>>>16))>>>0)/4294967296;
}

// The phase drifts continuously. Depth and the pause before exhaling
// vary at the quiet end of each breath, so seeking never causes a pop.
export function breathing(id:Role,time:number){
  const period=({1:4.53,2:3.74,4:3.42,5:4.11,7:4.78,9:3.93})[id];
  const cycle=time/period+id*.31+.071*Math.sin(time*.79+id)+.063*Math.sin(time*.35);
  const n=Math.floor(cycle),u=cycle-n;
  const peak=.31+.123*variation(n+71,id);
  const depth=.62+.38*variation(n+11,id);
  const exhale=peak+.027+.09*variation(n+27,id);
  const rib=depth*(MathUtils.smoothstep(u,0,peak)-MathUtils.smoothstep(u,exhale,.966));
  const sigh=variation(n+123,id);
  const lips=(.024+.78*MathUtils.smoothstep(sigh,.57,.97))*
    (MathUtils.smoothstep(u,peak-.047,exhale+.08)-MathUtils.smoothstep(u,exhale+.138,.915));
  return {rib:rib-.39,lips};
}
