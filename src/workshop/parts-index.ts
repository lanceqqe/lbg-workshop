import { Box3, Vector3, type BufferGeometry, type Mesh, type Object3D } from 'three';

export type Fitting = 'tool' | 'screw' | 'drawer' | 'knob' | 'slide' | 'fixed' | 'support';
export type ToolKind = 'wrench' | 'driver' | 'dividers' | 'compass' | 'caliper' | 'book';
// The acoustic body can span several finishes. Keep its identity on the
// joint and every triangle interval, including masked and rebatched ones.
export type AcousticRole = ToolKind | 'screw' | 'silent' | 'case' | 'paper' | 'paperRoll'
  | 'roller' | 'bearing' | 'collar' | 'float' | 'glass' | 'optics' | 'nib';
// A mounting is unique to the fitted part, even for identical blanks in
// adjacent cabinets. A shelf may carry several independent objects, and
// a crossbar can still be carried by its second bracket.
export type Mount = {
  name:string; unit:symbol; parents:Mount[]; children:Mount[];
  detached:boolean; shelf?:boolean; requiresAll?:boolean;
  handling?:'fixed'|'carry'; acoustic?:AcousticRole;
};
type Joint={unit?:symbol;kind:Fitting;mount?:Mount;tool?:ToolKind;contactFor?:symbol;acoustic?:AcousticRole};
export type Piece = Joint & {start:number;count:number;axis:Vector3};
const bounds=new WeakMap<Piece,Box3>();
const point=new Vector3();
const spans=new WeakMap<BufferGeometry,Piece[]>();
const fittings=new WeakMap<Mesh,Joint>();

// Register before material batching. Pieces from one dial (glass, face,
// needle, housing) then stay together across different draw calls.
export function mount(body:string|{name:string;acoustic:AcousticRole},parent:Mount|Mount[]|null,...parts:Object3D[]){
  const {name,acoustic}=typeof body==='string'?{name:body,acoustic:undefined}:body;
  const parents=parent===null?[]:Array.isArray(parent)?parent:[parent];
  const link:Mount={name,acoustic,unit:Symbol(name),parents,children:[],detached:false};
  for(const p of parents)p.children.push(link);
  const joint:Joint={unit:link.unit,kind:'fixed',mount:link,acoustic};
  for(const part of parts)part.traverse(n=>{if('isMesh' in n)fittings.set(n as Mesh,joint)});
  return link;
}

// The key survives parent transforms and material batching. A tool can
// include disjoint bits of several draw calls, each with a separate finish.
export function fitting<T extends Object3D>(kind:Fitting,group:T,...other:Object3D[]){
  const joint:Joint={unit:Symbol(),kind,acoustic:kind==='screw'?'screw':undefined};
  for(const item of [group,...other])
    item.traverse(o=>{if('isMesh' in o)fittings.set(o as Mesh,joint)});
  return group;
}
export function wholeTool<T extends Object3D>(group:T,tool:ToolKind,support?:Mount){
  // A rigid batch may share its nickel and brass with unrelated tools.
  // Keep the identity on the triangle ranges through every subsequent pick.
  const joint:Joint={unit:support?.unit??Symbol(tool),kind:'tool',tool,mount:support,acoustic:tool};
  group.traverse(o=>{if('isMesh' in o)fittings.set(o as Mesh,joint)});
  return group;
}
// A contact patch is a receiver on the fixed board. Preserve its
// relationship to the tool through batching, without adding it to the
// outline, hit area or collision box of the tool.
export function contactPatch(mesh:Mesh,owner:Mount|Object3D){
  let unit:symbol|undefined;
  if('unit' in owner)unit=owner.unit;
  else owner.traverse(node=>{
    if('isMesh' in node)unit??=fittings.get(node as Mesh)?.unit;
  });
  if(!unit)throw Error('Unregistered contact owner');
  fittings.set(mesh,{unit:Symbol(),kind:'fixed',contactFor:unit});
}
export function pieces(mesh:Mesh):Piece[] {
  const shape=mesh.geometry;
  const joint=fittings.get(mesh);
  const known=spans.get(shape);
  if(!joint&&known)return known;
  const count=shape.index?.count??shape.attributes.position.count;
  const turned=shape.type==='CylinderGeometry'||shape.type==='LatheGeometry';
  const axis=turned?new Vector3(0,1,0):new Vector3(0,0,1);
  return [{start:0,count,kind:turned||shape.type==='TorusGeometry'?'knob':'fixed',axis,...joint}];
}

// Both indexed and non-indexed sources retain triangle order. Record
// the shaft in the same frame as the vertices, even through nested merges.
export function rememberPieces(target:BufferGeometry,meshes:Mesh[]){
  const sections:Piece[]=[];
  let offset=0;
  for(const mesh of meshes){
    for(const piece of pieces(mesh)){
      sections.push({...piece,start:offset+piece.start,axis:piece.axis.clone().transformDirection(mesh.matrix)});
    }
    const geometry=mesh.geometry;
    offset+=geometry.index?.count??geometry.attributes.position.count;
  }
  spans.set(target,sections);
}
export function indexMaskedShape(target:BufferGeometry,source:Mesh){
  spans.set(target,pieces(source));
}

// A picked-out screw masks just the private index. Do not reuse the
// immutable bounds when checking that modified batch for debris.
export function batchPieces(geometry:BufferGeometry){
  if(geometry.index?.version)return;
  return spans.get(geometry);
}
export function pieceBounds(geometry:BufferGeometry,part:Piece){
  const cached=bounds.get(part);
  if(cached)return cached;
  const box=new Box3(),attr=geometry.attributes.position,index=geometry.index?.array;
  const end=part.start+part.count;
  for(let i=part.start;i<end;i++)box.expandByPoint(point.fromBufferAttribute(attr,index?index[i]:i));
  bounds.set(part,box);
  return box;
}
