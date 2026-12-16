import { stationHand } from './station-hand';
import { HandMotion, projectDrive, stallTime } from './hand-motion';
import { mountings } from './mountings';
import { pickSurface } from './pick-surface';
import { interlock } from './interlock';
import { MathUtils, Matrix4, Mesh, PointLight, Quaternion, Raycaster, Vector2, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { onLanguageChange, words } from '../site/language';
import { followInput, gripOf, onLine, transmits, type Grip, type ManualDrive } from './manual-drive';
import { makeFeedStop } from './feed-stop';
import { makeFaults } from './faults';
import { makeAlarm } from './alarm';
import { bindBlastLook } from './blast-view';
import { driveLine, isMachine } from './line-shaft';
import { makeThrowWorld } from './throw-world';
import { hasFittedPiece, liftPart, pieceAt, type PickedPart } from './picked-part';
import type { WorkshopSound } from './sound-events';

export const overInterface=(event:Event)=>(event.target as Element)?.closest?.(
  'a,button,input,textarea,.scene-copy,.work-sign,.route,.top-tools,.craft-controls,.walk-controls');

function linkFollowers(root:Object3D){
  const axle=root.getObjectByName('Flywheel')??root.getObjectByName('Drive · crank')??
    root.getObjectByName('Test pump · flywheel')??root.getObjectByName('Governor · rotating weights');
  if(axle)root.traverse(n=>{
    if(/^(Mint · (ram|travelling blank|connecting rod)|Winder · (traverse|feed|continuous lead)|Mill · heated billet|Printer · (upper|web)|Lathe · (spindle centre|cross slide|cutting edge|escapement|live stock|finished stock|incoming stock)|Drive · |Metering float|Recorder · nib)/.test(n.name)&&!gripOf(n))
      followInput(n,axle);
  });
  const wheel=root.getObjectByName('Isolator · handwheel');
  const stem=root.getObjectByName('Isolator · rising stem');
  if(stem&&wheel)followInput(stem,wheel);
  const jaw=root.getObjectByName('Bench vice · sliding jaw');
  const lead=root.getObjectByName('Bench vice · lead screw');
  if(jaw&&lead)followInput(jaw,lead);
}

// Workpieces translate along the feed, independently of the angle from
// which the visitor sees the flywheel. Use the station axes, not the
// spinning blank's local axes.
function feedOf(mesh:Mesh){
  for(let n:Object3D|null=mesh;n;n=n.parent){
    if(/^(Mint · travelling blank|Mill · heated billet|Lathe · cross slide)$/.test(n.name))
      return new Vector3(1,0,0);
    if(/^(Printer · web (in|out)|Lathe · (live|finished|incoming) stock)$/.test(n.name))
      return new Vector3(0,n.name.includes('stock')?-.55:0,1);
  }
}
// Keep the physical unit selected for removal identical in the gallery
// and in the solver regression sweep (including individual Alt picks).
function fixed(root:Object3D,piece:NonNullable<ReturnType<typeof pieceAt>>){
  return piece.kind==='support'||piece.mount?.shelf||piece.mount?.handling==='fixed'||
    root.name==='Pattern stores and steam manifold'&&!piece.mount&&piece.kind!=='tool';
}
export function removable(root:Object3D,mesh:Mesh,piece:NonNullable<ReturnType<typeof pieceAt>>){
  if(fixed(root,piece))return false;
  return !!(gripOf(mesh)||piece.mount||piece.kind==='tool'||piece.kind==='screw'||piece.kind==='slide');
}
export function removalUnit(mesh:Mesh,link=gripOf(mesh)){
  return link&&link.node.getObjectById(mesh.id)&&
    /Gear ·|Flywheel|flywheel|valve|handwheel|impeller|mandrel|drive dogs|weights|· globe/.test(link.node.name)?link.node:undefined;
}
export function captiveFeed(mesh:Mesh){return gripOf(mesh)?feedOf(mesh):undefined;}
type Target={root:Object3D;mesh:Mesh;part:NonNullable<ReturnType<typeof pieceAt>>;
  point:Vector3;link?:Grip;loose?:PickedPart;feed?:ReturnType<typeof feedOf>;web?:boolean};
type Mode='drive'|'turn'|'move'|'slide';

const up=new Vector3(0,1,0);

export function makeDrag(scene:Scene,camera:PerspectiveCamera,canvas:HTMLCanvasElement,lite=false,sound?:WorkshopSound) {
  const html=document.documentElement;
  const ray=new Raycaster(),cursor=new Vector2(),point=new Vector3();
  const last=new Vector2(),origin=new Vector2();
  const controls=new Set<ManualDrive>(), loose=new Set<PickedPart>();
  const objects:Mesh[]=[],roots=new Map<Mesh,Object3D>();
  const assemblies=scene.children.filter(n=>isMachine(n)||n.name==='Optics stand'||n.name==='Pattern stores and steam manifold');
  const tower=scene.getObjectByName('central-engine')!;
  const discs:Grip[]=[];
  for(const assembly of assemblies){
    linkFollowers(assembly);
    assembly.traverse(node=>{
      const grip=gripOf(node);
      if(grip?.node===node&&grip.radius)discs.push(grip);
    });
  }
  const panel=interlock(scene);
  let flyover=new URLSearchParams(location.search).get('flyover')==='1';
  const faults=makeFaults(scene,lite,camera,()=>flyover);
  const stop=makeFeedStop(scene);
  const hand=new HandMotion();
  let stroke:ReturnType<typeof projectDrive>|undefined;
  const hardware=mountings(scene,assemblies);
  let falling:PickedPart[]=[];
  const line=driveLine(scene)!;
  const splash=(p:Vector3)=>{scene.userData.splash?.(p)};
  const physics=makeThrowWorld(assemblies,(rig,p)=>faults.jam(rig,p),splash,hardware.shelves,sound?.contact);
  const inverse=new Matrix4(),localRay=ray.ray.clone(),touch=new Vector3();
  const startPos=new Vector3(),startRot=new Quaternion(),velocity=new Vector3(),spin=new Vector3();
  const offset=new Vector3(),desired=new Vector3(),saved=new Vector3(),rotation=new Quaternion();
  const light=new PointLight(0xffdfae,0,1.14,2);
  light.name='Inspection lamp';
  scene.add(light);
  const alarm=makeAlarm(scene,camera,light);
  let live=false,pointer=-1,angle=0;
  let touchGrab=false,damagedBefore=false;
  let grip:Grip|undefined,capture:Element|undefined,part:PickedPart|undefined,target:Target|undefined;
  let mode:Mode='turn',moved=false,removed=false,depth=0,lastTime=0;
  let hoverPending=false,lastHover=-Infinity,hoverX=0,hoverY=0,hideAt=0,power=0;
  const hint=document.createElement('span');
  hint.className='machine-hint';
  hint.ariaHidden='true';
  hint.hidden=true;
  const reset=document.createElement('button');
  reset.type='button';
  reset.className='restore-workshop';
  reset.hidden=true;
  const test=document.createElement('button'),reload=document.createElement('button');
  const blastControls=document.createElement('div'),fly=document.createElement('button');
  blastControls.className='blast-controls';
  fly.type='button';fly.className='blast-flyover';
  blastControls.append(fly);
  test.type=reload.type='button';
  test.className=import.meta.env.DEV?'test-explosion':'stop-reaction';
  reload.className='restart-workshop';
  reload.hidden=true;
  let testing=false,tearing=false,loadingShaft=false;
  const disconnected=new Map<PickedPart,ManualDrive>();
  // A wheel can also return automatically if a throw leaves the hall.
  // Keep the drive uncoupled until the last part is back on its shaft.
  function seated(item:PickedPart){
    const drive=disconnected.get(item);
    if(!drive)return;
    disconnected.delete(item);
    for(const busy of disconnected.values())if(busy===drive)return;
    drive.stall(false);
  }
  const dock=document.createElement('div'),row=document.createElement('div');
  dock.className='station-controls';row.className='station-row';
  const selector=stationHand(scene,text=>message(text,5000),clearHover);
  row.append(selector.bar,reset,blastControls);
  dock.append(row);
  const canForce=(hit:Target)=>hit.root===tower && transmits(tower,hit.link) &&
    hit.link!.node.name.startsWith('Gear · ') && faults.state()==='stopped';
  function shaftMessage(){
    const count=String(faults.pulls())+' / 3';
    if(touchGrab||selector.touch())return words('Усилие на шестерне · '+count+' · Нажмите «Восстановить»',
      'Gear under load · '+count+' · Tap Restore');
    return words('Усилие на шестерне башни · '+count+' · R — ремонт',
      'Tower gear under load · '+count+' · R to repair');
  }
  document.body.append(hint,dock,reload);
  function testLabel(){
    canvas.dataset.blastView=flyover?'flyover':'first-person';
    fly.setAttribute('aria-pressed',String(flyover));
    fly.textContent=words('Пролёт','Flyover');
    fly.title=flyover?words('Выключить пролёт и смотреть взрыв со своего места','Stay in place for the explosion'):
      words('Включить облёт мастерской во время аварии','Follow the chain reaction around the workshop');
    if(testing){
      test.textContent=words('Остановить аварию','Stop reaction');
      test.title=words('Остановить и восстановить приводы','Stop and restore the drives');
    }else if(import.meta.env.DEV){
      test.textContent=words('Тест взрыва','Test explosion');
      test.title=words('Запустить цепную аварию','Trigger a chain reaction');
    }else{
      test.remove();
      return;
    }
    if(!test.parentNode)blastControls.append(test);
  }
  const off=onLanguageChange(()=>{
    reset.textContent=selector.touch()?words('Восстановить','Restore'):words('Восстановить · R','Restore · R');
    reset.title=words('Починить приводы и вернуть детали','Repair mechanisms and return missing parts');
    reload.textContent=words('Перезагрузить страницу','Reload page');
    testLabel();
    hint.hidden=true;
  });
  function message(text:string,delay=2700){
    if(hint.textContent!==text)hint.textContent=text;
    hint.hidden=false;
    hideAt=performance.now()+delay;
  }
  function faultMessage(){
    if(faults.state()==='ruptured')return words('Мастерская разрушена','Workshop destroyed');
    if(line.isolated()&&!line.primary())return touchGrab||selector.touch()
      ?words('Печатный станок остановлен · Нажмите «Восстановить»','Letterpress stopped · Tap Restore')
      :words('Печатный станок остановлен · R — ремонт','Letterpress stopped · R to repair');
    if(faults.pulls())return shaftMessage();
    if(touchGrab||selector.touch())return words('Привод остановлен · Нажмите «Восстановить»','Drive stopped · Tap Restore');
    return words('Привод остановлен · R — ремонт · Перегрузка — три поворота шестерни башни',
      'Drive stopped · R to repair · Force a tower gear three times to overload');
  }
  function clearHover(){
    hoverPending=false;
    power=0;
    hint.hidden=true;
    delete html.dataset.grip;
  }
  function aim(x:number,y:number){
    const rect=canvas.getBoundingClientRect();
    cursor.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height);
    ray.setFromCamera(cursor,camera);
  }
  // A negative pick still has depth. It may be an opaque, bolted panel
  // between the visitor and a puddle or a wheel.
  let occluded=false;
  const structure=scene.children.filter(n=>/^(Hall · |Terrace flight |Gallery · master trip|Line · supply )/.test(n.name)||n.children.some(c=>c.name.startsWith('placard-')));
  function hitAt(x:number,y:number):Target|undefined {
    aim(x,y);
    objects.length=0;roots.clear();
    function collect(assembly:Object3D,root:Object3D){
      assembly.traverseVisible(node=>{
        if(!(node instanceof Mesh)||!node.geometry.attributes.normal||node.userData.fluidParticle)return;
        const m=node.material;
        if(!Array.isArray(m)&&(!m.visible||m.opacity<.045||m.isSpriteMaterial||
          (m.transparent&&m.isMeshBasicMaterial&&!m.depthWrite)))return;
        objects.push(node);
        roots.set(node,root);
      });
    }
    for(const root of assemblies)collect(root,root);
    for(const root of structure)collect(root,root);
    for(const item of loose)collect(item.object,item.root);
    const hit=pickSurface(ray,objects);
    occluded=!!hit;
    if(hit&&structure.includes(roots.get(hit.object as Mesh)!))return;
    if(scene.userData.walking&&(!hit||hit.distance>4.25))return;
    const mesh=hit?.object instanceof Mesh?hit.object:undefined;
    const piece=mesh&&hit?.faceIndex!=null?pieceAt(mesh,hit.faceIndex):undefined;
    const item=mesh?Array.from(loose).find(p=>p.object===mesh.parent):undefined;
    // A batched store sector includes the pipes, brackets and furniture.
    // Treat a fixed face as an occluder, never pick a hidden object through it.
    if(!item&&piece&&mesh&&fixed(roots.get(mesh)!,piece))return;
    let linked=mesh?gripOf(mesh):undefined;
    let nearest=hit?.distance??Infinity;
    if(!linked&&!item&&!piece?.mount?.handling&&piece?.kind!=='tool'&&piece?.kind!=='screw')for(const disc of discs){
      inverse.copy(disc.node.matrixWorld).invert();
      localRay.copy(ray.ray).applyMatrix4(inverse);
      if(Math.abs(localRay.direction.z)<.18)continue;
      const t=-localRay.origin.z/localRay.direction.z;
      if(t<0||localRay.at(t,touch).lengthSq()>disc.radius**2)continue;
      const distance=touch.applyMatrix4(disc.node.matrixWorld).distanceTo(ray.ray.origin);
      if(distance>nearest)continue;
      nearest=distance;
      linked=disc;
    }
    if(linked&&(!mesh||linked!==gripOf(mesh))){
      const disc=linked;
      const carrier=objects.find(n=>gripOf(n)===disc&&hasFittedPiece(n)&&disc.node.getObjectById(n.id));
      if(carrier){
        const p=pieceAt(carrier,0);
        if(p)return {root:roots.get(carrier)!,mesh:carrier,part:p,point:ray.ray.at(nearest,new Vector3()),link:linked};
      }
    }
    if(!hit||!mesh||!piece)return;
    // Unassigned boxes, caps, bezels and rails are stock, not handles.
    // A removable piece must have a joint, a working shaft or an explicit tool.
    if(!item&&!linked&&!removable(roots.get(mesh)!,mesh,piece))return;
    const root=roots.get(mesh)!,feed=captiveFeed(mesh);
    // A captive part engages the main drive even out on the delivery chute.
    // Base the jam on its fixed bearing rather than the moving workpiece.
    const web=!!feed&&mesh.name.startsWith('Printer · web ');
    if(web&&hit.face&&feed){
      const normal=hit.face.normal.clone().transformDirection(mesh.matrixWorld);
      feed.set(1,0,0).transformDirection(mesh.matrixWorld).cross(normal).normalize();
    }
    const axle=feed&&root.getObjectByName(web?'Printer · engraved roller':'Flywheel');
    if(axle)linked=gripOf(axle)??linked;
    return {root,mesh,part:piece,point:hit.point,link:linked,loose:item,feed,web};
  }
  function illuminate(p:Vector3,brightness:number){
    light.position.copy(p).addScaledVector(ray.ray.direction,-.248);
    light.position.y+=.112;
    power=brightness;
  }
  function projection(g:Grip,hit:Target,x:number,y:number){
    return projectDrive(g,hit.point,hit.root,hit.feed,!!hit.web,camera,canvas.getBoundingClientRect(),x,y);
  }
  function guide(hit:Target,arrow:string){
    if(hit.root===line.isolated()&&transmits(hit.root,hit.link))return faultMessage();
    if(touchGrab){
      if(canForce(hit))return words('Потяните шестерню и отпустите · Усилие ','Pull and release the gear · Force ')+faults.pulls()+' / 3';
      const instruction=hit.web?words('Тяните бумагу','Pull paper'):hit.feed?words('Подача','Feed'):words('Крутите','Turn');
      const release=scene.userData.walking?words('Отпустите для шага','Release to walk'):
        words('Отпустите для прокрутки','Release to scroll');
      return instruction+' '+arrow+' · '+release;
    }
    if(canForce(hit))return words('Потяните шестерню и отпустите · Перегрузка '+faults.pulls()+' / 3 · R — ремонт',
      'Pull and release the gear · Overload '+faults.pulls()+' / 3 · R to repair');
    if(!transmits(hit.root,hit.link))return words('Автономный механизм · Крутите '+arrow+' · Shift — снять',
      'Independent mechanism · Turn '+arrow+' · Shift to remove');
    if(hit.web)return words('Тяните бумагу '+arrow+' · Обратный ход перегружает пресс',
      'Pull paper '+arrow+' · Forcing it back strains the press');
    if(hit.feed)return words('Подача '+arrow+' · Обратный ход перегружает станок',
      'Feed '+arrow+' · Forcing it back strains the machine');
    return words('Крутите '+arrow+' · Удерживайте для остановки · Shift — снять',
      'Turn '+arrow+' · Hold still to jam · Shift to remove');
  }
  function down(event:PointerEvent){
    if(scene.userData.crafting)return;
    if(selector.armed()&&event.pointerType==='touch'&&!event.isPrimary){cancel();return;}
    const touchMode=event.pointerType==='touch'?(scene.userData.touchMode??'look'):null;
    if(!live||pointer!==-1||panel?.active()||event.button!==0||overInterface(event)||
      event.ctrlKey||event.metaKey)return;
    const {clientX:x,clientY:y}=event;
    if(scene.userData.walking&&panel){
      aim(x,y);
      if(panel.down(event,ray,camera,canvas.getBoundingClientRect().height)){
        clearHover();
        html.dataset.grip='active';
        if(panel.state()==='sliding')message(words('Сдвиньте стекло вверх','Slide the glass up'));
        return;
      }
    }
    if(touchMode==='look')return;
    const hit=hitAt(x,y);
    if(touchMode==='turn'&&(!hit?.link||hit.loose||hit.part.mount?.handling==='carry')){
      // The one-shot turn cannot lift a casing, even by dragging a screw.
      selector.reset();
      message(scene.userData.walking?words('Коснитесь привода · «Снять» для деталей','Touch a drive · Remove to lift parts'):
        words('Выберите «Крутить» и коснитесь привода','Choose Turn and touch a drive'),1700);
      return;
    }
    if(!hit){
      selector.reset();
      if(!occluded)scene.userData.rippleRay?.(ray.ray);
      clearHover();
      return;
    }
    target=hit;
    const link=hit.link,kind=hit.part.kind;
    const remove=event.shiftKey||touchMode==='move';
    const freeing=remove||!!hit.loose||hit.part.mount?.handling==='carry'||
      (!link&&kind==='tool'&&!event.altKey);
    // Captive stock stays on the feed even with a removal modifier.
    grip=link&&(hit.feed||!freeing&&!event.altKey)?link:undefined;
    angle=0;hand.grab(x,y);
    moved=removed=false;
    if(grip){
      mode='drive';
      loadingShaft=canForce(hit);
      stroke=projection(grip,hit,x,y);
      grip.hub.grab();
      controls.delete(grip.hub);
    }else{
      const unit=remove&&!event.altKey?removalUnit(hit.mesh,link):undefined;
      part=hit.loose??liftPart(scene,hit.root,objects,hit.mesh,hit.part,unit);
      if(!part){target=undefined;selector.reset();return;}
      scene.userData.shadowChange=true;
      // The main 34-tooth wheel is larger than a bench-sized prop. A
      // deliberate removal gesture must actually take it off its axle.
      const movable=freeing&&(hit.root===tower||part.half.length()<1.56||!!hit.loose);
      mode=movable?'move':kind==='slide'?'slide':'turn';
      if(mode==='move')physics.warm();
      link?.hub.grab();
      startPos.copy(part.object.position);
      startRot.copy(part.object.quaternion);
      offset.subVectors(startPos,hit.point);
      depth=hit.point.distanceTo(camera.position);
      velocity.setScalar(0);spin.setScalar(0);
    }
    sound?.grab(hit.root,hit.point,{part,drive:grip,web:hit.web,acoustic:part?.acoustic??hit.part.acoustic,
      surface:hit.loose&&physics.surface(hit.loose)});
    if(hit.loose)physics.stop(hit.loose);
    lastTime=performance.now();
    pointer=event.pointerId;
    touchGrab=event.pointerType==='touch';
    damagedBefore=faults.has(hit.root);
    last.set(x,y);origin.copy(last);
    capture=event.target as Element;
    if(capture&&capture.hasPointerCapture&&!capture.hasPointerCapture(pointer))capture.setPointerCapture(pointer);
    html.dataset.grip='dragging';
    canvas.dataset.drag=mode;
    hint.hidden=true;hoverPending=false;
    if(grip&&stroke&&(grip.hub.direction||touchGrab))message(guide(hit,stroke.arrow),touchGrab?2600:950);
    if(touchGrab&&mode==='move')message(scene.userData.walking?
      words('Потяните, чтобы снять · Отпустите для шага','Pull to remove · Release to walk'):
      words('Потяните, чтобы снять · Отпустите для прокрутки','Pull to remove · Release to scroll'),2600);
    if(grip)canvas.dataset.drivePart=(hit.web?hit.mesh:grip.node).name;
    illuminate(hit.point,.29);
    event.preventDefault();
  }
  function move(event:PointerEvent){
    if(faults.view())return;
    if(panel?.active()){
      const change=panel.move(event);
      if(change)sound?.move('guard',change,panel.position);
      return;
    }
    if(scene.userData.crafting)return;
    const {clientX:x,clientY:y}=event;
    if(pointer===-1){
      if(!live||event.buttons||event.pointerType==='touch'||overInterface(event)){clearHover();return;}
      hoverX=x;hoverY=y;hoverPending=true;
      return;
    }
    if(pointer!==event.pointerId||!target)return;
    const dx=x-last.x,dy=y-last.y;
    hand.travel(x,y);
    const distance=Math.hypot(x-origin.x,y-origin.y);
    moved ||= distance>(mode==='move'?(event.pointerType==='touch'?12:7):4);
    if(grip&&stroke){
      const step=stroke.delta(last,x,y);
      angle+=step;
      if(loadingShaft && Math.abs(angle)>=.74){
        loadingShaft=false;
        sound?.move('blocked',Math.abs(angle),target.point);
        faults.force(target.point);
        message(shaftMessage());
      }
      const result=grip.hub.turn(target.feed?angle:angle/grip.ratio,grip.cam);
      if(result==='advanced'&&grip.hub.direction){
        sound?.move(target.web?'paper':'turn',step,target.point);
        if(transmits(target.root,grip))line.impulse(step);
        hand.advance(step);
        stop.unload(target.root,Math.abs(step));
      }
      if(result==='blocked'){
        const load=target.feed&&!target.web?Math.abs(step):hand.oppose(step);
        sound?.move('blocked',load,target.point);
        stop.resist(target.root,grip,load,target.point);
      }
      if(result==='advanced'&&!grip.hub.direction)
        sound?.move('turn',step,target.point);
    }else if(part){
      if(mode==='move'){
        if(!moved)return;
        if(!removed&&!target.loose){
          if(target.link?.hub.direction){
            if(transmits(target.root,target.link)){
              tearing=!faults.has(target.root);
              faults.jam(target.root,target.link.node.getWorldPosition(point),'tear');
            }else{
              target.link.hub.stall(true);
              disconnected.set(part,target.link.hub);
            }
          }
          falling=hardware.detach(part);
          if(part.kind!=='tool'&&target.part.mount?.handling!=='carry'&&part.kind!=='drawer')
            sound?.move('remove',1,target.point);
          for(const item of falling){loose.add(item);physics.fall(item);}
          removed=true;
        }
        aim(x,y);
        const lift=MathUtils.smoothstep(distance,0,98);
        // From close up a percentage of the camera distance leaves half
        // the book inside the shelf. Pull the whole spine clear of the lip.
        const fromShelf=target.part.mount?.handling==='carry'&&!target.loose;
        const approach=(fromShelf?MathUtils.clamp(depth*.32,.445,.65):Math.min(depth*.21,.48))*lift;
        desired.copy(ray.ray.direction).multiplyScalar(Math.max(.23,depth-approach)).add(camera.position).add(offset);
        desired.y+=.053*lift;
        const t=performance.now(),delta=MathUtils.clamp((t-lastTime)/1000,.009,.094);
        saved.subVectors(desired,part.object.position);
        velocity.lerp(saved.multiplyScalar(1/delta),.57);
        spin.lerp(saved.set(dy,dx,(dx-dy)*.57).multiplyScalar(.008/delta),.4);
        part.object.position.copy(desired);
        rotation.setFromAxisAngle(up,(x-origin.x)*.0032);
        part.object.quaternion.copy(startRot).premultiply(rotation);
        illuminate(desired,.36);
        lastTime=t;
      }else if(mode==='slide'){
        const slide=MathUtils.clamp((x-origin.x+y-origin.y)*.0019,0,.046);
        if(moved)sound?.move('slide',slide,target.point);
        part.object.position.copy(startPos).addScaledVector(part.axis,slide);
      }else{
        angle+=(dx-dy)*.016;
        const size=part.half.length();
        const limit=part.kind==='screw'?5.4:part.kind==='knob'?Math.min(3.2,.26/size):
          part.kind==='tool'?1.18:Math.min(.66,.035/size);
        const amount=limit*Math.tanh(angle/limit);
        const change=amount-limit*Math.tanh((angle-(dx-dy)*.016)/limit);
        if(moved&&Math.abs(change)>.0002)sound?.move('turn',change,target.point);
        rotation.setFromAxisAngle(part.kind==='tool'?up:part.axis,amount);
        part.object.quaternion.copy(startRot).premultiply(rotation);
        const lift=part.kind==='screw'?amount*.00032:.003*Math.sin(amount);
        part.object.position.copy(startPos).addScaledVector(part.axis,lift);
      }
    }
    last.set(x,y);
    event.preventDefault();
  }
  type Rest={item:PickedPart;from:Vector3;rot:Quaternion;age:number;duration:number;arc:number};
  const returning:Rest[]=[];
  function back(item:PickedPart,repair=false){
    returning.push({item,from:item.object.position.clone(),rot:item.object.quaternion.clone(),age:0,
      duration:repair?.49:.27,arc:repair?Math.min(.86,item.object.position.distanceTo(item.rest)*.21):0});
  }
  function release(event?:PointerEvent,abort=false){
    if(panel?.active()){
      if(event)aim(event.clientX,event.clientY);
      const trigger=panel.release(event,abort,ray);
      if(panel.active())return;
      sound?.release();
      if(trigger)sound?.move('button',1,panel.position);
      clearHover();
      if(trigger)runTest(true);
      else if(!abort)message(words('Сдвиньте стекло вверх · Нажмите красную кнопку','Slide up the glass · Press the red button'),2400);
      return;
    }
    if(pointer===-1||event&&event.pointerId!==pointer)return;
    const id=pointer;
    pointer=-1;
    sound?.release();
    if(capture?.hasPointerCapture?.(id))capture.releasePointerCapture(id);
    capture=undefined;
    const hub=target?.link?.hub;
    if(hub){hub.release();controls.add(hub);}
    if(abort&&touchGrab&&grip){
      // Cancel pending resistance too. A queued reverse stroke must not
      // trip the press after a system gesture, blur or orientation change.
      stop.reset();
      if(target)target.root.userData.lineStrain=0;
    }
    if(abort&&target&&!damagedBefore&&(tearing||touchGrab&&grip)&&faults.stage()<0){
      // Cancelling a second gesture must leave an earlier press trip intact.
      if(line.primary()===target.root)faults.reset(0,true);
      else if(line.isolated()===target.root&&!line.primary())faults.reset();
    }
    if(abort&&part&&!target?.loose)seated(part);
    tearing=loadingShaft=false;
    if(abort)for(const item of falling){
      physics.stop(item);
      loose.delete(item);
      item.restore();
    }
    falling=[];
    stroke=undefined;
    if(part){
      if(mode==='move'&&!abort&&(moved||target?.loose)){
        const flick=MathUtils.clamp(1-(performance.now()-lastTime-60)/120,0,1);
        velocity.multiplyScalar(flick);
        if(velocity.lengthSq()>1.12)velocity.addScaledVector(ray.ray.direction,Math.min(3.1,velocity.length()*.41));
        loose.add(part);
        physics.toss(part,velocity,spin.multiplyScalar(flick));
      }else if(target?.loose){
        part.object.position.copy(startPos);
        part.object.quaternion.copy(startRot);
        physics.toss(part,new Vector3(),new Vector3());
      }else if(abort||!moved)part.restore();
      else back(part);
    }
    const stopped=target&&transmits(target.root,target.link)&&faults.has(target.root);
    part=grip=target=undefined;
    delete canvas.dataset.drag;
    delete canvas.dataset.drivePart;delete canvas.dataset.shaftAngle;delete canvas.dataset.paperFeed;
    if(touchGrab)selector.reset();
    touchGrab=false;
    clearHover();
    if(stopped&&!abort)message(faultMessage());
  }
  function cancel(){
    release(undefined,true);
    selector.reset();
    clearHover();
  }
  function repair(){
    if(scene.userData.ruined)return;
    look.reset();
    stop.reset();
    testing=false;testLabel();panel?.reset();
    delete html.dataset.cascade;
    delete canvas.dataset.cascade;
    delete canvas.dataset.failingStation;
    cancel();
    scene.userData.shadowChange=true;
    for(const item of loose){physics.stop(item);back(item,true);}
    faults.reset(loose.size?.49:0);
    alarm.stop();
    sound?.repair?.();
    loose.clear();
    reset.hidden=true;
  }
  function runTest(atPanel=false){
    if(scene.userData.ruined)return;
    if(testing||!live)return;
    cancel();
    if(atPanel&&!line.primary()){
      const engine=scene.getObjectByName('central-engine')!;
      const position=engine.getWorldPosition(new Vector3());
      const bearing=camera.position.clone().sub(position).setY(0).normalize();
      faults.jam(engine,position.addScaledVector(bearing,1.52).setY(2.84));
    }
    if(import.meta.env.DEV&&!line.primary()){
      // Start on a real, visible drive of the focused station. If a
      // visitor is looking away from a bench, use a visible tower bank.
      let chosen:Object3D|undefined,score=-Infinity;
      const location=new Vector3(),world=new Vector3(),projected=new Vector3();
      const rect=canvas.getBoundingClientRect();
      for(const root of assemblies)if(onLine(root)){
        root.traverseVisible(node=>{
          const handle=gripOf(node);
          if(!handle||!transmits(root,handle)||handle.node!==node)return;
          node.getWorldPosition(world);
          projected.copy(world).project(camera);
          if(projected.z<0||projected.z>1||Math.abs(projected.x)>.95||Math.abs(projected.y)>.91)return;
          const element=document.elementFromPoint(rect.left+(projected.x+1)*rect.width*.5,
            rect.top+(1-projected.y)*rect.height*.5);
          if(element?.closest('a,button,.scene-copy,.work-sign,.top-tools'))return;
          const distance=world.distanceTo(camera.position);
          const rank=(root.userData.focus??0)*2.21+Math.min(handle.radius,1)*.84-
            Math.hypot(projected.x,projected.y)-distance*.106;
          if(rank>score){chosen=root;score=rank;location.copy(world);}
        });
      }
      if(!chosen){
        chosen=scene.getObjectByName('central-engine')!;
        chosen.getWorldPosition(location);location.y+=2.9;
      }
      location.lerp(camera.position,Math.min(.22,.183/Math.max(.01,location.distanceTo(camera.position))));
      faults.jam(chosen,location,'test');
    }
    testing=true;testLabel();faults.arm();
  }
  function key(event:KeyboardEvent){
    if(event.key==='Escape'&&testing&&!scene.userData.ruined){
      repair();event.preventDefault();event.stopImmediatePropagation();return;
    }
    if(event.code==='KeyR'&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!reset.hidden){
      repair();event.preventDefault();
    }
    if(event.key==='Escape'&&(pointer!==-1||selector.armed())){
      cancel();event.preventDefault();event.stopImmediatePropagation();
    }
  }
  const abort=new AbortController();
  const listeners={signal:abort.signal,capture:true};
  const look=bindBlastLook(faults.view,overInterface,abort.signal);
  fly.addEventListener('click',()=>{
    if(testing||scene.userData.cascade||scene.userData.ruined)return;
    flyover=!flyover;
    testLabel();
    const url=new URL(location.href);
    if(flyover)url.searchParams.set('flyover','1');
    else url.searchParams.delete('flyover');
    history.replaceState(history.state,'',url);
  },listeners);
  reset.addEventListener('click',repair,listeners);
  test.addEventListener('click',()=>{
    if(testing)repair();
    else if(import.meta.env.DEV)runTest();
  },listeners);
  reload.addEventListener('click',()=>location.reload(),listeners);
  window.addEventListener('pointerdown',down,listeners);
  window.addEventListener('pointermove',move,listeners);
  window.addEventListener('pointerup',e=>release(e),listeners);
  window.addEventListener('pointercancel',e=>release(e,true),listeners);
  window.addEventListener('lostpointercapture',e=>release(e,true),listeners);
  // Capturing blur also observes focus moving between the two hand buttons.
  window.addEventListener('blur',cancel,{signal:abort.signal});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();},listeners);
  window.addEventListener('orientationchange',cancel,listeners);
  window.addEventListener('hashchange',cancel,listeners);
  window.addEventListener('keydown',key,listeners);
  window.addEventListener('resize',cancel,listeners);
  window.addEventListener('scroll',cancel,listeners);
  // Touch generates pointerleave immediately after pointerup. Keep the
  // release/repair instruction visible for its advertised lifetime.
  html.addEventListener('pointerleave',e=>{
    if(pointer===-1&&e.pointerType!=='touch')clearHover();
  },listeners);
  return {
    active(){return pointer!==-1||!!panel?.active();},
    dock,cancel,repair,resist:stop.resist,load:stop.load,
    tick(dt:number,ready:boolean){
      look.tick(dt);
      live=ready&&!scene.userData.ruined&&!scene.userData.cascade;
      selector.update(live);
      if(grip){
        // Report the posed axle and the ink's actual UV travel, including
        // a clutch dwell. Neither is inferred from movement of the pointer.
        canvas.dataset.shaftAngle=grip.node.rotation[grip.axis].toFixed(6);
        if(target?.web){
          const web=target.root.getObjectByName('Printer · web out');
          if(web instanceof Mesh&&web.material.map)canvas.dataset.paperFeed=web.material.map.offset.y.toFixed(6);
        }
      }
      if(panel){
        panel.update(dt);
        if(scene.userData.walking){
          if(canvas.dataset.shield!==panel.state())canvas.dataset.shield=panel.state();
        }else if(canvas.dataset.shield)delete canvas.dataset.shield;
      }
      if(scene.userData.ruined){
        faults.tick(dt);
        alarm.tick();
        if(reload.hidden&&scene.userData.ruinTime>3.64){
          reload.hidden=false;
          reload.focus({preventScroll:true});
        }
        return;
      }
      test.disabled=!live&&!testing;
      if(!live&&!testing)cancel();
      if(line.primary()||!live)stop.reset();
      else stop.tick(dt,faults.jam);
      for(const b of line.branches){
        const root=b.run.station;
        const hold=target?.root===root&&transmits(root,grip)&&!faults.has(root)?MathUtils.smoothstep(hand.held,.76,stallTime):0;
        root.userData.lineStrain=Math.max(hold,stop.load(root));
      }
      if(grip&&target&&transmits(target.root,grip)&&!scene.userData.crafting&&!faults.has(target.root)){
        hand.held+=dt;
        if(hand.held-dt<1.52&&hand.held>=1.52)sound?.impact('strain',target.point);
        // At 60 Hz 156 increments can sum to 2.5999999999999956.
        // Do not add an accidental 157th tick to the 2.6 s interlock.
        if(hand.held+1e-10>=stallTime){
          faults.jam(target.root,grip.node.getWorldPosition(point));
          message(faultMessage());
        }else if(stop.load(target.root)>.13){
          message(stop.load(target.root)>.52
            ?words('Привод трещит · Отпустите, пока не заклинило','Drive straining · Release to avoid a jam')
            :words('Обратный ход заблокирован · Не давите','Reverse feed locked · Ease off'),280);
        }else if(hand.held>1.05){
          const remaining=(Math.ceil(10*(stallTime-hand.held))/10).toFixed(1);
          message(words('До заклинивания '+remaining.replace('.',',')+' с · Отпустите или продолжайте',
            'Jam in '+remaining+' s · Release or keep turning'),180);
        }
      }
      for(const drive of controls)if(drive.settle(dt))controls.delete(drive);
      for(let i=returning.length-1;i>=0;i--){
        const r=returning[i],t=MathUtils.smootherstep(r.age+=dt,0,r.duration);
        r.item.object.position.lerpVectors(r.from,r.item.rest,t);
        r.item.object.position.y+=r.arc*Math.sin(Math.PI*t);
        r.item.object.quaternion.slerpQuaternions(r.rot,r.item.orientation,t);
        if(t===1){r.item.restore();seated(r.item);returning.splice(i,1);}
      }
      physics.tick(dt);
      faults.tick(dt);
      alarm.tick();
      const status=faults.state();
      if(canvas.dataset.line!==status){
        canvas.dataset.line=status;
        if(status==='ruptured'){
          live=testing=false;
          cancel();reset.hidden=true;test.hidden=true;
          delete html.dataset.cascade;
          html.dataset.ruined='true';
          canvas.dataset.fragments=String(scene.userData.fragments);
          light.intensity=0;
          return;
        }
      }
      const step=faults.stage();
      if(step>=0){
        if(!html.dataset.cascade){
          if(tearing)release();else cancel();
          testing=true;testLabel();
          html.dataset.cascade='true';
        }
        canvas.dataset.cascade=String(step);
        canvas.dataset.failingStation=scene.userData.failingStation??'';
        const status=step===line.stations?words('Перегрузка главного механизма','Main engine overload'):
          words('Цепная реакция','Chain reaction')+' · '+step+' / '+line.stations;
        const guide=faults.view()&&step<5?words(' · Потяните, чтобы осмотреться',' · Drag to look around'):'';
        message(status+guide,260);
      }
      for(const item of loose)if(!item.object.parent){seated(item);loose.delete(item);}
      const damaged=String(faults.count()),scattered=String(loose.size);
      if(canvas.dataset.jams!==damaged)canvas.dataset.jams=damaged;
      if(canvas.dataset.loose!==scattered)canvas.dataset.loose=scattered;
      const hidden=!loose.size&&!faults.count();
      if(reset.hidden!==hidden)reset.hidden=hidden;
      if(!scene.userData.crafting&&!scene.userData.cascade){
        // The carried lamp lights unoccupied gallery bays when the
        // visitor has left a station. Reuse the inspection point light.
        const carried=scene.userData.walking&&power===0;
        const fill=carried?MathUtils.smoothstep(Math.hypot(camera.position.x,camera.position.z+4),6.3,9.7):0;
        light.distance=MathUtils.damp(light.distance,1.14+fill*2.83,10,dt);
        // Hold the lamp off the left shoulder. The raking reflection
        // reveals lid seams and tooling without lifting the far arcade.
        if(carried)light.position.set(-.49,-.095,-.12).applyQuaternion(camera.quaternion).add(camera.position);
        light.intensity=MathUtils.damp(light.intensity,power+fill*1.42,12,dt);
      }else if(!scene.userData.cascade) light.distance=1.14;
      if(!hint.hidden&&performance.now()>hideAt)hint.hidden=true;
      if(hoverPending&&pointer===-1&&performance.now()-lastHover>95){
        hoverPending=false;
        lastHover=performance.now();
        if(scene.userData.walking&&panel){
          aim(hoverX,hoverY);
          const surface=panel.hit(ray);
          if(surface){
            html.dataset.grip='ready';
            message(surface==='glass'?words('Потяните стекло вверх','Slide the glass up'):
              words('Нажать · Запустить цепную реакцию','Press to trigger a chain reaction'));
            return;
          }
        }
        const hit=hitAt(hoverX,hoverY);
        if(!hit){clearHover();return;}
        html.dataset.grip='ready';
        illuminate(hit.point,.114);
        const portable=hit.part.mount?.handling==='carry'||(!hit.link&&hit.part.kind==='tool');
        if(portable||hit.loose)physics.warm();
        if(canForce(hit))message(guide(hit,''));
        else if(transmits(hit.root,hit.link)&&faults.has(hit.root))message(faultMessage());
        else if(hit.loose||portable)message(words('Потяните и отпустите, чтобы бросить','Drag and release to throw'));
        else if(hit.link?.hub.direction)message(guide(hit,projection(hit.link,hit,hoverX,hoverY).arrow));
        else message(words('Тяните, чтобы повернуть · Shift — снять','Drag to adjust · Shift to remove'));
      }
    },
    dispose(){
      abort.abort();cancel();off();
      for(const drive of disconnected.values())drive.stall(false);
      for(const item of loose)item.restore();
      for(const r of returning)r.item.restore();
      physics.dispose();stop.dispose();faults.dispose();
      selector.dispose();dock.remove();hint.remove();reload.remove();
      delete html.dataset.ruined;delete html.dataset.cascade;delete canvas.dataset.blastView;
      light.removeFromParent();light.dispose();
    }
  };
}
