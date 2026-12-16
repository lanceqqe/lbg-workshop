import { Mesh, MeshBasicMaterial, MeshStandardMaterial, FrontSide, type Scene, type PerspectiveCamera, type WebGLRenderer } from 'three';

// Occlude costly shaded fragments with the actual depth of the closest
// solid castings. Keep the normal draw on top of its own depth result.
const channel=7;
export function markOccluder(node:Mesh,radius:number){
  const material=node.material;
  // A prepass only pays for broad faces. Tiny bevels and perforated
  // mechanisms are still shaded and write depth in the regular pass.
  const count=node.geometry.index?.count??node.geometry.attributes.position.count;
  if(radius>.63&&count<=(radius>3?14000:6300)&&material instanceof MeshStandardMaterial&&material.side===FrontSide&&
    !material.transparent&&material.depthWrite&&material.depthTest&&!material.alphaTest&&
    !material.displacementMap&&node.layers.isEnabled(0))node.layers.enable(channel);
}

export function opaqueDepth(){
  const depth=new MeshBasicMaterial({
    colorWrite:false,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1,
  });
  return {
    draw(renderer:WebGLRenderer,scene:Scene,view:PerspectiveCamera){
      const mask=view.layers.mask,override=scene.overrideMaterial;
      const enabled=renderer.shadowMap.enabled;
      try{
        renderer.shadowMap.enabled=false;
        scene.overrideMaterial=depth;
        view.layers.set(channel);
        renderer.render(scene,view);
      }finally{
        view.layers.mask=mask;
        scene.overrideMaterial=override;
        renderer.shadowMap.enabled=enabled;
      }
    },
    dispose(){depth.dispose();},
  };
}
