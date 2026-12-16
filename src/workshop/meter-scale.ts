import type { Object3D } from 'three';

// Identical 0…10 L/min instruments on three parallel branches. The red
// stripe is 4 mm above the bobbin origin. It is the datum, not the cap.
export const meterScale={
  shares:[.47,.32,.21], capacity:10, zero:.172, span:.308, stripe:.004, divisions:20,
  sweep:Math.PI*1.46,
} as const;
export function flowReading(total:number,channel:number){
  return Math.min(meterScale.capacity,Math.max(0,total*meterScale.shares[channel]));
}
export function floatHeight(litres:number){
  return meterScale.zero+meterScale.span*litres/meterScale.capacity-meterScale.stripe;
}

const banks=new WeakMap<Object3D,Float64Array>();
export function readings(station:Object3D){
  let bank=banks.get(station);
  if(!bank)banks.set(station,bank=new Float64Array(3));
  return bank;
}

// The pressure bench splits the pump discharge at its spring-loaded bypass.
// Inlet and delivery are in L/min. A fully open valve retains a small seat
// loss. The differential is a fraction of the local head, measured in Pa.
export function pressureReading(channel:number,inlet:number,head:number,opening:number){
  const a=Math.max(0,Math.min(1,opening));
  return channel===0?inlet:channel===1?head*(1-.91*a*a):inlet*a;
}
