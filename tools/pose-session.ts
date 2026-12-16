// Import through Vite's graph just as the browser entry point does.
// Importing shift.ts as a literal Playwright URL after a hot update can
// address an older module instance than the one the skeleton is using.
import { assignment, startShift as reset } from '../src/workshop/shift';
import { serviceWalk } from '../src/workshop/service-walk';
export { assignment,serviceWalk };
export { eyesClosed } from '../src/workshop/shift';
export function startShift(seed:number){
  reset(seed);
  if(assignment(1,0).visit!==serviceWalk(1,0).task.visit)throw Error('Two different shifts loaded');
}
