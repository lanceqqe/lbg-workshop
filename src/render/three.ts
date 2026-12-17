import { combustionFor } from './combustion';
import { castingDraws } from './casting-draws';
import { compileRoom, releaseInstanceBuffers, renderRoom } from './effect-programs';
import { makeMist } from './mist';
import { makeFilm } from './film';
import { makeWater } from './water';
import { ambientVolume } from './baked-light';
import type { RenderItem, MeshPhysicalMaterial } from 'three';
import { ACESFilmicToneMapping, Mesh, Points, PCFShadowMap, SpotLight, Sprite, Texture, Vector2, WebGLRenderer, type Material, type PerspectiveCamera, type Scene } from 'three';

// Group finishes that share a lighting program inside each depth band.
// A batch uses a different vertex path even on the very same material.
const families=new Map<string,number>(),tags=new WeakMap<Material,number>();
function family(item:RenderItem){
  const m=item.material as MeshPhysicalMaterial;
  let id=tags.get(m);
  if(id===undefined){
    const key=[m.type,m.customProgramCacheKey(),m.side,m.vertexColors,!!m.map,
      !!m.normalMap,!!m.roughnessMap,!!m.emissiveMap,!!m.clearcoat,!!m.anisotropy].join('/');
    if(!families.has(key))families.set(key,families.size);
    id=families.get(key)!*8;
    tags.set(m,id);
  }
  return id+item.materialVariant+('isBatchedMesh' in item.object?4:0);
}

// Three sorts on clip-space Z before the perspective divide. A broad
// depth band keeps adjacent castings on the same material while letting
// the foreground reject covered fragments of the gallery and far benches.
function nearFirst(a:RenderItem,b:RenderItem){
  return a.groupOrder-b.groupOrder||a.renderOrder-b.renderOrder||
    Math.floor(a.z*.24)-Math.floor(b.z*.24)||family(a)-family(b)||a.material.id-b.material.id||
    a.materialVariant-b.materialVariant||a.z-b.z||a.id-b.id;
}

