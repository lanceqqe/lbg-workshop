import {
  BatchedMesh, BufferAttribute, Mesh, MeshStandardMaterial, Object3D,
  type Scene, type BufferGeometry,
} from 'three';

// A draw-time view only. Picking and the breakup simulation work with the
// original nodes and the original piece index at every instant. If a piece
// is lifted, the now-private index is immediately rendered by its owner.
function visible(node:Object3D,scene:Scene){
  for(let parent:Object3D|null=node;parent;parent=parent.parent){
    if(!parent.visible)return false;
    if(parent===scene)return true;
  }
  return false;
}

function collect(room:Scene){
  const groups=new Map<string,Mesh[]>();
  for(const top of room.children){
    if('isCamera' in top||top.children.some(c=>c.name.startsWith('placard-')))continue;
    top.traverseVisible(node=>{
      if(!(node instanceof Mesh)||node.children.length||!node.frustumCulled||
        'isInstancedMesh' in node||'isSkinnedMesh' in node||node.userData.inlay||
        node.onBeforeRender!==Object3D.prototype.onBeforeRender||
        !(node.material instanceof MeshStandardMaterial)||node.material.transparent||
        node.material.userData.terrace||node.matrixWorld.determinant()<0)return;
      const g=node.geometry;
      if(!g.index||g.index.version||g.index.count>4200||g.drawRange.count!==Infinity||
        Object.keys(g.attributes).length!==3||!g.attributes.uv||!g.attributes.normal||
        Object.values(g.attributes).some(a=>!(a instanceof BufferAttribute)||a.version||!(a.array instanceof Float32Array)))return;
      const key=[node.material.id,node.layers.mask,+node.castShadow,+node.receiveShadow,node.renderOrder].join('/');
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key)!.push(node);
    });
  }
  return [...groups.values()].filter(group=>group.length>=6);
}

function combine(meshes:Mesh[]){
  const reference=meshes[0];
  const originals=new Set(meshes.map(m=>m.geometry));
  let vertices=0,indices=0;
  for(const g of originals){vertices+=g.attributes.position.count;indices+=g.index!.count;}
  const draw=new BatchedMesh(meshes.length,vertices,indices,reference.material as MeshStandardMaterial);
  const ids=new Map<BufferGeometry,number>();
  for(const geometry of originals)ids.set(geometry,draw.addGeometry(geometry));
  draw.castShadow=reference.castShadow;
  draw.receiveShadow=reference.receiveShadow;
  draw.layers.mask=reference.layers.mask;
  draw.renderOrder=reference.renderOrder;
  draw.frustumCulled=false; // BatchedMesh clips each member against the actual pass.
  draw.matrixAutoUpdate=false;
  const items=meshes.map(mesh=>({
    mesh,shape:mesh.geometry,id:draw.addInstance(ids.get(mesh.geometry)!),pose:mesh.matrixWorld.clone(),active:true,
  }));
  for(const item of items)draw.setMatrixAt(item.id,item.pose);
  draw.computeBoundingSphere();
  return {draw,items};
}

export function castingDraws(room:Scene){
  const batches=collect(room).map(combine);
  const hidden:Mesh[]=[];
  return {
    begin(){
      for(const {draw,items} of batches){
        let any=false,changed=false;
        for(const item of items){
          const {mesh,shape,id,pose}=item;
          const active=mesh.geometry===shape&&mesh.material===draw.material&&
            mesh.layers.mask===draw.layers.mask&&mesh.castShadow===draw.castShadow&&
            mesh.receiveShadow===draw.receiveShadow&&shape.drawRange.count===Infinity&&
            !shape.index!.version&&!(shape.attributes.position as BufferAttribute).version&&
            visible(mesh,room);
          if(active!==item.active){
            item.active=active;draw.setVisibleAt(id,active);changed=true;
          }
          if(!active)continue;
          if(!pose.equals(mesh.matrixWorld)){
            pose.copy(mesh.matrixWorld);
            draw.setMatrixAt(id,pose);changed=true;
          }
          mesh.visible=false;
          hidden.push(mesh);
          any=true;
        }
        // A local handwheel still turns after the common shaft has stopped.
        // The enclosing BatchedMesh keeps the same world matrix throughout.
        if(changed&&draw.castShadow)draw.userData.shadowStamp=(draw.userData.shadowStamp??0)+1;
        if(any)room.add(draw);
      }
    },
    end(){
      for(const {draw} of batches)draw.removeFromParent();
      for(const mesh of hidden)mesh.visible=true;
      hidden.length=0;
    },
    dispose(){
      for(const {draw} of batches)draw.dispose();
    },
  };
}
