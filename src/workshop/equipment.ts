import { airVessels, isolator, manifold, recorder } from './bench-instruments';
import type { Group, MeshStandardMaterial } from 'three';
import type { Finishes } from './bench-tools';
import { calibration } from './calibration';
import { dispatch, productionSupplies } from './trade-equipment';

export function equipStation(station:Group,id:number,lite:boolean,paper:MeshStandardMaterial,m:Finishes) {
  if(id===0)return airVessels(station,m,lite);
  if(id===3)return manifold(station,m,lite);
  if(id===6)return isolator(station,m,lite);
  if(id===8)return recorder(station,m,lite);
  if(id===5)return calibration(station,m,lite);
  if(id===9)return dispatch(station,m,lite);
  if([1,2,4,7].includes(id)) productionSupplies(station,id,m,lite,paper);
}
