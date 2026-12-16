import { combineCastings, indexBlank, stockStreams } from './rigid-batch';
import { rememberPieces } from './parts-index';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry,
  type BufferGeometry, type Material, type Object3D,
} from 'three';

export const finish = (color: number, metalness = 0.12, roughness = 0.68) =>
  new MeshStandardMaterial({ color, metalness, roughness });

export const steel = finish(0x485247, .65, .34);
export const edge = finish(0x818b74, .55, .4);
export const dark = finish(0x252e29, .45, .55);
export const brass = finish(0xaf8350, .48, .43);
export const wood = finish(0x7d5535, .04, .83);
export const darkWood = finish(0x543522, .03, .86);
export const green = finish(0x677a52, .26, .58);

brass.userData.alloy='brass';
steel.userData.alloy=edge.userData.alloy='steel';
dark.userData.alloy='iron';
green.userData.alloy='enamel';

export function place<T extends Object3D>(parent: Object3D, item: T, x = 0, y = 0, z = 0): T {
  item.position.set(x, y, z);
  parent.add(item);
  return item;
}

export function group(parent: Object3D, x = 0, y = 0, z = 0) {
  return place(parent, new Group(), x, y, z);
}

export function box(parent: Object3D, width: number, height: number, depth: number, material: Material, x = 0, y = 0, z = 0) {
  return place(parent, new Mesh(stockGeometry(`box:${width}:${height}:${depth}`,()=>new BoxGeometry(width,height,depth)),material), x, y, z);
}

// A synchronous construction scope keeps the compact room, archive and
// independent model studies at their own tessellation. Flats on nuts and
// square/hexagonal stock are intentional and should not be rounded away.
// Only immutable blanks are shared. A session owns its geometry and
// masking a picked part always creates a private index for that mesh.
let stock:Map<string,BufferGeometry>|undefined;
export function stockGeometry<T extends BufferGeometry>(key:string,make:()=>T):T{
  if(!stock)return make();
  const known=stock.get(key);
  if(known)return known as T;
  const shape=make();
  stock.set(key,shape);
  return shape;
}
let streams:ReturnType<typeof stockStreams>|undefined;
let detailed=false;
export function buildCastings<T>(full:boolean,build:()=>T) {
  const prior=detailed,previousStock=stock,previousStreams=streams;
  streams=stockStreams();
  stock=new Map();
  detailed=full;
  try {return build();} finally {detailed=prior;stock=previousStock;streams=previousStreams;}
}
export function highDetail(){return detailed;}
export function roundSegments(radius:number,requested:number){
  if(!detailed||requested<=8)return requested;
  return Math.max(requested,radius>=1?160:radius>=.35?120:radius>=.124?88:
    radius>=.06?56:radius>=.029?36:radius>.011?24:16);
}

export function cylinder(parent: Object3D, radius: number, length: number, material: Material, x = 0, y = 0, z = 0, sides = 26) {
  const segments=roundSegments(radius,sides);
  const shape=stockGeometry(`cylinder:${radius}:${length}:${segments}`,()=>indexBlank(new CylinderGeometry(radius,radius,length,segments)));
  return place(parent,new Mesh(shape,material),x,y,z);
}

export function ring(parent: Object3D, radius: number, thickness: number, material: Material, x = 0, y = 0, z = 0, segments = 64) {
  const n=roundSegments(radius,detailed?segments:64);
  const shape=stockGeometry(`ring:${radius}:${thickness}:${n}`,()=>new TorusGeometry(radius,thickness,
    detailed?(thickness>.016?28:thickness>.004?18:12):9,n));
  return place(parent,new Mesh(shape,material),x,y,z);
}

// Flatten a rigid assembly in its own frame, never across an animated joint.
export function batchRigid(parent: Object3D) {
  parent.updateWorldMatrix(true,true);
  const meshes: Mesh[] = [];
  parent.traverse(node => { if (node instanceof Mesh) meshes.push(node); });
  for (const mesh of meshes) if (mesh.parent !== parent) parent.attach(mesh);
  for (const node of [...parent.children]) {
    if (node instanceof Group && !node.children.length) node.removeFromParent();
  }
  batchDetails(parent,0);
}

// Batch only rigid details sharing a parent. Leave joints and moving assemblies separate.
export function batchDetails(parent: Object3D, firstChild: number) {
  const batches = new Map<Material, Mesh[]>();
  for (const child of parent.children.slice(firstChild)) {
    if (!(child instanceof Mesh) || child.children.length || Array.isArray(child.material)) continue;
    const list = batches.get(child.material) ?? [];
    list.push(child);
    batches.set(child.material,list);
  }
  for (const [material, meshes] of batches) {
    if (meshes.length < 2) continue;
    const merged=(streams&&combineCastings(meshes,streams))??combineOther(meshes);
    if (!merged) continue;
    rememberPieces(merged,meshes);
    for (const mesh of meshes) mesh.removeFromParent();
    place(parent,new Mesh(merged,material));
  }
}

function combineOther(meshes:Mesh[]){
  const shapes = meshes.map(mesh => {
    mesh.updateMatrix();
    return mesh.geometry.clone().applyMatrix4(mesh.matrix);
  });
  // Extrusions are triangle soups. Preserve their split hard normals
  // when the same casting also contains indexed turned surfaces.
  if(shapes.some(g=>g.index))for(const g of shapes){
    if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
  }
  const merged = mergeGeometries(shapes);
  for (const shape of shapes) shape.dispose();
  return merged;
}
