import { MathUtils } from 'three';
import type { Trade } from './bench-mechanism';
import { variation } from './idle';

export const periods = {1:3.45, 2:7.8, 4:2.8, 5:6.65, 7:4.1, 9:5.6};
const batches = {
  // Cuts between stops, clutch dwell, initial phase in seconds.
  1: [3, 1.65, .83], 2: [2, 1.24, 2.06], 4: [5, 2.18, 1.13],
  7: [2, 1.72, .64], 9: [3, 2.44, 1.82],
};

// Integrate a trapezoidal speed profile. The drive can be sampled at any
// time, including the earlier release times of individual steam parcels.
// Stops always fall on a whole stroke, with no discontinuity at a batch seam.
export function machineClock(seed = 0) {
  return (id: Trade, seconds: number) => {
    const [count, rest, offset] = batches[id];
    const ramp = .46;
    const run = periods[id] * count + ramp;
    const duration = run + rest;
    const time = seconds + offset + (seed ? variation(seed,id) * periods[id] : 0);
    const batch = Math.floor(time/duration);
    const t = Math.min(run, time - batch*duration);
    const distance = t < ramp ? .5*t*t/ramp : t > run-ramp
      ? run-ramp-.5*(run-t)**2/ramp : t-.5*ramp;
    return batch*count + MathUtils.clamp(distance/periods[id], 0, count);
  };
}

// The receiving lamp comes up as the camera decelerates. The enamel
// lettering follows later. There is no timer to cancel on reverse scroll.
export function stationFocus(position:number, id:number) {
  return 1-MathUtils.smootherstep(Math.abs(position-id), .10, .45);
}
