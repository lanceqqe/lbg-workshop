import { handLabel, handModes } from './station-hand';
import { pipeClearance } from './steam-main';
import { panelAngle } from './interlock';
import { Euler, MathUtils, Quaternion, Vector2, Vector3, type PerspectiveCamera, type Scene } from 'three';
import { onLanguageChange, words } from '../site/language';
import { overInterface } from './drag';
import { stairBearings } from './tower';
import { entryStand, floorAt, radial, returnLine, terraces, towerCenter, views, walkEntrance } from './views';
import { worktops } from './stations';
import type { WorkshopSound } from './sound-events';

const up=new Vector3(0,1,0);
const wall=11.77;
const obstacles=views.map((view,i)=>{
  const [w,d]=worktops[i];
  return {a:view.stationBearing,r:view.platform.distanceTo(new Vector3(0,view.platform.y,towerCenter.z)),
    x:i===5?-.18:0,z:i===5?.025:i===7?d/2-.404:.436-d/2,w:w/2+(i===5?.344:.164),d:d/2+.174};
});
obstacles.push({a:entryStand.bearing,r:entryStand.radius,x:0,z:0,w:1.04,d:.513});
// These protrude beyond the main plinths at eye level. Keep the gaps
// between the three pairs of glass risers open for the low steam runs.
for(let i=0;i<3;i++){
  const a=Math.PI*(2*i+1)/3;
  obstacles.push({a,r:2.24,x:0,z:0,w:.407,d:.23});
  for(const x of [-.31,.31])obstacles.push({a,r:2.5,x,z:0,w:.273,d:.26});
}
// The sidereal movement sits on a separate 726 × 820 mm table wing.
const clockBed=obstacles[5];
obstacles.push({a:clockBed.a,r:clockBed.r,x:-1.713,z:.157,w:.363+.164,d:.41+.174});
// On the raised assay tray the loupe is just below the eye at the
// bottom of a stride. Include the tray all the way to its front lip.
const assayBed=obstacles[1];
obstacles.push({a:assayBed.a,r:assayBed.r,x:-.941,z:.436+.247,w:.307+.164,d:.247+.174});
for(const [i,degrees] of [32,55,78,101,124,166,191,215,42,69,98,125,55,83,112,164].entries()){
  const pump=i>=12;
  obstacles.push({a:degrees*Math.PI/180,r:i<8?10.99:pump?8.10:8.19,x:0,z:-.138,w:pump?.74:i<8?1.31:1.142,d:pump?.55:.438});
  // The gallery pumps face inward. Their outboard glass feed and clips
  // lie past the left edge of the iron base.
  if(pump)obstacles.push({a:degrees*Math.PI/180,r:8.10,x:.817,z:-.12,w:.257,d:.31});
}
function stairDistance(a:number,i:number){
  let nearest=Infinity;
  for(const entry of stairBearings[i])nearest=Math.min(nearest,Math.abs(Math.atan2(Math.sin(a-entry),Math.cos(a-entry))));
  return nearest;
}
// Position relative to the axis of the tower. Sample the real three risers
// on each flight, smoothing just the height of the eye between footfalls.
export function walkingFloor(x:number,z:number){
  const r=Math.hypot(x,z),a=Math.atan2(x,z);
  if(r>wall||r<1.967)return NaN;
  if(r>11.36&&Math.cos(a-panelAngle)>.9978)return NaN;
  // Keep the eye clear of the governor's glass cylinder and its two stays.
  const receiver=a-returnLine.bearing;
  if(r*Math.cos(receiver)<returnLine.radius+.371&&r*Math.cos(receiver)>1.65&&Math.abs(r*Math.sin(receiver))<.344)return NaN;
  for(const bed of obstacles){
    const c=Math.cos(bed.a),s=Math.sin(bed.a);
    const dx=Math.abs(x*c-z*s-bed.x)-bed.w,dz=Math.abs(z*c+x*s-bed.r-bed.z)-bed.d;
    if(dx<0&&dz<0&&Math.hypot(Math.max(0,dx+.14),Math.max(0,dz+.14))<.14)return NaN;
  }
  for(const bearing of [0,Math.PI*2/3,Math.PI*4/3]){
    const x1=x*Math.cos(bearing)-z*Math.sin(bearing),z1=x*Math.sin(bearing)+z*Math.cos(bearing);
    if(Math.abs(x1)<1.86&&z1>.04&&z1<1.805)return NaN;
  }
  for(let i=1;i<terraces.length;i++){
    const edge=terraces[i].inner;
    const h=r-edge;
    if(h< -1.32||h>.32)continue;
    const across=stairDistance(a,i)*(edge-.54);
    if(across>.63){
      // Only the two upper flights have a balustrade. On the open first
      // landing the brass lip extends 55 mm inward (tower.ts), leaving
      // 85 mm under the camera. The full riser remains impassable.
      const edgeClearance=i===1?.085-.055:.302;
      if((h>-.145&&h<edgeClearance)||(h> -1.17&&h<-.13&&across<.87))return NaN;
      continue;
    }
    const below=terraces[i-1].floor;
    const height=terraces[i].floor-below;
    return below+height*MathUtils.clamp((h+1.23)/1.16,0,1);
  }
  return floorAt(r);
}
export function makeWalk(scene:Scene,camera:PerspectiveCamera,canvas:HTMLCanvasElement,
  drag:{active:()=>boolean;cancel:()=>void;dock:HTMLElement},sound?:WorkshopSound){
  const html=document.documentElement;
  const clear=pipeClearance(scene);
  const actions=document.createElement('div');
  actions.className='end-actions';
  const enter=document.createElement('button');
  enter.type='button';enter.className='explore';
  actions.append(enter);actions.hidden=true;
  const ui=document.createElement('div');
  ui.className='walk-controls';ui.hidden=true;
  const exit=document.createElement('button');
  exit.type='button';exit.className='leave-walk';
  const visit=document.createElement('button');
  visit.type='button';visit.className='visit-panel';
  const guide=document.createElement('span');
  guide.className='walk-guide';
  const pad=document.createElement('div');
  pad.className='walk-pad';
  const hand=document.createElement('div');
  hand.className='walk-hand';
  const veil=document.createElement('div');
  veil.className='walk-return';veil.hidden=true;
  const links=document.createElement('div');
  links.className='walk-links';links.append(exit,visit);
  ui.append(links,guide,pad,hand);
  drag.dock.append(actions);
  document.body.append(ui,veil);
  const position=new Vector3(),home=new Vector3(),forward=new Vector3(),right=new Vector3(),direction=new Vector3();
  const foot=new Vector3();
  const orientation=new Quaternion(),euler=new Euler(0,0,0,'YXZ');
  const speeds=new Vector2(),held=new Set<string>();
  const abort=new AbortController(),events={signal:abort.signal};
  // A held arrow should keep moving even when the browser requests a menu.
  pad.addEventListener('contextmenu',event=>event.preventDefault(),events);
  const moveKeys=['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'];
  const arrows=['↑','↓','←','→'];
  const modes=handModes;
  function choose(mode:typeof modes[number]){
    scene.userData.touchMode=mode;
    for(let i=0;i<modeButtons.length;i++)modeButtons[i].setAttribute('aria-pressed',String(modes[i]===mode));
  }
  const modeButtons=modes.map(mode=>{
    const b=document.createElement('button');
    b.type='button';
    b.addEventListener('click',()=>choose(mode),events);
    hand.append(b);
    return b;
  });
  const buttons=arrows.map((sign,i)=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=sign;
    button.addEventListener('pointerdown',e=>{
      e.preventDefault();button.setPointerCapture(e.pointerId);held.add(moveKeys[i]);
    },events);
    const stop=()=>held.delete(moveKeys[i]);
    button.addEventListener('lostpointercapture',stop,events);
    button.addEventListener('pointercancel',stop,events);
    button.addEventListener('pointerup',stop,events);
    pad.append(button);
    return button;
  });
  const unlabel=onLanguageChange(()=>{
    enter.textContent=words('Исследовать','Explore');
    visit.textContent=words('К щитку','Wall panel');
    visit.title=words('Подойти к стене на верхней галерее','Walk up to the panel on the upper gallery');
    exit.textContent=words('← К верстаку','← Back to bench');
    guide.textContent=words('WASD — шаг · ПКМ — взгляд · ЛКМ — детали · Esc — выход',
      'WASD to walk · Right drag to look · Left drag to interact · Esc to leave');
    modeButtons.forEach((b,i)=>b.textContent=handLabel(modes[i]));
    buttons.forEach((b,i)=>b.setAttribute('aria-label',words(['Вперёд','Назад','Влево','Вправо'][i],
      ['Forward','Back','Left','Right'][i])));
  });
  let active=false,blend=0,pitch=0,yaw=0,lookId=-1,fromX=0,fromY=0,stride=0,eye=0,scroll=0;
  let crossing=0;
  let zone=9,selected=9,lit=1,fade=false,footfall=0;
  function reset(){
    held.clear();speeds.setScalar(0);lookId=-1;scroll=0;
    delete html.dataset.looking;
  }
  function stop(){
    if(!active)return;
    active=false;crossing=0;reset();drag.cancel();
    delete scene.userData.touchMode;
    delete html.dataset.walk;
    ui.hidden=true;
    actions.hidden=false;
    enter.focus({preventScroll:true});
    // Across the room a straight camera tween would cut through the
    // machinery. Hide that jump inside a short fade to the dark workshop.
    fade=!scene.userData.ruined&&blend===1&&(position.distanceToSquared(home)>1.16||orientation.angleTo(homeRotation)>1.42);
    veil.hidden=!fade;
  }
  const homeRotation=new Quaternion();
  function start(){
    if(active||actions.hidden||blend>0)return;
    drag.cancel();
    home.copy(camera.position);
    walkEntrance(position.copy(home));
    homeRotation.copy(camera.quaternion);
    choose('look');
    camera.getWorldDirection(direction);
    pitch=Math.asin(direction.y);
    yaw=Math.atan2(-direction.x,-direction.z);
    active=true;
    eye=position.y;
    stride=footfall=0;zone=selected=9;lit=1;
    html.dataset.walk='true';
    actions.hidden=true;ui.hidden=false;
    exit.focus({preventScroll:true});
  }
  visit.addEventListener('click',()=>{
    if(!active||crossing||scene.userData.cascade||scene.userData.ruined)return;
    reset();drag.cancel();choose('look');
    crossing=.48;veil.hidden=false;veil.style.opacity='0';
  },events);
  enter.addEventListener('click',start,events);
  exit.addEventListener('click',stop,events);
  const editing=(target:EventTarget|null)=>target instanceof HTMLElement&&
    (target.isContentEditable||target.matches('input,select,textarea'));
  window.addEventListener('focusin',e=>{
    if(active&&editing(e.target))held.clear();
  },events);
  window.addEventListener('keydown',e=>{
    if(scene.userData.cascade||scene.userData.ruined||!active||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.key==='Escape'){e.preventDefault();stop();return;}
    if(e.defaultPrevented||editing(e.target)||e.repeat&&!held.has(e.code))return;
    if(moveKeys.includes(e.code)){held.add(e.code);e.preventDefault();}
  },events);
  // A movement key can be released after focus has moved to a form field.
  window.addEventListener('keyup',e=>held.delete(e.code),events);
  window.addEventListener('blur',reset,events);
  window.addEventListener('orientationchange',reset,events);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()},events);
  window.addEventListener('contextmenu',e=>{if(active&&!overInterface(e))e.preventDefault()},events);
  window.addEventListener('pointerdown',e=>{
    if(scene.userData.cascade||scene.userData.ruined||!active||drag.active()||overInterface(e)||lookId!==-1||![0,2].includes(e.button))return;
    lookId=e.pointerId;fromX=e.clientX;fromY=e.clientY;
    (e.target as Element).setPointerCapture(e.pointerId);
    html.dataset.looking='true';
    e.preventDefault();
  },events);
  window.addEventListener('pointermove',e=>{
    if(!active||lookId!==e.pointerId)return;
    const gain=e.pointerType==='touch'?.0063:.0041;
    yaw-=(e.clientX-fromX)*gain;
    pitch=MathUtils.clamp(pitch-(e.clientY-fromY)*gain,-1.34,1.39);
    fromX=e.clientX;fromY=e.clientY;
  },events);
  function release(e:PointerEvent){if(e.pointerId===lookId){lookId=-1;delete html.dataset.looking;}}
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)window.addEventListener(type,release,events);
  window.addEventListener('wheel',e=>{
    if(scene.userData.cascade||scene.userData.ruined||!active||e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    scroll=MathUtils.clamp(scroll-e.deltaY*.008,-1.8,1.8);
  },{...events,passive:false});
  const down=(key:string)=>held.has(key)?1:0;
  function update(dt:number,atEnd:boolean){
    if(scene.userData.ruined||scene.userData.cascade)return;
    if(active&&!atEnd)stop();
    const hidden=active||!atEnd||!!scene.userData.crafting;
    if(actions.hidden!==hidden)actions.hidden=hidden;
    const was=blend;
    blend=MathUtils.clamp(blend+(active?1:-1)*dt*(fade?2.16:2.7),0,1);
    if(fade){
      veil.style.opacity=String(MathUtils.smoothstep(Math.min(blend,1-blend),0,.365));
      if(blend===0){fade=false;veil.hidden=true;}
    }
    if(blend===0&&was>0){
      camera.updateProjectionMatrix();
      delete canvas.dataset.visit;
    }
    if(blend>0||was>0){
      scene.userData.walking=fade?blend>.5:blend>0;
      scene.userData.walkFocus=zone;
      scene.userData.walkLight=lit;
    }
    if(!active)return;
    if(crossing>0){
      const was=crossing;
      crossing=Math.max(0,crossing-dt);
      veil.style.opacity=String(MathUtils.smoothstep(Math.min(crossing,.48-crossing),0,.185));
      if(was>.24&&crossing<=.24){
        eye=1.92+1.621;
        const radius=camera.aspect<.68?10.09:10.72;
        position.copy(radial(panelAngle,radius,eye));
        pitch=-Math.atan2(eye-3.376,11.83-radius);
        yaw=panelAngle+Math.PI;
        orientation.setFromEuler(euler.set(pitch,yaw,0,'YXZ'));
        stride=footfall=0;
      }
      if(!crossing)veil.hidden=true;
      return;
    }
    if(drag.active()){speeds.setScalar(0);scroll=0;return;}
    const high=held.has('ShiftLeft')||held.has('ShiftRight');
    const pace=high?3.48:1.85;
    const lateral=down('KeyD')-down('KeyA');
    const advance=down('KeyW')-down('KeyS')+down('ArrowUp')-down('ArrowDown')+scroll;
    yaw+=(down('ArrowLeft')-down('ArrowRight'))*dt*1.79;
    scroll=MathUtils.damp(scroll,0,9,dt);
    const norm=pace/Math.max(1,Math.hypot(lateral,advance));
    speeds.x=MathUtils.damp(speeds.x,lateral*norm,14,dt);
    speeds.y=MathUtils.damp(speeds.y,advance*norm,14,dt);
    forward.set(-Math.sin(yaw),0,-Math.cos(yaw));
    right.crossVectors(forward,up);
    direction.copy(forward).multiplyScalar(speeds.y*dt).addScaledVector(right,speeds.x*dt);
    const count=Math.max(1,Math.ceil(direction.length()/.047));
    const dx=direction.x/count,dz=direction.z/count;
    let floor=eye-1.621;
    for(let i=0;i<count;i++){
      const move=(ax:number,az:number)=>{
        const x=position.x+ax,z=position.z+az;
        const height=walkingFloor(x,z-towerCenter.z);
        if(!Number.isFinite(height)||Math.abs(floor-height)>.24||!clear(x,height,z))return false;
        position.x=x;position.z=z;floor=height;
        stride+=Math.hypot(ax,az);
        return true;
      };
      if(!move(dx,dz)){move(dx,0);move(0,dz);}
    }
    eye=MathUtils.damp(eye,floor+1.621,18,dt);
    const step=Math.floor((stride+.42)/.69);
    if(step>footfall){
      footfall=step;
      foot.copy(position).addScaledVector(right,step%2?.103:-.103).setY(floor);
      sound?.step(foot,step%2===0,speeds.length());
      scene.userData.splash?.(foot);
    }
    position.y=eye+.013*Math.sin(stride*8.15)*Math.min(1,speeds.length());
    orientation.setFromEuler(euler.set(pitch,yaw,0,'YXZ'));
    let best=4.26;
    for(const [i,view] of views.entries()){
      direction.subVectors(view.target,position);
      const distance=direction.length(),dot=direction.normalize().dot(forward);
      const score=distance+Math.max(0,.84-dot)*2.1;
      if(dot>.24&&score<best){best=score;selected=i;}
    }
    lit=MathUtils.clamp(lit+(zone===selected&&best<4.26?1:-1)*dt*4.25,0,1);
    if(lit===0)zone=selected;
    const zoneName=String(zone+1);
    if(canvas.dataset.visit!==zoneName)canvas.dataset.visit=zoneName;
  }
  function apply(){
    if(blend===0||scene.userData.ruined)return;
    const k=fade?(blend>.5?1:0):MathUtils.smootherstep(blend,0,1);
    camera.position.lerp(position,k);
    camera.quaternion.slerp(orientation,k);
    camera.updateProjectionMatrix();
    const matrix=camera.projectionMatrix.elements;
    matrix[8]*=1-k;
    const field=MathUtils.lerp(72,62,MathUtils.smoothstep(camera.aspect,.82,1.18));
    const zoom=MathUtils.lerp(1,Math.tan(camera.fov*Math.PI/360)/Math.tan(field*Math.PI/360),k);
    matrix[0]*=zoom;matrix[5]*=zoom;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
  }
  return {actions,update,apply,active:()=>active,transition:()=>crossing>0||blend>0&&blend<1,looking:()=>lookId!==-1,stop,
    dispose(){
      stop();reset();unlabel();abort.abort();actions.remove();ui.remove();veil.remove();delete html.dataset.walk;
    }};
}
