import { Matrix4, Ray, Sphere, type Intersection, type Mesh, type Raycaster } from 'three';
import { batchPieces, pieceBounds } from './parts-index';

const sphere=new Sphere(),local=new Ray(),inverse=new Matrix4();
type Candidate={mesh:Mesh;near:number;order:number};

// A worktop or a housing often hides dozens of gears behind it. A sphere
// gives a lower bound on hit distance. Stop as soon as no remaining
// object can beat the nearest actual triangle, keeping traversal ties.
export function pickSurface(ray:Raycaster,objects:Mesh[]){
  const candidates:Candidate[]=[];
  for(let i=0;i<objects.length;i++){
    const mesh=objects[i];
    if(!ray.layers.test(mesh.layers))continue;
    const g=mesh.geometry;
    if(!g.boundingSphere)g.computeBoundingSphere();
    sphere.copy(g.boundingSphere!).applyMatrix4(mesh.matrixWorld);
    if(!ray.ray.intersectsSphere(sphere))continue;
    const near=sphere.distanceToPoint(ray.ray.origin);
    candidates.push({mesh,near,order:i});
  }
  candidates.sort((a,b)=>a.near-b.near);
  let best:Intersection|undefined,order=Infinity;
  const hits:Intersection[]=[];
  for(const candidate of candidates){
    if(best&&candidate.near>best.distance+1e-7)break;
    const {mesh}=candidate,g=mesh.geometry;
    const parts=batchPieces(g);
    hits.length=0;
    if(parts&&g.drawRange.count===Infinity&&g.drawRange.start===0){
      // A batch can span the entire bench. Raycast only the intersected
      // pieces, preserving the original triangle numbers and pick order.
      local.copy(ray.ray).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
      try{
        for(const part of parts){
          if(!local.intersectsBox(pieceBounds(g,part)))continue;
          g.setDrawRange(part.start,part.count);
          mesh.raycast(ray,hits);
        }
      }finally{g.setDrawRange(0,Infinity);}
    }else mesh.raycast(ray,hits);
    for(const hit of hits){
      if(!best||hit.distance<best.distance||hit.distance===best.distance&&candidate.order<order){
        best=hit;order=candidate.order;
      }
    }
  }
  return best;
}
