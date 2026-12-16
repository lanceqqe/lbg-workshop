import { makeCinders } from './cinders';
import {
  BoxGeometry,Color,Data3DTexture,DynamicDrawUsage,HalfFloatType,InstancedBufferAttribute,
  InstancedBufferGeometry,Matrix4,Mesh,PlaneGeometry,Scene,ShaderMaterial,
  Vector2,Vector3,WebGLRenderTarget,BackSide,type PerspectiveCamera,type Texture,type WebGLRenderer,
} from 'three';
import { combustionMap } from './combustion-maps';
import { cloudVertex,cloudFragment,composeVertex,composeFragment } from './combustion-shaders';

export type GasCloud={
  centre:Vector3;radius:Vector3;angle:number;seed:number;floor:number;
  time:number;frame:number;opacity:number;heat:number;pulse:number;detail:number;depth:number;
};

const systems=new WeakMap<Scene,ReturnType<typeof makeCombustion>>();
export const combustionFor=(room:Scene)=>systems.get(room);

// A single instanced draw integrates all the rising columns, followed by a
// depth-aware HDR resolve into the now-idle transmission buffer. No per-vent
// render targets and no allocation proportional to the number of detonations.
export function makeCombustion(room:Scene,noise:Data3DTexture,capacity:number){
  const stage=new Scene(),screen=new Scene();
  const proxy=new BoxGeometry(2,2,2),geometry=new InstancedBufferGeometry();
  geometry.setIndex(proxy.index);
  geometry.setAttribute('position',proxy.attributes.position);
  function stream(name:string){
    const attribute=new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name,attribute);
    return attribute;
  }
  const centre=stream('centreTime'),extent=stream('extentOpacity');
  const state=stream('flowState'),direction=stream('sourceState');
  geometry.instanceCount=0;
  const target=new WebGLRenderTarget(1,1,{count:2,type:HalfFloatType,depthBuffer:false});
  target.textures[0].name='Combustion · radiance and opacity';
  target.textures[1].name='Combustion · optical path';
  const depthMap={value:null as Texture|null},planes={value:new Vector2(.035,45)};
  const oil=combustionMap('oil',noise),cloud=combustionMap('cloud',noise);
  const flow={value:noise},gas=cloud.texture,inverseTarget={value:new Vector2(1,1)};
  const oilBlend={value:0},simulated=cloud.ready,inverseLens={value:new Matrix4()};
  const shade=new ShaderMaterial({
    uniforms:{depthMap,planes,flow,gas,simulated,inverseTarget,oil:oil.texture,oilBlend},
    transparent:true,premultipliedAlpha:true,side:BackSide,depthWrite:false,depthTest:false,
    vertexShader:cloudVertex,fragmentShader:cloudFragment,
  });
  const mesh=new Mesh(geometry,shade);
  mesh.name='Pressure release · combustion';mesh.frustumCulled=false;mesh.renderOrder=7;
  stage.add(mesh);
  const elapsed={value:0},focus={value:new Vector3()},source={value:null as Texture|null};
  const sparks=makeCinders({elapsed,planes,depthMap,flow,paths:{value:target.textures[1]}},capacity);
  const compose=new ShaderMaterial({
    uniforms:{depthMap,planes,flow,source,inverseLens,elapsed,focus,
      colour:{value:target.textures[0]},paths:{value:target.textures[1]}},
    vertexShader:composeVertex,fragmentShader:composeFragment,
    depthTest:false,depthWrite:false,toneMapped:false,
  });
  const quad=new Mesh(new PlaneGeometry(2,2),compose);
  quad.frustumCulled=false;screen.add(quad);
  let direct=false;
  const black=new Color(),ordered:GasCloud[]=[];
  const sortedFrom=new Vector3(),origin=new Vector3();
  // Distance follows the eye, independent of where it is turned. Looking
  // around in place must not swap two overlapping lobes of the same jet.
  function sortByDistance(eye:PerspectiveCamera){
    sortedFrom.copy(eye.position);
    for(const c of ordered)c.depth=c.centre.distanceToSquared(sortedFrom);
    ordered.sort((a,b)=>b.depth-a.depth);
    const n=ordered.length;
    geometry.instanceCount=n;
    mesh.visible=n>0;
    if(!n)return;
    for(let i=0;i<n;i++){
      const c=ordered[i],p=c.centre,r=c.radius;
      centre.setXYZW(i,p.x,p.y,p.z,c.time);
      extent.setXYZW(i,r.x,r.y,r.z,c.opacity);
      state.setXYZW(i,c.frame,c.heat,c.pulse,c.seed);
      direction.setXYZW(i,c.angle,c.floor,c.detail,0);
    }
    for(const a of [centre,extent,state,direction])a.needsUpdate=true;
    planes.value.set(eye.near,eye.far);
  }
  function sizeFor(width:number,height:number){
    const scale=Math.min(.59,724/height,1192/width);
    const w=Math.ceil(width*scale),h=Math.ceil(height*scale);
    target.setSize(w,h);
    inverseTarget.value.set(1/w,1/h);
  }
  const system={
    release:sparks.release,
    oil,
    // One pair of maps per room. Cancelling an overload reuses both.
    preload(){return Promise.all([oil.preload(),cloud.preload()]);},
    get simulated(){return simulated.value&&oil.ready.value;},
    prepare(renderer:WebGLRenderer,view:PerspectiveCamera,hdr:boolean){
      direct=!hdr;
      sparks.prepare(direct?room:screen,direct);

      if(direct){
        shade.defines={DIRECT:1};
        shade.premultipliedAlpha=false;shade.depthTest=true;
        mesh.visible=!!geometry.instanceCount;
        room.add(mesh);
      }else{
        renderer.compile(stage,view);
        renderer.compile(screen,view);
      }
    },
    prewarm(renderer:WebGLRenderer,size?:{width:number;height:number}){
      oil.upload(renderer);
      cloud.upload(renderer);
      if(!direct&&room.userData.cascade&&target.width===1){
        const {width,height}=size??renderer.domElement;
        sizeFor(width,height);
        renderer.initRenderTarget(target);
      }
    },
    setOrigin(at:Vector3){
      origin.copy(at);
      cloud.lock();
      oilBlend.value=Number(oil.ready.value);
    },
    update(clouds:GasCloud[],time:number,eye:PerspectiveCamera){
      if(oil.ready.value)oilBlend.value=Math.min(1,oilBlend.value+3*(time-elapsed.value));
      elapsed.value=time;
      sparks.tick(time);
      ordered.length=0;
      for(const c of clouds)if(c.opacity>=.0005)ordered.push(c);
      sortByDistance(eye);
    },
    draw(renderer:WebGLRenderer,eye:PerspectiveCamera,hdr:WebGLRenderTarget,output:WebGLRenderTarget){
      if(direct||!geometry.instanceCount)return hdr.texture;
      if(!sortedFrom.equals(eye.position))sortByDistance(eye);
      sizeFor(hdr.width,hdr.height);
      inverseLens.value.copy(eye.projectionMatrixInverse);
      focus.value.copy(origin).applyMatrix4(eye.matrixWorldInverse);
      source.value=hdr.texture;depthMap.value=hdr.depthTexture;
      const alpha=renderer.getClearAlpha(),clear=renderer.autoClear;
      renderer.getClearColor(black);
      try{
        renderer.autoClear=false;
        renderer.setRenderTarget(target);
        renderer.setClearColor(0,0);
        renderer.clear(true,false,false);
        renderer.render(stage,eye);
        renderer.setRenderTarget(output);
        renderer.render(screen,eye);
      }finally{
        renderer.setClearColor(black,alpha);
        renderer.autoClear=clear;
      }
      return output.texture;
    },
    dispose(){
      systems.delete(room);
      oil.dispose();cloud.dispose();sparks.dispose();
      mesh.removeFromParent();geometry.dispose();shade.dispose();
      quad.geometry.dispose();compose.dispose();target.dispose();
    },
  };
  systems.set(room,system);
  return system;
}
