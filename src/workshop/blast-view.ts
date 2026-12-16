import { Euler, MathUtils, type PerspectiveCamera, type Vector3 } from 'three';

// Capture the player's actual eye and lens once, including the decentered
// station view, the close-up at the bench or the wider walking lens.
export function firstPersonBlast(eye:PerspectiveCamera,walking:boolean){
  const position=eye.position.clone(),rotation=eye.quaternion.clone();
  const angles=new Euler().setFromQuaternion(rotation,'YXZ');
  const lens=eye.projectionMatrix.clone();
  const centred=lens.elements[8]===0&&!!eye.view?.offsetX;
  let aspect=eye.aspect,fov=eye.fov;
  return {
    turn(yaw:number,pitch:number){
      angles.y+=yaw;
      angles.x=MathUtils.clamp(angles.x+pitch,-1.4,1.4);
      rotation.setFromEuler(angles);
    },
    apply(){
      // Scene animation still runs during the overload. Reapply the eye
      // before each draw so the route and impact shake never move its base.
      eye.position.copy(position);
      eye.quaternion.copy(rotation);
      if(eye.aspect!==aspect||eye.fov!==fov){
        aspect=eye.aspect;fov=eye.fov;
        eye.updateProjectionMatrix();
        lens.copy(eye.projectionMatrix);
        const m=lens.elements;
        if(centred||walking)m[8]=m[9]=0;
        if(walking){
          m[5]=1/Math.tan((aspect<1?72:62)*Math.PI/360);
          m[0]=m[5]/aspect;
        }
      }
      eye.projectionMatrix.copy(lens);
      eye.projectionMatrixInverse.copy(lens).invert();
      eye.updateMatrixWorld(true);
    },
  };
}

// Apply only after restoring the base pose each frame, in either mode.
export function pressureKick(eye:PerspectiveCamera,origin:Vector3){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const amplitude=.033/Math.hypot(1,eye.position.distanceTo(origin)*.23);
  return (age:number)=>{
    if(reduced.matches||age>=1.48)return;
    const attack=amplitude*(1-Math.exp(-112*age));
    const shock=attack*Math.exp(-6.1*age);
    const rumble=attack*.37*Math.exp(-2.64*age)*(1-MathUtils.smoothstep(age,.81,1.48));
    eye.rotateX(shock*(Math.sin(47*age)+.37*Math.sin(69*age))+rumble*Math.sin(14.6*age));
    eye.rotateY(-.31*shock*Math.sin(39*age)+.44*rumble*Math.sin(11.45*age));
    eye.rotateZ(.43*shock*Math.sin(31*age)-.53*rumble*Math.sin(17.2*age));
  };
}

export type BlastView=ReturnType<typeof firstPersonBlast>;

// The player's hands are free as soon as the overload starts. Look input
// remains available after the debris settles and never operates a machine.
export function bindBlastLook(view:()=>BlastView|undefined,overUI:(e:Event)=>unknown,signal:AbortSignal){
  let pointer=-1,previousX=0,previousY=0,capture:Element|undefined;
  const held=new Set<string>();
  const options={capture:true,signal};
  function release(){
    if(pointer===-1)return;
    const id=pointer;
    pointer=-1;
    if(capture?.hasPointerCapture(id))capture.releasePointerCapture(id);
    capture=undefined;
    delete document.documentElement.dataset.looking;
  }
  function reset(){release();held.clear();}
  window.addEventListener('blur',reset,options);
  window.addEventListener('contextmenu',e=>{if(view()&&!overUI(e))e.preventDefault();},options);
  window.addEventListener('pointerdown',e=>{
    if(!view()||pointer!==-1||overUI(e)||e.ctrlKey||e.metaKey||
       (e.button!==0&&e.button!==2)||!(e.target instanceof Element))return;
    pointer=e.pointerId;previousX=e.clientX;previousY=e.clientY;
    capture=e.target;
    capture.setPointerCapture(pointer);
    document.documentElement.dataset.looking='true';
    e.preventDefault();
  },options);
  window.addEventListener('pointermove',e=>{
    if(e.pointerId!==pointer)return;
    const rate=e.pointerType==='touch'?.0063:.0041;
    view()?.turn((previousX-e.clientX)*rate,(previousY-e.clientY)*rate);
    previousX=e.clientX;previousY=e.clientY;
  },options);
  for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)
    window.addEventListener(type,e=>{if(e.pointerId===pointer)release();},options);
  window.addEventListener('keydown',e=>{
    if(!view()||!e.code.startsWith('Arrow')||e.ctrlKey||e.metaKey||e.altKey)return;
    e.preventDefault();held.add(e.code);
  },options);
  window.addEventListener('keyup',e=>held.delete(e.code),options);
  signal.addEventListener('abort',reset,{once:true});
  return {reset,tick(dt:number){
    if(!held.size)return;
    const yaw=Number(held.has('ArrowLeft'))-Number(held.has('ArrowRight'));
    const pitch=Number(held.has('ArrowUp'))-Number(held.has('ArrowDown'));
    view()?.turn(yaw*dt*1.85,pitch*dt*1.32);
  }};
}
