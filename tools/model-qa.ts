// One entry point lets Vite resolve identical module URLs after hot updates.
// This matters for construction scopes, material caches and picking WeakMaps.
export { makeWorkshop } from '../src/workshop/workshop';
export { makeDrive } from '../src/workshop/machines';
export { makeBenchMechanism } from '../src/workshop/bench-mechanism';
export { makeCentralMachine } from '../src/workshop/central-machine';
export { buildCastings } from '../src/workshop/parts';
export { gripOf, onLine } from '../src/workshop/manual-drive';
export { pieces } from '../src/workshop/parts-index';
export { makeRenderer } from '../src/render/three';
export { makeInteraction } from '../src/workshop/interaction';
export { loadTransport } from '../src/render/baked-light';

export { benchSound, pipeSources, steamPorts } from '../src/workshop/sound-events';
export { lineInput, transmits, pressureTime } from '../src/workshop/manual-drive';
export { driveLine, isMachine } from '../src/workshop/line-shaft';
export { pipeSpans, pipeClearance } from '../src/workshop/steam-main';
export { makeDrag } from '../src/workshop/drag';
export { walkingFloor } from '../src/workshop/walk';
export { makeThrowWorld } from '../src/workshop/throw-world';
export { makeMachineSound } from '../src/site/machine-sound';
export { makeSteamSound } from '../src/site/steam-sound';
export { pieceAt, liftPart } from '../src/workshop/picked-part';
export { pickSurface } from '../src/workshop/pick-surface';
export { mountings } from '../src/workshop/mountings';
export { governor, governorMotion, GovernorMotion, InkRoll, chartWidth } from '../src/workshop/governor-motion';
export { makeStations } from '../src/workshop/stations';
export { combustionFor } from '../src/render/combustion';
