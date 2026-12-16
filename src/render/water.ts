import {
  HalfFloatType, MathUtils, Matrix4, PerspectiveCamera, Plane, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type Object3D, type Ray, type Scene, type Texture, type WebGLRenderer,
} from 'three';
import { terraces, towerCenter } from '../workshop/views';
import { makeAuxiliary, reflectionLayer } from './auxiliary';

const lands=new Vector4(...terraces.map(t=>t.floor));
const normals=new Vector3(0,1,0);
const surfaces=new WeakMap<Object3D,ReturnType<typeof create>>();
function create(){
  return {
    waterView:{value:terraces.map(()=>new Matrix4())},
    waterExtent:{value:terraces.map(()=>new Vector2(1,1))},
    waterHeight:{value:lands},
    waterActive:{value:new Vector4(0,0,0,0)},
    waterMap:{value:null as Texture|null},
    waterDrains:{value:Array.from({length:6},()=>new Vector3(0,-100,0))},
    waterWaves:{value:Array.from({length:4},()=>new Vector4(0,0,0,-10))},
    waterTime:{value:0},
  };
}
export function wetReturns(room:Object3D,points:Vector3[]){
  const drains=surfaces.get(room)?.waterDrains.value;
  if(drains)for(const [i,p] of points.entries())drains[i].copy(p);
}
export function floorWater(room:Object3D){
  const u=create();
  surfaces.set(room,u);
  let drop=0;
  const impact=new Vector3();
  function splash(p:Vector3){
    u.waterWaves.value[drop++%4].set(p.x,p.y,p.z,room.userData.airTime??0);
  }
  room.userData.splash=splash;
  room.userData.rippleRay=(ray:Ray)=>{
    const i=intersection(ray.origin,ray.direction,impact);
    if(i!==-1)splash(impact);
  };
  return u;
}

// The four terraces are separate horizontal annuli. Test upper levels
// first so a near landing obscures any lower landing under the same ray.
function intersection(origin:Vector3,dir:Vector3,out:Vector3){
  if(dir.y>-.0001)return -1;
  for(let i=terraces.length-1;i>=0;i--){
    const tier=terraces[i],t=(tier.floor-origin.y)/dir.y;
    if(t<0||t>31)continue;
    out.copy(origin).addScaledVector(dir,t);
    const r=Math.hypot(out.x-towerCenter.x,out.z-towerCenter.z);
    if(r>=tier.inner&&r<tier.outer)return i;
  }
  return -1;
}

