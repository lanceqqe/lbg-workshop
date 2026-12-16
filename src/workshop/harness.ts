import { patternFor, seatPouch, waistStrap } from './garment-fit';
import { Float32BufferAttribute, MathUtils, Mesh, Ray, SkinnedMesh, Uint16BufferAttribute, Vector3, type Bone, type Object3D } from 'three';

// Fit the back straps to the actual outer surface of the tailored coat.
// Transfer bone weights under the straps so the belt follows the lower
// back when the worker twists their chest, including on the return stroke.
export function fitHarness(worker:Object3D,chest:Bone){
  const harness=chest.getObjectByName('Trade harness')??chest.getObjectByName('Fitter’s apron');
  if(!harness)return;
  const pattern=patternFor(worker,chest);
  if(!pattern)return;
  const {skeleton,bind,coat:jacket,torso}=pattern;
  const pouch=harness.getObjectByName('Belt pouch');
  const hasBib=!!harness.getObjectByName('Suspended apron panel');
  const hide=harness.children.find(n=>n instanceof Mesh&&n.material.name==='Harness hide');
  if(hide instanceof Mesh){
    const belt=waistStrap(pattern,hide.material,pouch?-.196:-.166,!hasBib);
    if(pouch)seatPouch(pouch,pattern,belt);
  }
  const origin=new Vector3().setFromMatrixPosition(bind);
  const {position:p}=jacket.geometry.attributes;
  const index=jacket.geometry.index!.array;
  const shoulderFaces=new Map<number,number[]>();
  const ray=new Ray(),a3=new Vector3(),b3=new Vector3(),c3=new Vector3(),intersection=new Vector3();
  for(let k=0;k<index.length;k+=3){
    const a=index[k],b=index[k+1],c=index[k+2];
    const y0=Math.min(p.getY(a),p.getY(b),p.getY(c)),y1=Math.max(p.getY(a),p.getY(b),p.getY(c));
    if(y1<=origin.y+.05||y0>=1.59)continue;
    const x0=Math.floor(Math.min(p.getX(a),p.getX(b),p.getX(c))*200);
    const x1=Math.floor(Math.max(p.getX(a),p.getX(b),p.getX(c))*200);
    for(let x=x0;x<=x1;x++){
      if(!shoulderFaces.has(x))shoulderFaces.set(x,[]);
      shoulderFaces.get(x)!.push(k);
    }
  }
  for(const item of [...harness.children]){
    if(!(item instanceof Mesh)||item.name==='Suspended apron panel')continue;
    item.updateMatrix();
    const geo=item.geometry.clone().applyMatrix4(item.matrix),points=geo.attributes.position;
    const bones=new Uint16BufferAttribute(new Uint16Array(points.count*4),4);
    const weights=new Float32BufferAttribute(new Float32Array(points.count*4),4);
    const influences=new Map<number,number>();
    for(let i=0;i<points.count;i++){
      const x=points.getX(i),h=points.getY(i),z=points.getZ(i);
      const y=origin.y+h;
      // A cravat is cut against the actual shirt and collar, before
      // batching. Preserve its folds rather than wrapping it as leather.
      if(item.userData.onShirt){
        points.setXYZ(i,x+origin.x,y,z+origin.z);
        bones.setX(i,torso);weights.setX(i,1);
        continue;
      }
      const rear=(1-MathUtils.smoothstep(z,-.063,-.045))*(1-MathUtils.smoothstep(h,.132,.192));
      const front=MathUtils.smoothstep(z,.104,.137)*MathUtils.smoothstep(Math.abs(x),.045,.064)
        *(1-MathUtils.smoothstep(h,.14,.172));
      const fit=Math.max(front,rear);
      const hit=fit>0?pattern.sample(x,h,rear>0?-1:1):undefined;
      let depth=origin.z+z;
      bones.setX(i,torso);weights.setX(i,1);
      const metal=item.material.metalness>.2;
      if(hit){
        influences.clear();
        influences.set(torso,1-fit);
        for(const [key,value] of pattern.weights(hit))
          influences.set(key,(influences.get(key)??0)+value*fit);
        const top=[...influences].sort((a,b)=>b[1]-a[1]).slice(0,4);
        const total=top.reduce((sum,e)=>sum+e[1],0);
        top.forEach(([joint,weight],k)=>{bones.setComponent(i,k,joint);weights.setComponent(i,k,weight/total)});
        const thickness=rear>0?-(.0045+(metal?.008:0)+Math.max(0,-z-.104)*.19)
          :(hasBib?.019:.0083)+(metal?.0056:0)+MathUtils.clamp((z-.192)*.217,-.003,.006);
        depth=MathUtils.lerp(depth,origin.z+hit.depth+thickness,fit);
      }
      // A back-facing projection loses the strap on the top of the
      // shoulder. Trace the upper arc radially around the shoulder instead.
      let height=y;
      if(h>.068&&Math.abs(x)>.05){
        ray.origin.set(x+origin.x,origin.y+.067,origin.z+.034);
        ray.direction.set(0,h-.067,z-.034).normalize();
        let radius=0;
        for(const k of shoulderFaces.get(Math.floor(x*200))??[]){
          a3.fromBufferAttribute(p,index[k]);
          b3.fromBufferAttribute(p,index[k+1]);
          c3.fromBufferAttribute(p,index[k+2]);
          if(x<Math.min(a3.x,b3.x,c3.x)||x>Math.max(a3.x,b3.x,c3.x))continue;
          if(ray.intersectTriangle(a3,b3,c3,false,intersection))
            radius=Math.max(radius,intersection.distanceTo(ray.origin));
        }
        if(radius>0){
          const blend=MathUtils.smoothstep(h,.083,.14);
          const gap=(metal?.014:.008)-.0042*MathUtils.smoothstep(h,.14,.208);
          height=MathUtils.lerp(y,ray.origin.y+(radius+gap)*ray.direction.y,blend);
          depth=MathUtils.lerp(depth,ray.origin.z+(radius+gap)*ray.direction.z,blend);
        }
      }
      // Preserve the pressed channels and the rolled edges in the
      // *fitted* normal direction, including across the shoulder crown.
      if(geo.attributes.welt){
        const lift=geo.attributes.welt.getX(i);
        const angled=MathUtils.smoothstep(h,.083,.14);
        height+=lift*angled*ray.direction.y;
        depth+=lift*MathUtils.lerp(rear>0?-1:1,ray.direction.z,angled);
        // The narrow straps on the fitter's bib terminate behind the
        // corner rivets. Tuck both ends under the folded binding.
        if(harness.name==='Fitter’s apron'&&z>.1)
          depth-=.009*(1-MathUtils.smoothstep(h,.099,.125));
      }
      points.setXYZ(i,x+origin.x,height,depth);
    }
    geo.setAttribute('skinIndex',bones);
    geo.setAttribute('skinWeight',weights);
    geo.computeVertexNormals();
    const fitted=new SkinnedMesh(geo,item.material);
    fitted.name='Fitted harness';
    fitted.bind(skeleton,jacket.bindMatrix);
    jacket.parent!.add(fitted);
    item.removeFromParent();
  }
}
