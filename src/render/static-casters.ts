import {
  BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshBasicMaterial, Object3D, Vector3,
  type Material, type Scene, type SpotLight,
} from 'three';

// Retain positions only, grouped by the fixed lights whose frusta actually
// intersect the casting. The source mesh and its pick index stay untouched.
// No depth pixels are retained. Moving shadows are resolved in the same map.
function eligible(node:Mesh,room:Scene){
  const g=node.geometry,m=node.material;
  if(!node.castShadow||!node.layers.isEnabled(1)||!node.frustumCulled||Array.isArray(m)||!m.visible||
     m.transparent||m.alphaTest||m.shadowSide!==null||'displacementMap' in m&&m.displacementMap||
     node.customDepthMaterial||node.onBeforeShadow!==Object3D.prototype.onBeforeShadow||
     'isInstancedMesh' in node||'isSkinnedMesh' in node||'isBatchedMesh' in node||
     node.matrixWorld.determinant()<0||g.morphAttributes.position||g.drawRange.count!==Infinity||
     !g.index||g.index.version||!(g.attributes.position instanceof BufferAttribute)||g.attributes.position.version)return false;
  for(let p:Object3D|null=node;p;p=p.parent){
    if(!p.visible)return false;
    if(p===room)return true;
  }
  return false;
}
function snapshot(node:Mesh){
  const material=node.material as Material;
  return {node,source:node.geometry,material,side:material.side,pose:node.matrixWorld.clone(),start:0,count:0};
}
type Source=ReturnType<typeof snapshot>;
function matches(s:Source,room:Scene){
  return s.node.geometry===s.source&&s.node.material===s.material&&s.side===s.material.side&&
    s.node.matrixWorld.equals(s.pose)&&eligible(s.node,room);
}
function solid(items:Source[],lights:SpotLight[],mask:number){
  const p=new Vector3();
  let count=0,size=0;
  for(const item of items){
    item.start=count;item.count=item.source.index!.count;count+=item.count;
    size=Math.max(size,item.source.attributes.position.count);
  }
  const remap=new Uint32Array(size);
  const elements=new Uint32Array(count);
  let length=0;
  for(const {source,start,count} of items){
    remap.fill(0,0,source.attributes.position.count);
    const input=source.index!.array;
    for(let j=0;j<count;j++){
      const id=input[j];
      if(!remap[id])remap[id]=++length;
      elements[start+j]=remap[id]-1;
    }
  }
  const positions=new Float32Array(length*3);
  // Compact indices are assigned in order of first use. A proxy typically
  // references a small fraction of its original vertices, many times each.
  let next=0;
  for(const {source,start,count,pose} of items){
    const attribute=source.attributes.position,input=source.index!.array;
    for(let j=0;j<count;j++){
      const id=elements[start+j];
      if(id<next)continue;
      next++;
      p.fromBufferAttribute(attribute,input[j]).applyMatrix4(pose).toArray(positions,id*3);
    }
  }
  const g=new BufferGeometry(),m=new MeshBasicMaterial({side:items[0].material.side});
  const refs=new BufferAttribute(length<65535?new Uint16Array(elements):elements,1);
  g.setIndex(refs);g.setAttribute('position',new BufferAttribute(positions,3));
  const draw=new Mesh(g,m);
  draw.matrixAutoUpdate=false;draw.castShadow=true;draw.layers.set(1);
  draw.name='Static shadow · '+mask;
  draw.intersectsFrustum=frustum=>lights.some((light,i)=>!!(mask&(1<<i))&&light.shadow.getFrustum()===frustum);
  return {draw,items,refs};
}
export function staticCasters(room:Scene,lights:SpotLight[]){
  const initial:Source[]=[],groups:ReturnType<typeof solid>[]=[];
  const last=lights.map(()=>new Matrix4());
  room.traverseVisible(n=>{if(n instanceof Mesh&&eligible(n,room))initial.push(snapshot(n));});
  let step=0,active=false;
  function build(){
    const sets=new Map<number,Source[]>();
    for(const s of initial){
      if(!matches(s,room))continue;
      let mask=0;
      for(const [i,l] of lights.entries())if(s.node.intersectsFrustum(l.shadow.getFrustum()))mask|=1<<i;
      if(!mask)continue;
      const key=mask+(s.material.side<<8);
      if(!sets.has(key))sets.set(key,[]);
      sets.get(key)!.push(s);
    }
    for(const [key,set] of sets){
      if(set.length<4)continue;
      // Bound each group by the smaller of the vertex and index counts.
      // This permits 16-bit indices, including on high-density displays.
      let start=0,vertices=0;
      for(let i=0;i<set.length;i++){
        const g=set[i].source,limit=Math.min(g.index!.count,g.attributes.position.count);
        if(vertices+limit>=65535&&i>start){
          groups.push(solid(set.slice(start,i),lights,key&255));
          start=i;vertices=0;
        }
        vertices+=limit;
      }
      groups.push(solid(set.slice(start),lights,key&255));
    }
    initial.length=0;
  }
  return {
    begin(){
      // During the warning the fixed window lights have not moved yet.
      // The membership test below removes every shuddering shaft.
      if(room.userData.ruined)return;
      if(++step<4)return;
      for(let i=0;i<lights.length;i++){
        const l=lights[i];l.shadow.updateMatrices(l);
        if(step===4)last[i].copy(l.shadow.matrix);
        if(!last[i].equals(l.shadow.matrix))return;
      }
      if(step===4)build();
      active=true;
      for(const {draw,items,refs} of groups){
        for(let i=items.length-1;i>=0;i--){
          const item=items[i];
          if(matches(item,room))item.node.layers.disable(1);
          else{
            // A moved, hidden or extracted member immediately returns to
            // the live draw. Erase just its triangles from the render copy.
            refs.array.fill(0,item.start,item.start+item.count);
            refs.addUpdateRange(item.start,item.count);refs.needsUpdate=true;
            items[i]=items[items.length-1];items.pop();
          }
        }
        room.add(draw);
      }
    },
    end(){
      if(!active)return;active=false;
      for(const {draw,items} of groups){
        draw.removeFromParent();
        for(const {node} of items)node.layers.enable(1);
      }
    },
    dispose(){
      for(const {draw} of groups){draw.geometry.dispose();draw.material.dispose();}
      groups.length=initial.length=0;
    },
  };
}