// Mirror the optical axis and the up vector around this landing. Change
// only the near clipping plane, retaining any off-axis projection of the
// scroll camera. The unmirrored room never samples its own render target.
export function makeWater(room:Scene){
  const u=surfaces.get(room);
  if(!u)return;
  const atlas=new WebGLRenderTarget(2,2,{type:HalfFloatType});
  atlas.texture.name='Four landings · reflected hall';
  atlas.scissorTest=true;
  const mirror=new PerspectiveCamera();
  mirror.layers.set(reflectionLayer);
  const clip=new Plane(),q=new Vector4(),near=new Vector4();
  const ray=new Vector3(),point=new Vector3(),look=new Vector3();
  const auxiliary=makeAuxiliary(room);
  const crops=terraces.map((_,i)=>({i,minX:1,minY:1,maxX:-1,maxY:-1,hits:0,stamp:-1}));
  let tick=0,lastWeight=-1,stillSince=0,lastReflected=-1,reflectedFrame=-1;
  function fit(camera:PerspectiveCamera,i:number,width:number,height:number){
    const y=terraces[i].floor;
    mirror.position.copy(camera.position);
    mirror.position.y=2*y-camera.position.y;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normals);
    camera.getWorldDirection(look).reflect(normals).add(mirror.position);
    mirror.lookAt(look);
    mirror.far=camera.far;
    mirror.updateMatrixWorld(true);
    const projection=mirror.projectionMatrix.copy(camera.projectionMatrix);
    const m=projection.elements;
    m[8]*=-1;
    const c=crops[i];
    // Crop before the frustum test, not just at rasterisation. Objects
    // above the reflected field need neither vertex work nor draw calls.
    const left=Math.max(-1,-c.maxX-.17),right=Math.min(1,-c.minX+.17);
    const bottom=Math.max(-1,c.minY-.154),top=Math.min(1,c.maxY+.154);
    const sx=2/(right-left),sy=2/(top-bottom);
    // A narrow strip of wet steps only needs the texels it projects to.
    // Round up to stable blocks and keep each crop in its own atlas tile.
    const w=Math.min(width,Math.ceil(width*Math.max(.38,1.34/sx)/32)*32);
    const h=Math.min(height,Math.ceil(height*Math.max(.38,1.34/sy)/32)*32);
    u!.waterExtent.value[i].set(w/width,h/height);
    atlas.viewport.set((i%2)*width,(i>>1)*height,w,h);
    atlas.scissor.copy(atlas.viewport);
    m[0]*=sx;m[5]*=sy;
    m[8]=(m[8]+(left+right)*.5)*sx;
    m[9]=(m[9]+(top+bottom)*.5)*sy;
    u!.waterView.value[i].multiplyMatrices(projection,mirror.matrixWorldInverse);
    // Oblique projection (Lengyel). Discard geometry below the water line.
    clip.set(normals,-y-.008).applyMatrix4(mirror.matrixWorldInverse);
    near.set(clip.normal.x,clip.normal.y,clip.normal.z,clip.constant);
    q.set((Math.sign(near.x)+m[8])/m[0],(Math.sign(near.y)+m[9])/m[5],-1,(1+m[10])/m[14]);
    near.multiplyScalar(2/Math.max(.0001,near.dot(q)));
    m[2]=near.x;m[6]=near.y;m[10]=near.z+1;m[14]=near.w;
    mirror.projectionMatrixInverse.copy(projection).invert();
  }
  let shadowUpdate=true;
  const prior=new Vector3(100,100,100),gaze=new Vector3(0,1,0);
  const sampledPose=new Matrix4(),sampledLens=new Matrix4();
  let lens=0;
  return {
    draw(renderer:WebGLRenderer,view:PerspectiveCamera,weight:number){
      shadowUpdate=renderer.shadowMap.autoUpdate;
      u.waterTime.value=room.userData.airTime??0;
      const {width:w,height:h}=renderer.domElement;
      const scale=Math.min(.57,1056/w,656/h);
      const width=Math.ceil(w*scale),height=Math.ceil(h*scale);
      view.getWorldDirection(look);
      const travel=view.position.distanceToSquared(prior),alignment=gaze.dot(look);
      const zoom=Math.abs(view.projectionMatrix.elements[0]-lens);
      const change=!!room.userData.shadowChange||atlas.width!==width*2||atlas.height!==height*2||lastWeight!==weight||
        travel>1.21||alignment<.866||zoom>.4;
      prior.copy(view.position);gaze.copy(look);
      lens=view.projectionMatrix.elements[0];lastWeight=weight;
      atlas.setSize(width*2,height*2);
      u.waterMap.value=atlas.texture;
      tick++;
      // Only the lens and the eye determine where a ray hits the fixed
      // stone terraces. The reflections themselves remain live.
      const moved=!sampledPose.equals(view.matrixWorld)||!sampledLens.equals(view.projectionMatrix);
      if(moved){
        sampledPose.copy(view.matrixWorld);
        sampledLens.copy(view.projectionMatrix);
        for(const c of crops){
          c.hits=0;c.minX=c.minY=1;c.maxX=c.maxY=-1;
        }
        for(let y=-1;y<1.01;y+=.10)for(let x=-1;x<1.01;x+=.10){
          ray.set(x,y,.5).unproject(view).sub(view.position).normalize();
          const i=intersection(view.position,ray,point);
          if(i<0)continue;
          const c=crops[i];
          c.hits++;c.minX=Math.min(c.minX,x);c.maxX=Math.max(c.maxX,x);
          c.minY=Math.min(c.minY,y);c.maxY=Math.max(c.maxY,y);
        }
      }
      // Reproject cached areas in world space between updates. Refresh
      // the most exposed and oldest surfaces first and fill all on a cut.
      let priority=-1,best=0;
      for(const c of crops){
        const exposure=MathUtils.smoothstep(c.hits,2,20);
        u.waterActive.value.setComponent(c.i,exposure);
        if(!exposure){c.stamp=-1;continue;}
        const score=Math.sqrt(c.hits)*(tick-c.stamp);
        if(score>best){best=score;priority=c.i;}
      }
      // Only cache a settled reflection once every exposed landing
      // has seen the final debris, cold metal and the current lens.
      if(moved||change||room.userData.shadowChange||!(room.userData.ruinTime>13))stillSince=tick;
      if(priority<0||crops.every(c=>c.hits<=2||c.stamp>stillSince)){
        auxiliary.begin(false);
        return;
      }
      // Only reproject one frame, even on a high refresh-rate display.
      // Preserve the flash, fast camera turns and newly exposed landings.
      const dt=u.waterTime.value-lastReflected;
      const age=room.userData.ruinTime;
      const canReuse=age===undefined||(age>.16&&age<13);
      if(canReuse&&!change&&tick===reflectedFrame+1&&dt>0&&dt<.044&&
        travel<.18&&alignment>.996&&zoom<.08&&crops.every(c=>c.hits<=2||c.stamp>=0)){
        renderer.shadowMap.autoUpdate=false;
        return;
      }
      lastReflected=u.waterTime.value;
      reflectedFrame=tick;
      const target=renderer.getRenderTarget();
      auxiliary.begin(true);
      try{
        for(const c of crops){
          if(c.hits<=2||(!change&&c.stamp>=0&&c.i!==priority))continue;
          fit(view,c.i,width,height);
          renderer.setRenderTarget(atlas);
          renderer.render(room,mirror);
          // All light shadow maps were filled for this same scene pose.
          renderer.shadowMap.autoUpdate=false;
          c.stamp=tick;
        }
      }finally{
        renderer.setRenderTarget(target);
        auxiliary.end();
      }
    },
    main(camera:PerspectiveCamera,height:number){auxiliary.main?.begin(camera,height);},
    finish(renderer:WebGLRenderer){
      auxiliary.main?.end();
      renderer.shadowMap.autoUpdate=shadowUpdate;
    },
    invalidate(){
      // A restored WebGL context has empty maps even if the camera and
      // the final resting pose of the debris are completely unchanged.
      room.userData.shadowChange=true;
      lastWeight=-1;
      for(const crop of crops)crop.stamp=-1;
    },
    dispose(){
      u.waterMap.value=null;
      u.waterActive.value.setScalar(0);
      atlas.dispose();
      auxiliary.dispose();
    },
  };
}
