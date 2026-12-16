import { Matrix4, Mesh, type Scene, type SpotLight } from 'three';

// The lamp over the calibration bench is fixed, and the moving fill
// often stays over one bench. Reuse a depth map only when the lamp and
// every caster inside its frustum are still in exactly the same pose.
export function benchShadow(light:SpotLight,room:Scene){
  const {shadow}=light;
  const previous=shadow.autoUpdate;
  const lamp=new Matrix4(),aim=new Matrix4();
  const seen:{id:number;shape:number;pose:Matrix4;vertices:number;indices:number;start:number;count:number;stamp:number}[]=[];
  let length=-1;
  shadow.autoUpdate=false;
  return {
    update(force:boolean){
      // A preallocated target is only a JS object until its first draw.
      // Even a dark lamp needs a comparison texture after startup or
      // context restoration when the camera is between two stations.
      if(!force&&!light.intensity&&shadow.map){
        length=-1;
        shadow.needsUpdate=false;
        return;
      }
      // With the shaft in motion the work lights see moving casters
      // every frame. Avoid traversing them twice to rediscover that.
      if(force||room.userData.lineSpeed>0){
        length=-1;
        shadow.needsUpdate=true;
        return;
      }
      const moved=length<0||!lamp.equals(light.matrixWorld)||!aim.equals(light.target.matrixWorld);
      if(moved){
        lamp.copy(light.matrixWorld);aim.copy(light.target.matrixWorld);
        shadow.updateMatrices(light);
      }
      let dirty=moved||!shadow.map,cursor=0;
      const frustum=shadow.getFrustum();
      room.traverseVisible(node=>{
        if(!node.castShadow||!node.layers.test(shadow.camera.layers)||!(node instanceof Mesh)||
           node.frustumCulled&&!node.intersectsFrustum(frustum))return;
        const g=node.geometry,position=g.attributes.position;
        const vertices='version' in position?position.version:position.data.version;
        const indices=g.index?.version??0,{start,count}=g.drawRange;
        const stamp=node.userData.shadowStamp??0;
        const old=seen[cursor++]??={id:-1,shape:-1,pose:new Matrix4(),vertices:0,indices:0,start:0,count:0,stamp:0};
        if(old.id===node.id&&old.shape===g.id&&old.vertices===vertices&&old.indices===indices&&
           old.start===start&&old.count===count&&old.stamp===stamp&&old.pose.equals(node.matrixWorld))return;
        old.id=node.id;old.shape=g.id;old.pose.copy(node.matrixWorld);
        old.vertices=vertices;old.indices=indices;old.start=start;old.count=count;old.stamp=stamp;
        dirty=true;
      });
      shadow.needsUpdate=dirty||cursor!==length;
      length=cursor;
    },
    dispose(){shadow.autoUpdate=previous;shadow.needsUpdate=true;},
  };
}
