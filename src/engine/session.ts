import { prepareIndices } from '../render/raster-geometry';
import { preparePaving } from '../workshop/material-maps';
import { makeLatheJob } from '../workshop/lathe-job';
import { makeWalk } from '../workshop/walk';
import { makeDrag } from '../workshop/drag';
import { makeInteraction } from '../workshop/interaction';
export { loadTransport } from '../render/baked-light';
export { auxiliaryReady } from '../render/auxiliary';
import { machineClock } from '../workshop/machine-clock';
import { MathUtils, PerspectiveCamera } from 'three';
import { makeRenderer } from '../render/three';
import { makeWorkshop } from '../workshop/workshop';
import { setWorkshopLens, views } from '../workshop/views';
import type { PlacardFrame, WorkSignFrame } from '../workshop/placards';
import type { WorkshopSound } from '../workshop/sound-events';

type SessionOptions = {
  lite: boolean;
  archive?: typeof import('../workshop/archive').makeArchive;
  host: HTMLElement;
  lighting?: ArrayBuffer | null;
  playIntro: boolean;
  onAvailability: (ready: boolean) => void;
  onIntro: (playing: boolean) => void;
  onDraw: (progress: number) => void;
  sound?: WorkshopSound;
  onWorkSign: (frame: WorkSignFrame | null) => void;
  onPlacards: (frames: PlacardFrame[]) => void;
};