export function makeRenderer(lite: boolean, antialias = true) {
  const canvas = document.createElement('canvas');
  // The workshop resolves a jittered HDR image before presentation.
  // Multisampling the resulting full-screen quad adds no edge information.
  const context = canvas.getContext('webgl2', { alpha: false, antialias: lite && antialias, powerPreference: lite ? 'low-power' : 'high-performance' });
  if (!context) return null;
  const createRenderer=()=>{
    const renderer=new WebGLRenderer({canvas,context});
    renderer.setClearColor(0x292d22);
    renderer.toneMapping=ACESFilmicToneMapping;
    renderer.toneMappingExposure=lite?1.32:1.12;
    renderer.shadowMap.enabled=!lite;
    renderer.shadowMap.type=PCFShadowMap;
    return renderer;
  };
  let renderer=createRenderer(),lost=false;
  let multiDraw=context.getExtension('WEBGL_multi_draw');

  const halfFloat = !lite && (context.getExtension('EXT_color_buffer_float')
    || context.getExtension('EXT_color_buffer_half_float'));
  const samples = halfFloat
    ? context.getInternalformatParameter(context.RENDERBUFFER,context.RGBA16F,context.SAMPLES) as Int32Array : null;
  let workshop=false;
  const film = samples ? makeFilm(samples.includes(4) ? 4 : samples.includes(2) ? 2 : 0) : null;
  function fitFilm(){
    if(!film)return;
    const {width,height}=canvas;
    // Keep the display and history at the canvas size. Only supersampled
    // HDR frames above 1080p can use a smaller grid, never below CSS size.
    const budget=Math.sqrt((1920*1080)/(width*height));
    const scale=workshop?Math.min(1,Math.max(.72,1/renderer.getPixelRatio(),budget)):1;
    film.resize(Math.ceil(width*scale),Math.ceil(height*scale),width,height);
  }
  if (!film) canvas.classList.add('direct-light');
  let room:Scene|undefined,water:ReturnType<typeof makeWater>;
  let batches:ReturnType<typeof castingDraws>|undefined;
  let mistScene:Scene|undefined,disposeMist:(()=>void)|undefined;
  // Drop the driver's old geometry and texture listeners while its context
  // is lost. Otherwise releasing an effect later tries to delete handles
  // belonging to a different context. Keep the room and the CPU arrays.
  function onLoss(event:Event){
    event.preventDefault();
    if(lost)return;
    lost=true;
    const active=room??mistScene;
    if(active)releaseInstanceBuffers(active);
    batches?.dispose();
    batches=undefined;
    renderer.dispose();
  }
  canvas.addEventListener('webglcontextlost',onLoss);
  function ensureMist(scene:Scene) {
    if(film||mistScene===scene)return;
    disposeMist?.();
    mistScene=scene;
    disposeMist=makeMist(scene);
  }
  return {
    canvas,
    resize(width: number, height: number) {
      // Bound the two display-sized history buffers on external monitors.
      const native = window.devicePixelRatio || 1;
      const limit = Math.sqrt((lite ? 900_000 : 8_400_000) / (width * height));
      renderer.setPixelRatio(Math.min(native, lite ? 1.5 : 2, lite ? limit : Math.max(1,limit)));
      renderer.setSize(width, height, false);
      fitFilm();
    },
    prepare(scene: Scene, camera: PerspectiveCamera) {
      if(lost){
        const size=renderer.getSize(new Vector2()),dpr=renderer.getPixelRatio();
        renderer=createRenderer();
        multiDraw=context!.getExtension('WEBGL_multi_draw');
        renderer.setDrawingBufferSize(size.x,size.y,dpr);
        renderer.setOpaqueSort(water?nearFirst:null);
        lost=false;
      }
      if(workshop!==!!scene.userData.glazing){
        workshop=!!scene.userData.glazing;
        fitFilm();
      }
      ensureMist(scene);
      if(!film)combustionFor(scene)?.prepare(renderer,camera,false);
      if(film)film.prepare(renderer,scene,camera);
      else compileRoom(renderer,scene,camera);
      water?.invalidate();
    },
    draw(scene: Scene, camera: PerspectiveCamera, detail = 0) {
      combustionFor(scene)?.prewarm(renderer,film?.size);
      if (film) {
        if(room!==scene){
          batches?.dispose();
          batches=undefined;
          water?.dispose();
          room=scene;
          water=makeWater(scene);
          renderer.setOpaqueSort(water?nearFirst:null);
        }
        // A mirror, its shadow maps and the main view use exactly the
        // same pose. Update the whole hierarchy once for this frame.
        const auto=scene.matrixWorldAutoUpdate;
        if(auto)scene.updateMatrixWorld();
        scene.matrixWorldAutoUpdate=false;
        try{
          if(water&&multiDraw)batches??=castingDraws(scene);
          batches?.begin();
          water?.draw(renderer,camera,ambientVolume(scene)?.weight.value??0);
          water?.main(camera,canvas.height);
          film.draw(renderer,scene,camera,detail);
        }finally{
          scene.matrixWorldAutoUpdate=auto;
          water?.finish(renderer);
          batches?.end();
        }
      }
      else {
        ensureMist(scene);
        renderRoom(renderer,scene,camera);
      }
    },
    dispose(scene: Scene) {
      canvas.removeEventListener('webglcontextlost',onLoss);
      batches?.dispose();
      water?.dispose();
      film?.dispose();
      disposeMist?.();
      scene.environment?.dispose();
      const geometries = new Set<Mesh['geometry']>();
      const materials = new Set<Material>();
      const textures = new Set<Texture>();
      scene.traverse((object) => {
        if (object instanceof SpotLight) {
          if (object.map) textures.add(object.map);
          object.shadow.dispose();
        }
        if (!(object instanceof Mesh || object instanceof Points || object instanceof Sprite)) return;
        if (object instanceof Mesh || object instanceof Points) geometries.add(object.geometry);
        for (const material of [object.material].flat()) {
          materials.add(material);
          for (const value of Object.values(material)) {
            if (value instanceof Texture) textures.add(value);
          }
        }
      });
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
      for (const geometry of geometries) geometry.dispose();
      if(!lost){
        releaseInstanceBuffers(scene);
        renderer.dispose();
        // No owner will reuse this canvas. Release the drawing buffer and
        // Three's fallback textures now, even if the detached DOM survives
        // until the next GC. Context restoration uses onLoss, never dispose.
        renderer.forceContextLoss();
      }
      canvas.remove();
    },
  };
}
