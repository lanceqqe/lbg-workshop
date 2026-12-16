import { staticCasters } from './static-casters';
import { fitBounds } from './bounds';
import { markOccluder } from './opaque-depth';
import { rasterGeometry } from './raster-geometry';
import { benchShadow } from './bench-shadows';
import {
  BufferAttribute, BufferGeometry, DepthTexture, LessEqualCompare, Light, LinearFilter, Mesh,
  NearestFilter, RedFormat, SpotLight, WebGLRenderTarget, type Scene,
} from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

// Only the window depth maps and the reflection atlas use these coarse
// indices. The main view has its own subpixel bound. Picks and physics
// always see the original castings, including the individual gear teeth.
export const reflectionLayer=6;
let ready=false;
// The once-only reflection setup can beat WebAssembly initialisation when
// a cached light volume arrives before the engine. Resolve on unsupported
// browsers too, so full geometry remains available as the fallback.
export const auxiliaryReady=MeshoptSimplifier.supported
  ? MeshoptSimplifier.ready.then(()=>{ready=true;},()=>{})
  : Promise.resolve();

// PCF reads only the native depth attachment. Three also allocates a
// colour plane on each spotlight FBO. R8 is colour-renderable in WebGL 2
// and keeps this unused plane to one byte without changing depth or taps.
function prepareDepth(light:SpotLight){
  const {shadow}=light;
  if(shadow.map)return;
  const {x:w,y:h}=shadow.mapSize;
  const depth=new DepthTexture(w,h);
  depth.minFilter=depth.magFilter=LinearFilter;
  depth.compareFunction=LessEqualCompare;
  depth.name=light.name+' · shadow depth';
  shadow.map=new WebGLRenderTarget(w,h,{
    format:RedFormat,depthTexture:depth,minFilter:NearestFilter,magFilter:NearestFilter,
  });
  shadow.camera.updateProjectionMatrix();
  shadow.needsUpdate=true;
}

function coarse(source:BufferGeometry,scale:number){
  const attr=source.attributes.position;
  if(!ready||!attr||attr.itemSize!==3||!('version' in attr)||!(attr.array instanceof Float32Array)||
    source.drawRange.count!==Infinity||source.morphAttributes.position)return;
  const count=source.index?.count??attr.count;
  if(count<2220||count%3!==0)return;
  const vertices=attr.array;
  const indices=source.index?new Uint32Array(source.index.array):new Uint32Array(count);
  if(!source.index)for(let i=0;i<count;i++)indices[i]=i;
  // Keep the silhouette tolerance near one texel of a window shadow.
  const extent=Math.max(.001,MeshoptSimplifier.getScale(vertices,3)*scale);
  const target=3*Math.max(66,Math.floor(count*.044));
  const [list]=MeshoptSimplifier.simplifySloppy(indices,vertices,3,null,target,Math.min(.037,.016/extent));
  if(list.length<30||list.length>=count*.83)return;
  const proxy=new BufferGeometry();
  proxy.attributes={...source.attributes};
  proxy.setIndex(new BufferAttribute(attr.count>65534?list:new Uint16Array(list),1));
  proxy.boundingSphere=source.boundingSphere;
  proxy.boundingBox=source.boundingBox;
  return proxy;
}

export function makeAuxiliary(room:Scene) {
  const proxies=new Map<BufferGeometry,BufferGeometry|undefined>();
  const entries:{node:Mesh;original:BufferGeometry;proxy:BufferGeometry}[]=[];
  const wide:SpotLight[]=[];
  const restoreBounds:Array<()=>void>=[];
  const tasks:ReturnType<typeof benchShadow>[]=[];
  let step=0,last=-10,settled=false;
  room.updateMatrixWorld(true);
  for(const root of room.children){
    if('isCamera' in root||root.children.some(c=>c.name.startsWith('placard-'))||root.name==='Condensate · inspection covers')continue;
    root.traverse(node=>{
      if(node instanceof Light){
        node.layers.enable(reflectionLayer);
        if(node instanceof SpotLight&&node.castShadow)prepareDepth(node);
        if(node instanceof SpotLight&&node.castShadow&&node.shadow.camera.layers.isEnabled(1)){
          node.shadow.autoUpdate=false;
          wide.push(node);
        }else if(node instanceof SpotLight&&node.castShadow&&node.shadow.camera.layers.isEnabled(2)){
          tasks.push(benchShadow(node,room));
        }
        return;
      }
      if(!(node instanceof Mesh)||'isSkinnedMesh' in node||Array.isArray(node.material))return;
      const original=node.geometry;
      if(!original.attributes.normal||node.material.userData.terrace||node.material.transparent||node.userData.inlay)return;
      if(!original.boundingSphere)original.computeBoundingSphere();
      const scale=node.matrixWorld.getMaxScaleOnAxis();
      const radius=original.boundingSphere!.radius*scale;
      // The draw batches are keyed by layer. Assign the depth bit before
      // collecting them so the same members participate on every frame.
      markOccluder(node,radius);
      if(radius>.35){
        const restore=fitBounds(node);
        if(restore)restoreBounds.push(restore);
      }
      // Camera-mounted glass, the site placards and emissive overlays
      // must never appear in the pool, even when the viewer looks down.
      const wheel=node.parent?.name==='Flywheel';
      const show=(radius>.39||wheel)&&!node.material.isShaderMaterial&&node.material.depthTest;
      if(show)node.layers.enable(reflectionLayer);
      if(!show&&!node.layers.isEnabled(1))return;
      if(!proxies.has(original))proxies.set(original,coarse(original,scale));
      const proxy=proxies.get(original);
      if(proxy)entries.push({node,original,proxy});
    });
  }
  let fixed:ReturnType<typeof staticCasters>|undefined;
  const main=ready?rasterGeometry(room):undefined;
  return {
    main,
    begin(useProxies:boolean){
      if(useProxies)for(const {node,original,proxy} of entries){
        // Extracted parts have their own masked index. Don't draw the
        // original in the mirror while a hand is holding a component.
        if(node.geometry===original&&original.drawRange.count===Infinity)node.geometry=proxy;
      }
      if(useProxies&&wide.length){
        fixed??=staticCasters(room,wide);
        fixed.begin();
      }
      // Fill all final maps after the last physics substep. Camera motion
      // and the fading embers don't move any of the occluders.
      const resting=!!room.userData.debrisSettled;
      const t=room.userData.airTime??0;
      const reset=resting!==settled||!!room.userData.shadowChange||
        (!resting&&(t<last||t-last>.25));
      for(const [i,light] of wide.entries())
        light.shadow.needsUpdate=reset||!light.shadow.map||(!resting&&step%wide.length===i);
      if(!resting||reset)for(const task of tasks)task.update(reset);
      step++;last=t;settled=resting;
      delete room.userData.shadowChange;
    },
    end(){
      fixed?.end();
      for(const {node,original,proxy} of entries)if(node.geometry===proxy)node.geometry=original;
    },
    dispose(){
      fixed?.dispose();
      for(const restore of restoreBounds)restore();
      main?.dispose();
      for(const task of tasks)task.dispose();
      // A remote casting may only have been submitted through its proxy.
      // Three tracks the uploaded attributes on the submitted geometry
      // and de-duplicates shared buffer deletions by attribute identity.
      for(const proxy of proxies.values())proxy?.dispose();
      entries.length=0;
      proxies.clear();
    },
  };
}