export function createSession(options: SessionOptions) {
  const { host, onAvailability, onIntro, onDraw } = options;
  const { lite } = options;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const output = makeRenderer(lite, false);
  if (!output) return null;

  const key = new URLSearchParams(location.search).get('shift');
  const seed = key === null ? crypto.getRandomValues(new Int32Array(1))[0] : Number(key);
  const { canvas } = output;
  const camera = new PerspectiveCamera(49, 1, .035, 45);
  // The compact room generates its own 512px floor and renders directly,
  // without the large paving maps or the reflection pass's index copies.
  const paving=options.archive||lite?undefined:preparePaving();
  const stage = options.archive?.(camera,lite) ?? makeWorkshop(camera, lite, {
    clock:machineClock(seed),lighting:options.lighting,paving:paving?.tile,
  });
  const { scene, pose, placards, projectWorkSign } = stage;
  const transport = 'transport' in stage ? stage.transport : undefined;
  const sound = options.archive ? undefined : options.sound;
  scene.userData.impact = sound?.impact;
  scene.userData.debrisSound = sound?.debris;
  const drag=options.archive?null:makeDrag(scene,camera,canvas,lite,sound);
  const indices=options.archive||lite?undefined:prepareIndices(scene);
  try {
    output.prepare(scene, camera);
  } catch (error) {
    paving?.stop();
    indices?.stop();
    drag?.dispose();
    transport?.dispose();
    output.dispose(scene);
    throw error;
  }
  const walk=drag?makeWalk(scene,camera,canvas,drag,sound):null;
  const job=walk&&drag?makeLatheJob(scene,camera,canvas,walk.actions,drag,sound):null;
  const observer = new ResizeObserver(requestFrame);
  const root=document.documentElement;
  if (!options.archive) root.dataset.lighting = transport ? 'baked' : 'direct';
  const introDuration = 3200;
  let progress = 0, destination = 0;
  let awaitingEntry = options.playIntro;
  let introElapsed = options.playIntro ? 0 : introDuration;
  let driveTime = 0;
  let frame = 0;
  let previousTime: number | undefined;
  let lost = false;
  let disposed = false;
  let ready = false;
  let preparing = !options.archive;
  let lastProgress = -1;
  let previousWidth = 0;
  let previousHeight = 0;
  let previousDpr = 0;
  let introChanged = false;
  let targetX = 0, targetY = 0, lookX = 0, lookY = 0;
  const interaction=!options.archive ? makeInteraction(scene) : null;
  let aim=false;
  let detail = 0, inspecting = false;
  function onType(event:PointerEvent){
    return (event.target as Element)?.closest?.('.scene-copy[data-relief],.work-sign[data-relief]');
  }
  function steady(){
    aim=false;
    targetX=lookX;targetY=lookY;
  }
  function press(event:PointerEvent){
    if(onType(event))steady();
  }
  function look(event: PointerEvent) {
    aim=false;
    if (walk?.active() || job?.active() || event.pointerType !== 'mouse' || event.buttons) return;
    if(onType(event)){steady();return}
    if ((event.target as Element)?.closest?.('a,button,.scene-copy,.work-sign,.route')) return;
    aim=true;
    targetX = 2*event.clientX/window.innerWidth-1;
    targetY = 1-2*event.clientY/window.innerHeight;
  }
  function centre() { aim=false; targetX = targetY = 0; }
  function damp(current: number, target: number, delta: number) {
    return Math.abs(target-current)<.0005 ? target : MathUtils.damp(current,target,6,delta);
  }

  function requestFrame() {
    if (!frame && !preparing && !lost && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function cancelFrame() {
    cancelAnimationFrame(frame);
    frame = 0;
    previousTime = undefined;
  }

  function draw(now: number) {
    frame = 0;
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const resized = width !== previousWidth || height !== previousHeight || devicePixelRatio !== previousDpr;
    if (resized) {
      previousWidth = width;
      previousHeight = height;
      previousDpr = devicePixelRatio;
      setWorkshopLens(camera,width,height);
      placards.layout(camera, width, height);
      output!.resize(width, height);
    }
    const delta = previousTime === undefined ? 0 : Math.min(now - previousTime, 80);
    previousTime = now;
    driveTime += delta / 1000;
    const wasPlaying = introElapsed < introDuration;
    if (!awaitingEntry) introElapsed = Math.min(introElapsed + delta, introDuration);
    const intro = introElapsed / introDuration;
    // Ease wheel detents while retaining the native scroll position as the sole destination.
    progress = reduced.matches||Math.abs(progress-destination)<.00025 ? destination
      : MathUtils.damp(progress,destination,options.archive?18:12.5,delta/1000);
    const oldX = lookX, oldY = lookY, oldDetail = detail;
    if(reduced.matches)lookX=lookY=0;
    else if(!drag?.active()){
      lookX = damp(lookX,targetX,delta/1000);
      lookY = damp(lookY,targetY,delta/1000);
    }
    detail = reduced.matches?Number(inspecting):MathUtils.clamp(detail + (inspecting ? 1 : -1)*delta/1320,0,1);
    const moved = oldX !== lookX || oldY !== lookY || oldDetail !== detail;
    const freeBefore=walk?.active()||walk?.transition()||job?.open();
    job?.update(delta/1000,intro===1&&progress>8.994&&destination>8.994);
    walk?.update(delta/1000,intro===1&&progress>8.994&&destination>8.994);
    if(freeBefore||walk?.active()||scene.userData.walking)introChanged=true;
    pose(progress, intro, driveTime, false, lookX, lookY, detail);
    walk?.apply();
    job?.apply();
    if(drag){
      const parked=ready && intro===1 && Math.abs(progress-Math.round(progress))<.075 &&
        Math.abs(destination-progress)<.012 && (detail===1||detail===0);
      drag.tick(delta/1000,parked&&!job?.transition()&&!walk?.transition()&&!walk?.looking());
      if(scene.userData.ruined){
        walk?.stop();
        job?.exit();
      }
    }
    if(interaction){
      const hit=interaction.step(camera,walk?.active()?scene.userData.walkFocus:progress,delta/1000,aim&&!walk?.active()&&intro===1?targetX:undefined,targetY);
      if(hit && canvas.dataset.hover!==hit)canvas.dataset.hover=hit;
      else if(!hit && canvas.dataset.hover)delete canvas.dataset.hover;
    }
    let placements: PlacardFrame[] | undefined;
    if (moved || resized || wasPlaying || !ready || progress !== lastProgress || introChanged) {
      placements = placards.project(camera, width, height);
      introChanged = false;
    }
    output!.draw(scene, camera, detail);
    sound?.frame(scene,camera,progress,delta/1000);
    if (!ready) {
      ready = true;
      onAvailability(true);
    }
    if (placements) {
      options.onPlacards(placements);
      options.onWorkSign(projectWorkSign(progress, width, height, detail));
    }
    if (wasPlaying && introElapsed === introDuration) onIntro(false);
    if (progress !== lastProgress) {
      lastProgress = progress;
      onDraw(progress);
    }
    requestFrame();
  }

  function skipIntro() {
    if (introElapsed === introDuration) return;
    awaitingEntry = false;
    introElapsed = introDuration;
    introChanged = true;
    onIntro(false);
    requestFrame();
  }

  function contextLost(event: Event) {
    event.preventDefault();
    drag?.cancel();
    walk?.stop();
    job?.exit();
    lost = true;
    ready = false;
    cancelFrame();
    skipIntro();
    onAvailability(false);
  }

  function contextRestored() {
    output!.prepare(scene,camera);
    lost = false;
    requestFrame();
  }

  function visibilityChanged() {
    if (document.hidden) cancelFrame();
    else requestFrame();
  }

  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', contextRestored);
  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('resize', requestFrame);
  window.addEventListener('pointermove',look);
  window.addEventListener('pointerdown',press);
  window.addEventListener('blur',centre);
  document.documentElement.addEventListener('pointerleave',centre);
  host.append(canvas);
  observer.observe(host);
  if (!awaitingEntry) onIntro(false);
  // The loader keeps its own canvas. Never display partial textures or
  // replace geometry buffers under an already interactive camera.
  if(preparing)void Promise.all([paving?.ready,indices?.ready]).then(()=>{
    preparing=false;
    requestFrame();
  });
  else requestFrame();

  return {
    inspect(open: boolean) {
      drag?.cancel();
      inspecting = open;
      centre();
      requestFrame();
    },
    seek(value: number) {
      if(Math.round(destination)!==Math.round(value))drag?.cancel();
      destination = MathUtils.clamp(value,0,views.length-1);
      // Direct links jump to their station. An adjacent wheel gesture eases
      // through the last detent even when native scroll has already stopped.
      if (!ready || Math.abs(destination-progress)>(options.archive?.8:1.12) ||
          (options.archive && Number.isInteger(destination))) progress=destination;
      if (destination > .015) skipIntro();
      requestFrame();
    },
    beginIntro(){
      if (!awaitingEntry) return;
      awaitingEntry=false;
      previousTime=undefined;
      onIntro(true);
      requestFrame();
    },
    skipIntro,
    dispose() {
      disposed = true;
      paving?.stop();
      indices?.stop();
      cancelFrame();
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('resize', requestFrame);
      window.removeEventListener('pointermove',look);
      window.removeEventListener('pointerdown',press);
      window.removeEventListener('blur',centre);
      document.documentElement.removeEventListener('pointerleave',centre);
      job?.dispose();
      walk?.dispose();
      drag?.dispose();
      delete root.dataset.lighting;
      transport?.dispose();
      output!.dispose(scene);
    },
  };
}
