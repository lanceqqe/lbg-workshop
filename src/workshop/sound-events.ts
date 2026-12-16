import type { Box3, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { PickedPart } from './picked-part';
import type { Grip } from './manual-drive';
import type { AcousticRole, Mount } from './parts-index';

export type Surface = 'wood' | 'stone' | 'metal';
export type Collision = {
  mass:number; height:number; impulse?:number; edge:number; slip:number;
};
export type ContactSound = (part:PickedPart,surface:Surface,speed:number,point:Vector3,hit?:Collision)=>void;

// Mass in kg, speed in m/s, normal impulse in N·s. Impulse qualifies how
// much of the incoming motion was arrested (a glancing tip can spin away).
export function impactStrength(speed:number,hit:Collision){
  const v=Number.isFinite(speed)?Math.max(0,speed):Math.sqrt(19.62*hit.height);
  const transfer=hit.impulse===undefined?1:Math.min(1,hit.impulse/Math.max(.001,hit.mass*v));
  const load=v*Math.pow(hit.mass/.3,.19)*(.83+.17*Math.sqrt(transfer));
  return load/Math.hypot(5.8,load);
}

export type PipeSource = {
  path: Vector3[];
  supply: boolean;
  bore: number;
  owner?: string;
  flow: {velocity:number;supply:number;distance:number;nominal:number};
};
const circuits=new WeakMap<Object3D,PipeSource[]>();
// Instantaneous pressure at the mouth, independent of older visible
// parcels still drifting above a closed valve.
export const steamPorts=new WeakMap<Object3D,{opening:number}>();
export function pipeSources(room:Object3D){
  let sources=circuits.get(room);
  if(!sources)circuits.set(room,sources=[]);
  return sources;
}

// The slab and instrument case are solid even after their draw calls
// have been merged. Keep simple acoustic bounds in the bench's frame.
type BenchSound = {
  screens:Box3[];
  meters:{node:Object3D;mount?:Mount}[];
  mint?:{ram:Object3D;blank:Object3D};
  winding?:{mandrel:Object3D;guide:Object3D;turret:Object3D;engaged:number;indexing:number};
  mill?:{roll:Object3D;pressure:number};
  print?:{roller:Object3D;carriage:Object3D;web:Object3D;spans:Mount[];shaft:Mount};
  recorder?:{drum:Object3D;pen:Object3D;paper:Mount;nib:Mount;stand:Mount;radius:number;height:number};
  lathe?:{rig:Object3D;chuck:Object3D;edge:Object3D;stock:Object3D[];clearance:number};
};
const benches=new WeakMap<Object3D,BenchSound>();
export function benchSound(root:Object3D){
  let state=benches.get(root);
  if(!state)benches.set(root,state={screens:[],meters:[]});
  return state;
}

// The scene reports actual changes of motion. A render without audio needs no player.
export interface WorkshopSound {
  frame(scene: Scene, camera: PerspectiveCamera, position: number, dt: number): void;
  impact(kind: 'jam' | 'rupture' | 'strain', point?: Vector3, root?: Object3D): void;
  debris(point:Vector3,size:number,speed:number,surface:Surface,hit:Collision):void;
  contact: ContactSound;
  grab(root: Object3D, point: Vector3, item: {part?: PickedPart; drive?: Grip; web?: boolean; surface?: Surface; acoustic?: AcousticRole}): void;
  move(kind: 'paper' | 'turn' | 'blocked' | 'slide' | 'remove' | 'guard' | 'button' | 'lock' | 'lift', amount: number, point: Vector3): void;
  step(foot: Vector3, left: boolean, speed: number): void;
  release(): void;
  repair?(): void;
  reset(): void;
}
