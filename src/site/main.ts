import { placardControls } from './placard-controls';
import { installLettering } from './lettering';
import { askForGlasses, windClock } from './winding';
import { onLanguageChange, setupLanguage, words } from './language';
import { followLocalBuild } from './preview';
import { startupGuard, useCompactRenderer } from './graphics';
import type { createSession as CreateSession } from '../engine/session';
import { loadTransport } from '../render/transport-file';
import { alignAnchor, connectScroll } from './scroll';
import { createWorkshopSound } from './workshop-sound';

const root = document.documentElement;
const screen = document.querySelector<HTMLElement>('#screen')!;
const scenes = [...document.querySelectorAll<HTMLElement>('.scene')];
const copies = scenes.map((scene) => scene.querySelector<HTMLElement>('.scene-copy')!);
const controls = copies.map(placardControls);
const workSign = document.querySelector<HTMLElement>('.work-sign')!;
let visiblePlacards = new Set<number>();
const skip = document.querySelector<HTMLAnchorElement>('.skip-intro')!;
const audioTools = document.querySelector<HTMLElement>('.audio-tools')!;
const audioSwitch = audioTools.querySelector('button')!;
const audioLevel = audioTools.querySelector('input')!;
const sound = createWorkshopSound();
let drawnPosition = 0;
const inspect = document.querySelector<HTMLButtonElement>('.inspect-bench')!;
const returnButton = document.querySelector<HTMLButtonElement>('.return-bench')!;
const route = document.querySelector<HTMLElement>('.route')!;
const stops = scenes.map((scene,i) => {
  const link = document.createElement('a');
  link.tabIndex = i === 0 ? 0 : -1;
  link.href = '#' + scene.id;
  link.addEventListener('click',event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!returnButton.hidden) inspectBench(false);
    if (Math.abs(i-drawnPosition)>1.05) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null,'',link.hash);
    scene.scrollIntoView({block:'start',behavior:reduceMotion.matches?'instant':'smooth'});
  });
  route.append(link);
  return link;
});
route.addEventListener('keydown',event => {
  const index=stops.indexOf(document.activeElement as HTMLAnchorElement);
  if (index < 0 || !['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const next=event.key==='Home' ? 0 : event.key==='End' ? stops.length-1
    : Math.min(stops.length-1,Math.max(0,index+(event.key==='ArrowDown'?1:-1)));
  stops[next].focus({preventScroll:true});
});
function inspectBench(open: boolean) {
  session?.inspect(open);
  returnButton.hidden = !open;
  if (open) returnButton.focus({preventScroll:true});
  else if (document.activeElement === returnButton) document.getElementById('work')?.focus({preventScroll:true});
}
inspect.addEventListener('click',()=>inspectBench(true));
returnButton.addEventListener('click',()=>inspectBench(false));
function escapeBench(event: KeyboardEvent) {
  if (event.key === 'Escape' && !returnButton.hidden) inspectBench(false);
}
window.addEventListener('keydown',escapeBench);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const query = new URLSearchParams(location.search);
// Select before importing the scene or starting the light-volume download.
const lite=useCompactRenderer();
root.toggleAttribute('data-mobile',lite);
// Keep the screen offset outside the perspective matrix. Mobile WebKit
// otherwise paints the inscription above the enamel on angled signs.
function placeCopy(panel:HTMLElement,property:string,transform:string){
  if(lite && !archiveMode){
    const matrix=new DOMMatrix(transform);
    const {m41:x,m42:y}=matrix;
    panel.style.setProperty('--face-x',x+'px');
    panel.style.setProperty('--face-y',y+'px');
    transform=new DOMMatrix().translate(-x,-y).multiply(matrix).toString();
  }
  panel.style.setProperty(property,transform);
}
const startup=lite?startupGuard():undefined;
const stillsOnly = startup?.interrupted || query.get('graphics') === 'off';
const stills = document.querySelectorAll<HTMLSourceElement>('.still source');
function showStills(visible:boolean) {
  for (const source of stills) source.media = visible ? 'not all' : 'all';
}
const archiveMode = query.get('scene')==='archive';
if(!archiveMode)followLocalBuild();
if(archiveMode) {
  root.dataset.scene='archive';
  if(query.get('layout')!=='classic') root.dataset.exhibits='true';
  const label=document.createElement('a');
  label.className='archive-label';
  label.href='#about';
  label.textContent='LBG';
  document.body.prepend(label);
  copies.forEach((copy,i)=>copy.dataset.folio=String(i+1).padStart(2,'0')+'  /  10');
  const summary=document.createElement('p');
  summary.className='intro archive-case';
  summary.textContent='lbg.ru — интерактивный сайт нашей команды. Проект в разработке.';
  copies[5].append(summary);
}
const language=setupLanguage(scenes,stops);
const lettering=archiveMode||stillsOnly?undefined:installLettering(copies,workSign,lite);
const disposeType=onLanguageChange(()=>lettering?.fit());
let session: ReturnType<typeof CreateSession> = null;
let pendingLight:AbortController|undefined;
let generation = 0;
let pauseForHistory = 0;
const scroll = connectScroll(scenes, (progress) => session?.seek(progress));

let loader:ReturnType<typeof windClock>|undefined;
let enter:HTMLButtonElement|undefined;
function setProfile(ready:boolean){
  root.dataset.profile=ready?'full':'static';
  language.refresh();
  showStills(!ready);
}
function stop() {
  startup?.clear();
  pendingLight?.abort();
  pendingLight=undefined;
  loader?.remove();
  enter?.remove();
  inspectBench(false);
  inspect.hidden = true;
  session?.dispose();
  session = null;
  setProfile(false);
  delete root.dataset.layout;
  delete workSign.dataset.projected;
  skip.hidden = true;
  audioTools.hidden = true;
  sound.available(false);
  delete root.dataset.intro;
}

async function start() {
  const id = ++generation;
  pendingLight?.abort();
  pendingLight=undefined;
  if (stillsOnly) {
    stop();
    alignAnchor();
    scroll.sync();
    return;
  }

  showStills(false);
  if(!archiveMode&&!reduceMotion.matches){
    loader?.remove();
    loader=windClock();
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    if(id!==generation)return;
  }
  try {
    if(!archiveMode&&!lite)pendingLight=new AbortController();
    const [{createSession, auxiliaryReady}, lighting] = await Promise.all([
      import('../engine/session'),
      pendingLight ? loadTransport(pendingLight.signal) : null,
    ]);
    const archive = archiveMode ? (await import('../workshop/archive')).makeArchive : undefined;
    if (!archiveMode&&!lite) await auxiliaryReady;
    if (id !== generation) return;
    pendingLight=undefined;
    const entry = !location.hash || location.hash === '#about';
    const playIntro = !reduceMotion.matches && !archiveMode && entry && query.get('intro') !== '0'
      && (location.hash === '#about' || window.scrollY < 2 || query.get('intro') === '1');
    startup?.arm();
    session = createSession({
      host: screen, archive, lighting, sound, lite,
      playIntro,
      onAvailability(ready) {
        loader?.remove();
        if(ready && playIntro && !root.dataset.intro){
          root.dataset.intro='waiting';
          enter=askForGlasses(()=>session?.beginIntro());
        }
        setProfile(ready);
        inspect.hidden = !ready || archiveMode;
        if (!ready) inspectBench(false);
        audioTools.hidden = archiveMode || !ready || !('AudioContext' in window);
        sound.available(!audioTools.hidden);
        if(ready)lettering?.fit();
      },
      onIntro(playing) {
        if(playing)startup?.arm();
        enter?.remove();
        root.dataset.intro = playing ? 'playing' : 'complete';
        if (!playing && document.activeElement === skip) {
          document.querySelector<HTMLElement>('#about')?.focus({ preventScroll: true });
        }
        skip.hidden = !playing;
      },
      onDraw(position) {
        screen.dataset.progress = position.toFixed(5);
        if (Math.abs(position-5)>.02 && !returnButton.hidden) inspectBench(false);
        if (Math.round(position)!==Math.round(drawnPosition) || !route.querySelector('[aria-current]')) {
          stops.forEach((link,i) => {
            link.tabIndex = i === Math.round(position) ? 0 : -1;
            if (i === Math.round(position)) link.setAttribute('aria-current','step');
            else link.removeAttribute('aria-current');
          });
        }
        drawnPosition = position;
      },
      onWorkSign(frame) {
        if (!frame) {
          delete workSign.dataset.projected;
          return;
        }
        placeCopy(workSign,'--sign-transform',frame.transform);
        workSign.style.setProperty('--sign-opacity', String(frame.opacity));
        lettering?.light(copies.length,frame.sight,frame.lamp);
        workSign.dataset.projected = frame.opacity===1?'active':'moving';
      },
      onPlacards(frames) {
        const next = new Set(frames.map(({ index }) => index));
        for (const index of visiblePlacards) {
          if (!next.has(index)) delete copies[index].dataset.placard;
        }
        for (const { index, transform, opacity, interactive, sight, layout } of frames) {
          const content = copies[index];
          content.dataset.placard = interactive ? 'active' : 'moving';
          placeCopy(content,'--placard-transform',transform);
          lettering?.light(index,sight);
          if(layout)controls[index](transform,layout);
          content.style.setProperty('--placard-opacity', String(opacity));
        }
        visiblePlacards = next;
      },
    });
    if (session) {
      root.dataset.layout = 'live';
      alignAnchor();
      scroll.sync();
    } else stop();
  } catch (error) {
    if(id!==generation)return;
    stop();
    console.warn('Не удалось запустить мастерскую LBG', error);
  }
}

function navigate() {
  session?.skipIntro();
  cancelAnimationFrame(pauseForHistory);
  pauseForHistory = requestAnimationFrame(() => {
    alignAnchor();
    scroll.sync();
  });
}

window.addEventListener('hashchange', navigate);
document.querySelector('.workshop')?.addEventListener('focusin', (event) => {
  if (!session || root.dataset.profile === 'static' || !(event.target instanceof Element)) return;
  const panel = event.target.closest<HTMLElement>('.scene-copy');
  if (panel && panel.dataset.placard !== 'active') {
    session.skipIntro();
    event.target.closest('.scene')?.scrollIntoView({ block: 'start' });
    scroll.sync();
  }
});
skip.addEventListener('click', (event) => {
  event.preventDefault();
  session?.skipIntro();
});
function audioLabels() {
  const active = audioSwitch.getAttribute('aria-pressed')==='true';
  const zero = active && audioLevel.valueAsNumber===0;
  const level = zero ? words(' · громкость 0%',' · volume 0%') : '';
  audioSwitch.toggleAttribute('data-zero',zero);
  audioSwitch.title = (active ? words('Выключить звук','Mute') : words('Включить звук','Enable sound')) + level;
  audioSwitch.setAttribute('aria-label',words('Звук мастерской','Workshop sound')+level);
  audioLevel.setAttribute('aria-label',words('Громкость мастерской','Workshop volume'));
  audioLevel.setAttribute('aria-valuetext',audioLevel.value+'%');
}
const disposeAudioLabels = onLanguageChange(audioLabels);
async function toggleSound() {
  if (audioSwitch.disabled) return;
  audioSwitch.disabled = true;
  try {
    const active = await sound.toggle();
    audioSwitch.setAttribute('aria-pressed',String(active));
    audioLabels();
  } finally {
    audioSwitch.disabled = false;
  }
}
audioSwitch.addEventListener('click', toggleSound);
function adjustVolume(){
  sound.volume(audioLevel.valueAsNumber/100);
  audioLabels();
}
audioLevel.addEventListener('input',adjustVolume);
// Keep live WebGL and audio state when preferences change or when the
// browser caches the page for Back. Release it on a real navigation.
function motionChanged(){if(reduceMotion.matches)session?.skipIntro();}
function leavePage(event:PageTransitionEvent){
  startup?.clear();
  if(event.persisted)return;
  ++generation;
  stop();
  sound.dispose();
}
window.addEventListener('pagehide',leavePage);
reduceMotion.addEventListener('change',motionChanged);
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    ++generation;
    window.removeEventListener('pagehide',leavePage);
    reduceMotion.removeEventListener('change',motionChanged);
    stop();
    cancelAnimationFrame(pauseForHistory);
    window.removeEventListener('hashchange', navigate);
    window.removeEventListener('keydown',escapeBench);
    route.replaceChildren();
    language.dispose();
    disposeType();
    lettering?.dispose();
    disposeAudioLabels();
    audioSwitch.removeEventListener('click',toggleSound);
    audioLevel.removeEventListener('input',adjustVolume);
    scroll.dispose();
    sound.dispose();
  });
}
void start();
