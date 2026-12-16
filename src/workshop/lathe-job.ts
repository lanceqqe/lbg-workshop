import { MathUtils, Vector2, Vector3, Quaternion, Matrix4, Raycaster, type PerspectiveCamera,
  type Mesh, type Scene, type PointLight } from 'three';
import { onLanguageChange, words } from '../site/language';
import { handOff } from './return-line';
import { gripOf, jammed } from './manual-drive';
import { driveLine } from './line-shaft';
import { latheControls, type LatheStep } from './lathe-controls';
import { overInterface, type makeDrag } from './drag';
import type { WorkshopSound } from './sound-events';

type Job = LatheStep|'feed'|'lock'|'press'|'send'|'done'|'return';
type Controls=Pick<ReturnType<typeof makeDrag>,'cancel'|'resist'|'load'>;
const {smootherstep,clamp,lerp}=MathUtils;

// This is a clutch on the existing production cam. The five controls are
// geometry in the workshop. The DOM only announces the next operation.
export function makeLatheJob(scene:Scene,camera:PerspectiveCamera,canvas:HTMLCanvasElement,
  actions:HTMLElement,drag:Controls,sound?:WorkshopSound){
  const html=document.documentElement;
  const station=scene.getObjectByName('station-10')!;
  const rig=station.getObjectByName('Finial lathe')!;
  const tools=latheControls(rig);
  const wheel=gripOf(tools.pick.cut[0])!;
  const spindle=rig.getObjectByName('Lathe · live stock') as Mesh;
  const tower=scene.getObjectByName('central-engine')!;
  const carrier=tower.getObjectByName('Return · delivered stock')!;
  const receiver=tower.getObjectByName('Return · pressure governor')!;
  const light=scene.getObjectByName('Inspection lamp') as PointLight;
  const enter=document.createElement('button'),exit=document.createElement('button');
  enter.type=exit.type='button';
  enter.className='make-part';exit.className='leave-craft';exit.hidden=true;
  actions.prepend(enter);
  const panel=document.createElement('div');
  panel.className='craft-controls';panel.hidden=true;
  const label=document.createElement('span'),meter=document.createElement('progress');
  label.id='job-instruction';
  label.setAttribute('role','status');
  meter.max=1;
  panel.append(label,meter);
  document.body.append(panel,exit);
  let state:Job='blank',active=false,held=false,blend=0,clock=0,cut=0,queued=0,trip=0,serial=0;
  let loaded=false,blocked=false,hot=false,pointer=-1,keyboard='',captured:Element|undefined;
  let warning=0,pushingStock=false,tapToFit=false;
  let travel=0,stroke=0;
  const ray=new Raycaster(),cursor=new Vector2(),pivot=new Vector2(),last=new Vector2();
  const point=new Vector3(),view=canvas.closest('.viewfinder');
  const abort=new AbortController(),events={signal:abort.signal,capture:true};
  function renderLabels(){
    enter.textContent=words('Сделать деталь','Make a part');
    exit.textContent=words('← К обзору','← Back');
    meter.setAttribute('aria-label',words('Ход сборки','Assembly progress'));
    panel.dataset.step=state;
    const caption:Record<Job,string>={
      blank:words('01 / 05   Поверните ключ на бункере, чтобы подать латунь','01 / 05   Turn the hopper key to feed a brass blank'),
      feed:words('01 / 05   Заготовка идёт по направляющим','01 / 05   Feeding the blank along the rails'),
      clamp:words('02 / 05   Зажмите заготовку левым рычагом','02 / 05   Lock the chuck with the lever on the left'),
      lock:words('02 / 05   Патрон зажимает заготовку','02 / 05   Clamping the blank'),
      cut:words('03 / 05   Крутите правый маховик против часовой стрелки или удерживайте его','03 / 05   Turn the right wheel counterclockwise or hold it'),
      fit:words('04 / 05   Нажмите на втулки, чтобы обжать их на валу','04 / 05   Press the split bearings onto the shaft'),
      press:words('04 / 05   Пресс сажает обе втулки','04 / 05   Seating both bearings'),
      ready:words('05 / 05   Потяните нижний рычаг слева для отправки','05 / 05   Pull the lower left lever to send the part'),
      send:words('05 / 05   Передача в регулятор главной машины','05 / 05   Delivering to the engine governor'),
      done:words('Шпиндель №','Spindle ')+String(serial).padStart(2,'0')+
        words(' в работе · Нажмите на регулятор, чтобы собрать ещё',' in service · Select the governor to make another'),
      return:words('Возвращаемся к станку','Returning to the lathe'),
    };
    label.textContent=blocked?words('Линия остановлена · Восстановите привод','Line stopped · Restore the drive'):
      warning===2?words('Привод трещит · Отпустите, пока не заклинило','Drive straining · Release to avoid a jam'):
      warning===1?words('Обратная подача заблокирована · Не давите','Reverse feed locked · Ease off'):caption[state];
    if(active)canvas.setAttribute('aria-label',words('Токарный станок. Ввод включает подсвеченный узел. Удерживайте пробел для обточки. Выход по Escape.',
      'Lathe. Enter engages the lit control. Hold Space to turn the stock. Escape to leave.'));
  }
  const off=onLanguageChange(renderLabels);
  function release(){
    const id=pointer;
    if(held||pointer!==-1||keyboard)sound?.release();
    held=false;hot=false;keyboard='';pointer=-1;pushingStock=tapToFit=false;
    if(state==='clamp')rig.userData.centreOpen=1;
    if(state==='ready')delete rig.userData.dispatch;
    delete html.dataset.grip;
    if(id!==-1&&captured?.hasPointerCapture?.(id))captured.releasePointerCapture(id);
    captured=undefined;
  }
  function stage(next:Job){
    release();
    state=next;clock=0;renderLabels();
    scene.userData.shadowChange=true;
  }
  function blank(){
    queued=cut=trip=0;
    loaded=false;
    stage('blank');
    rig.userData.cutPhase=-.151;
    rig.userData.centreOpen=1;
    delete rig.userData.dispatch;
    delete rig.userData.fit;
  }
  function begin(){
    if(active||actions.hidden||scene.userData.ruined)return;
    drag.cancel();
    active=true;
    html.dataset.craft='true';
    scene.userData.crafting=true;
    actions.hidden=true;panel.hidden=exit.hidden=false;
    view?.removeAttribute('aria-hidden');
    canvas.tabIndex=0;
    canvas.setAttribute('aria-describedby',label.id);
    blank();
    canvas.focus({preventScroll:true});
  }
  function end(){
    if(!active)return;
    active=false;
    release();drag.cancel();
    tools.signal();light.intensity=0;
    if(carrier.children.length)tower.userData.delivery=1;
    delete rig.userData.dispatch;delete rig.userData.cutPhase;
    delete rig.userData.centreOpen;delete rig.userData.fit;
    delete html.dataset.craft;
    delete scene.userData.crafting;
    panel.hidden=exit.hidden=true;
    actions.hidden=false;
    enter.focus({preventScroll:true});
    canvas.removeAttribute('tabindex');
    canvas.removeAttribute('aria-describedby');
    canvas.removeAttribute('aria-label');
    view?.setAttribute('aria-hidden','true');
  }
  function control():LatheStep|undefined{
    if(!active||blocked||blend<1||state==='fit'&&clock<.43)return;
    if(state==='blank'||state==='clamp'||state==='cut'||state==='fit'||state==='ready')return state;
  }
  function operate(){
    if(!active||blocked||blend<1||state==='fit'&&clock<.43)return;
    if(state==='blank'||state==='clamp'||state==='fit'||state==='ready')
      sound?.move('lock',1,tools.pick[state][0].getWorldPosition(point));
    if(state==='cut')sound?.grab(station,wheel.node.getWorldPosition(point),{drive:wheel});
    if(state==='blank')stage('feed');
    else if(state==='clamp')stage('lock');
    else if(state==='cut'){held=true;queued+=.021;}
    else if(state==='fit')stage('press');
    else if(state==='ready'){stage('send');trip=0;}
    else if(state==='done')stage('return');
  }
  function onTarget(event:PointerEvent){
    const step=control();
    if((!step&&state!=='done')||overInterface(event))return false;
    const rect=canvas.getBoundingClientRect();
    const x=event.clientX-rect.left,y=event.clientY-rect.top;
    cursor.set(2*x/rect.width-1,1-2*y/rect.height);
    ray.setFromCamera(cursor,camera);
    const targets=step?tools.pick[step]:[receiver];
    const hit=ray.intersectObjects(targets,true).length>0;
    // The handwheel has open spokes. Test its swept disc in screen space
    // and keep a finger-sized contact patch around the real pivots on touch.
    const touch=event.pointerType==='touch';
    const node=targets[0];
    const centre=node.getWorldPosition(point);
    if(step==='fit')rig.localToWorld(centre.set(0,.456,0));
    if(!step)carrier.getWorldPosition(centre);
    const dist=centre.distanceTo(camera.position);
    centre.project(camera);
    pivot.set((1+centre.x)*rect.width/2,(1-centre.y)*rect.height/2);
    const radius=step==='cut'?.17:step==='fit'?.148:step==='blank'?.108:.053;
    const limit=Math.max(touch?24:7,radius*camera.projectionMatrix.elements[5]*rect.height/(2*dist));
    return hit||Math.hypot(x-pivot.x,y-pivot.y)<limit;
  }
  function down(event:PointerEvent){
    if(!active||blocked||event.button!==0||pointer!==-1||keyboard||overInterface(event))return;
    const hitControl=onTarget(event);
    // The touch area for the split bearings overlaps the machined shaft.
    // Defer a tap there until release, so a drag cannot start the press.
    const fit=state==='fit'&&clock>=.43;
    pushingStock=blend===1&&(state==='cut'||state==='ready'||fit)&&
      (!hitControl||fit)&&ray.intersectObject(spindle,false).length>0;
    if(!hitControl&&!pushingStock)return;
    tapToFit=pushingStock&&hitControl&&fit;
    event.preventDefault();
    canvas.focus({preventScroll:true});
    if(pushingStock||state==='cut'||state==='ready'||state==='clamp'){
      pointer=event.pointerId;captured=event.target as Element;
      captured?.setPointerCapture?.(pointer);
      travel=stroke=0;
      last.set(event.clientX,event.clientY);
      html.dataset.grip='dragging';
      if(state!=='cut'||pushingStock)return;
    }
    operate();
  }
  function move(event:PointerEvent){
    if(!active||blocked)return;
    if(pointer===-1){
      if(event.pointerType==='touch')return;
      hot=onTarget(event);
      if(hot)html.dataset.grip='ready';
      else delete html.dataset.grip;
    }else if(pointer===event.pointerId&&pushingStock){
      const distance=last.y-event.clientY;
      travel+=Math.hypot(last.x-event.clientX,distance);
      if(distance>0)drag.resist(station,wheel,distance*.021,spindle.getWorldPosition(point));
      last.set(event.clientX,event.clientY);
    }else if(pointer===event.pointerId&&(state==='clamp'||state==='ready')){
      // Pull the latch with the pointer. The detent catches only after
      // half travel. A tap operates the same lever in a single stroke.
      const dx=event.clientX-last.x,dy=event.clientY-last.y;
      const fullStroke=clamp(canvas.clientHeight*camera.projectionMatrix.elements[5]*.052,28,102);
      travel=Math.max(travel,Math.hypot(dx,dy));
      stroke=clamp((state==='clamp'?-dx:.58*dx+.82*dy)/fullStroke,0,1);
      if(state==='clamp')rig.userData.centreOpen=1-smootherstep(.46*stroke,.02,.56);
      else rig.userData.dispatch=.276*stroke;
    }else if(pointer===event.pointerId&&state==='cut'){
      const x=event.clientX,y=event.clientY;
      const a=last.x-pivot.x,b=last.y-pivot.y,c=x-pivot.x,d=y-pivot.y;
      // Screen Y points down. Ignore a crossing through the hub, where
      // the polar angle would jump half a turn in a single event.
      const step=a*a+b*b>64&&c*c+d*d>64?clamp(Math.atan2(b*c-a*d,a*c+b*d),-.91,.91):0;
      if(step<-.002){
        queued=0;held=false;
        drag.resist(station,wheel,-step,wheel.node.getWorldPosition(point));
      }else if(step>.002){
        held=true;
        queued=Math.min(.34,queued+step/(Math.PI*4.4));
      }
      last.set(x,y);
    }
  }
  enter.addEventListener('click',begin,events);
  exit.addEventListener('click',end,events);
  window.addEventListener('pointerdown',down,events);
  window.addEventListener('pointermove',move,events);
  window.addEventListener('pointerup',e=>{
    if(e.pointerId!==pointer)return;
    const lever=!pushingStock&&(state==='clamp'||state==='ready');
    const fit=tapToFit&&travel<9;
    const start=state==='clamp'?.46:.276;
    release();
    if(fit)operate();
    if(lever&&(travel<9||stroke>=.5)){
      operate();
      clock=stroke*start;
    }
  },events);
  for(const name of ['pointercancel','lostpointercapture'] as const)
    window.addEventListener(name,e=>{if(e.pointerId===pointer)release();},events);
  const cancel=()=>{if(active)release();};
  window.addEventListener('blur',cancel,events);
  window.addEventListener('resize',cancel,events);
  document.addEventListener('visibilitychange',cancel,events);
  window.addEventListener('keydown',e=>{
    if(!active||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='Escape'){e.preventDefault();end();return;}
    if(e.target!==canvas||!['Enter','Space'].includes(e.code))return;
    e.preventDefault();
    if(!e.repeat&&!keyboard&&pointer===-1){
      if(state==='cut')keyboard=e.code;
      operate();
    }
  },events);
  window.addEventListener('keyup',e=>{if(e.code===keyboard)release();},events);
  const eye=new Vector3(),target=new Vector3(),aim=new Vector3();
  const orientation=new Quaternion(),matrix=new Matrix4();
  function update(dt:number,atEnd:boolean){
    if(active&&!atEnd)end();
    const before=blend;
    blend=clamp(blend+(active?1:-1)*dt*1.63,0,1);
    if(before>0&&blend===0)camera.updateProjectionMatrix();
    if(!active)return;
    const stopped=!!scene.userData.lineDamaged||jammed(station)||jammed(tower);
    if(blocked!==stopped){blocked=stopped;release();renderLabels();}
    const load=drag.load(station);
    const level=load>.52?2:load>.13?1:0;
    if(warning!==level){warning=level;renderLabels();}
    if(blocked)return;
    clock+=dt;
    const data=rig.userData;
    if(state==='feed'){
      data.cutPhase=lerp(-.151,-.00001,smootherstep(clock,0,1.05));
      if(clock>=1.05){data.cutPhase=0;stage('clamp');}
    }else if(state==='lock'){
      data.centreOpen=1-smootherstep(clock,.02,.56);
      if(clock>=.58){delete data.centreOpen;stage('cut');}
    }else if(state==='cut'){
      const input=Math.min(queued,dt*.57);
      queued-=input;
      const advance=input+(held?dt/4.27:0);
      if(advance>0)sound?.move('turn',advance*Math.PI*4.4,wheel.node.getWorldPosition(point));
      cut=Math.min(1,cut+advance);
      data.cutPhase=.78*cut;
      if(cut===1){data.fit=-1;stage('fit');}
    }else if(state==='fit'){
      data.fit=Math.min(0,clock/.43-1);
    }else if(state==='press'){
      data.fit=Math.min(1,clock/1.03);
      if(clock>=1.03)stage('ready');
    }else if(state==='send'){
      trip=clock;
      data.dispatch=trip;
      data.cutPhase=.78+.164*Math.min(1,trip/.94);
      const ascent=smootherstep(trip,1.98,3.8);
      // Lower the previous part into the opaque casing before exchanging
      // it. The camera must never see the old spindle pop out of its seat.
      if(!loaded&&carrier.children.length)tower.userData.delivery=1-smootherstep(trip,0,1.42);
      if(!loaded&&trip>=1.92){
        handOff(spindle,carrier);
        sound?.move('lift',1,carrier.getWorldPosition(point));
        loaded=true;serial++;
      }
      if(loaded){
        if(trip>=3.8&&trip-dt<3.8)sound?.move('lock',1,carrier.getWorldPosition(point));
        tower.userData.delivery=ascent;
        const drive=smootherstep(trip,3.79,4.87);
        const previous=smootherstep(trip-dt,3.79,4.87);
        tower.userData.powerStroke=(serial-1)*1.628+1.628*drive;
        if(drive>previous)driveLine(scene)?.impulse((drive-previous)*4.2);
      }
      if(trip>5.1)stage('done');
    }else if(state==='return'){
      trip=3.23-2.19*smootherstep(clock,0,1.29);
      if(clock>=1.29)blank();
    }
    const progress=state==='blank'?0:state==='feed'?.11*Math.min(1,clock/1.05):
      state==='clamp'?.11:state==='lock'?.11+.09*Math.min(1,clock/.58):
      state==='cut'?.2+.44*cut:state==='fit'?.64:state==='press'?.64+.15*data.fit:
      state==='ready'?.79:state==='send'?.79+.21*Math.min(1,trip/5.1):1;
    if(meter.value!==progress)meter.value=progress;
  }
  function apply(){
    if(blend===0)return;
    const k=smootherstep(blend,0,1);
    const follow=smootherstep(trip,1.04,3.23);
    // Keep the eye on this side of the upper railing even in portrait.
    // Fit the outer handles by changing focal length, not by walking back.
    const wide=1-MathUtils.smoothstep(camera.aspect,.54,1.26);
    const depth=1.64+.51*wide;
    const tangent=Math.tan(camera.fov*Math.PI/360);
    const fit=Math.min(1,tangent*camera.aspect*(depth-.466)/1.008);
    const zoom=lerp(fit,tangent/.263,smootherstep(trip,1.87,3.54));
    eye.set(.043-.52*follow,1.981+.84*follow,lerp(depth,1.41,follow));
    target.set(0,1.501,.035+.24*MathUtils.smoothstep(trip,.14,1.23));
    station.localToWorld(eye);station.localToWorld(target);
    carrier.getWorldPosition(aim);
    if(!loaded)aim.y=1.295;
    target.lerp(aim,follow);
    orientation.setFromRotationMatrix(matrix.lookAt(eye,target,camera.up));
    camera.position.lerp(eye,k);camera.quaternion.slerp(orientation,k);
    camera.updateProjectionMatrix();
    const m=camera.projectionMatrix.elements;
    m[0]*=lerp(1,zoom,k);m[5]*=lerp(1,zoom,k);m[8]*=1-k;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
    if(!active)return;
    const step=control(),wave=1+.22*Math.sin(4.66*clock);
    tools.signal(step,(hot||held?1.26:.73)*wave);
    if(step){
      const node=tools.pick[step][0];
      node.getWorldPosition(light.position);
      if(step==='fit')rig.localToWorld(light.position.set(0,.514,.041));
      light.position.lerp(camera.position,.175/(1+.35*wide));
    }else if(loaded)light.position.copy(aim).lerp(camera.position,.12);
    light.intensity=step?(hot?.228:.104)*wave:loaded?.35:0;
  }
  return {update,apply,open:()=>blend>0,active:()=>active,transition:()=>blend>0&&blend<1,exit:end,
    dispose(){end();abort.abort();off();enter.remove();panel.remove();exit.remove();}};
}
