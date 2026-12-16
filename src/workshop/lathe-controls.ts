import { LatheGeometry, MathUtils, Mesh, Vector2, type Material, type Object3D } from 'three';
import { bead, casting, screw, turned } from './foundry';
import { batchRigid, brass, cylinder, dark, edge, finish, group, place, steel } from './parts';
import { type ManualDrive } from './manual-drive';

const half=Math.PI/2;
const {smoothstep}=MathUtils;
export type LatheStep='blank'|'clamp'|'cut'|'fit'|'ready';
const controls=new WeakMap<Object3D,ReturnType<typeof mount>>();
export const latheControls=(rig:Object3D)=>controls.get(rig)!;

export function makeLatheTools(rig:Object3D,shaft:Mesh,hood:Object3D,enamel:Material,
  profile:(f:number)=>number,drive?:ManualDrive){
  const tools=mount(rig,shaft,hood,enamel,profile,drive);
  controls.set(rig,tools);
  return tools.pose;
}

// Four separate pieces close radially round the two machined journals.
// The split allows a bearing to seat between shoulders wider than its bore.
// They stay parented to the actual spindle, including its trip to the governor.
function mount(rig:Object3D,stock:Mesh,hood:Object3D,enamel:Material,
  profile:(f:number)=>number,drive?:ManualDrive) {
  function signal(color:number){
    const material=finish(color,.78,.28);
    material.emissive.setHex(0xff9f37);
    material.emissiveIntensity=0;
    return material;
  }
  const inlay={blank:signal(0xd2a055),clamp:signal(0xb5522c),cut:signal(0xcf9d58),
    fit:signal(0xca8c44),ready:signal(0xc15d32)};
  const fixed=group(rig);
  fixed.name='Lathe · control bearings';
  const pivot=(parent:Object3D,x:number,y:number,z:number,r:number,m:Material,d=.018)=>
    cylinder(parent,r,d,m,x,y,z,56).rotateX(half);
  // Dial key on the inclined face of the gravity hopper.
  const key=group(rig,0,.902,-.333);
  key.rotation.x=Math.atan2(.32,.239)-half;
  const gate=group(key,0,0,.169);
  gate.name='Lathe · hopper key';
  pivot(key,0,0,.158,.099,brass);
  pivot(key,0,0,.166,.086,steel,.008);
  bead(gate,.076,.007,inlay.blank,0,0,.006);
  casting(gate,.143,.03,.033,.01,inlay.blank,0,0,.023);
  pivot(gate,0,0,.04,.021,brass);
  screw(gate,0,0,.051,.011,.44);
  for(const s of [-1,1]){
    for(let i=0;i<5;i++)casting(key,.009,.044-i*.005,.008,.003,brass,s*(.13+.024*i),0,.159);
    screw(key,.296*s,0,.157,.014,s*.63);
  }
  batchRigid(gate);
  // Eccentric locking lever, mounted just above the headstock journal.
  const lock=group(rig,-.552,.571,.238);
  lock.name='Lathe · centre lock';
  pivot(fixed,-.552,.571,.197,.062,brass,.058);
  pivot(fixed,-.552,.571,.228,.045,dark,.012);
  pivot(lock,0,0,0,.037,inlay.clamp,.027);
  casting(lock,.036,.137,.026,.008,brass,0,.074,0);
  turned(lock,[[0,.087],[.019,.087],[.024,.11],[.029,.146],[.024,.17],[0,.18]],
    inlay.clamp,0,0,0);
  for(const h of [.097,.165])bead(lock,h<.1?.021:.025,.004,edge,0,h,0).rotation.x=half;
  screw(lock,0,0,.015,.017,-.2);
  batchRigid(lock);
  // A front-facing carriage handwheel remains accessible even on a phone.
  const wheel=group(rig,.619,.288,.383);
  wheel.name='Lathe · carriage handwheel';
  pivot(fixed,.619,.288,.258,.049,dark,.183);
  for(const z of [.214,.321,.343])pivot(fixed,.619,.288,z,.055,brass,.014);
  pivot(wheel,0,0,0,.041,steel,.086);
  bead(wheel,.149,.015,inlay.cut);
  bead(wheel,.132,.007,brass);
  for(let i=0;i<6;i++){
    const spoke=group(wheel);
    spoke.rotation.z=i*Math.PI/3;
    casting(spoke,.019,.124,.021,.005,enamel,0,.081);
    casting(spoke,.007,.077,.005,.002,brass,0,.076,.011);
    screw(spoke,0,.123,.012,.006,.42*i);
  }
  pivot(wheel,0,0,.043,.033,inlay.cut,.012);
  screw(wheel,0,0,.051,.015,.35);
  pivot(wheel,.129,0,.031,.011,edge,.056);
  turned(wheel,[[.011,0],[.021,.009],[.017,.044],[.021,.077],[.012,.086],[0,.086]],
    inlay.cut,.129,0,.046,36).rotation.x=half;
  batchRigid(wheel);
  // The actual escapement is linked to a short lever outside the left rail.
  const lever=group(rig,-.776,.208,.463);
  lever.name='Lathe · dispatch lever';
  casting(fixed,.105,.149,.074,.012,enamel,-.776,.143,.305);
  pivot(fixed,-.776,.208,.391,.041,steel,.134);
  for(const z of [.348,.44])pivot(fixed,-.776,.208,z,.053,brass,.024);
  pivot(lever,0,0,.019,.046,steel,.036);
  casting(lever,.033,.225,.026,.008,brass,0,.117,.025);
  pivot(lever,0,.214,.057,.027,edge,.083);
  turned(lever,[[0,0],[.031,0],[.038,.014],[.031,.057],[.035,.095],[.024,.109],[0,.111]],
    inlay.ready,0,.214,.089).rotation.x=half;
  bead(lever,.037,.005,inlay.ready,0,0,.039);
  screw(lever,0,0,.042,.016);
  batchRigid(lever);
  const split=group(stock);
  split.name='Lathe · split bearing shells';
  const jaws=group(rig);
  jaws.name='Lathe · bearing press';
  const slides:((open:number)=>void)[]=[];
  for(const s of [-1,1]){
    const x=s*.07625;
    // The press reaches each neck from behind. Park the two rams clear of
    // both the gravity-fed blank and the cutter's full swept volume.
    casting(fixed,.043,.464,.033,.009,enamel,x,.425,-.408);
    casting(fixed,.056,.12,.061,.008,steel,x,.139,-.394);
    for(const dir of [-1,1]){
      const cheek=group(split,0,x,0);
      const die=group(jaws,x,.456,0);
      const bore=(d:number)=>profile((x+d)/.61+.5)+.001;
      const shape=[[-.019,bore(-.019)],[-.019,.064],[-.016,.071],[-.012,.071],
        [-.01,.066],[.01,.066],[.012,.071],[.016,.071],[.019,.064],[.019,bore(.019)]];
      for(let j=1;j<=16;j++){const h=.019-.038*j/16;shape.push([h,bore(h)]);}
      const shell=new LatheGeometry(shape.map(([y,r])=>new Vector2(r,y)),40,dir>0?Math.PI:0,Math.PI);
      place(cheek,new Mesh(shell,inlay.fit));
      const band=new LatheGeometry([new Vector2(.0662,-.008),new Vector2(.0662,.008)],40,dir>0?Math.PI:0,Math.PI);
      place(cheek,new Mesh(band,steel));
      pivot(die,0,dir*.086,-.194,.012,brass,.39);
      casting(die,.051,.028,.044,.006,steel,0,dir*.085,0);
      pivot(die,0,dir*.085,.021,.011,inlay.fit,.008);
      batchRigid(die);
      slides.push(open=>{cheek.position.x=-dir*open;die.position.y=.456+dir*open;});
    }
  }
  // An extra pair of stays ties the rear slide columns to the bed.
  for(const h of [.213,.609])casting(fixed,.203,.03,.096,.008,brass,0,h,-.397);
  batchRigid(fixed);
  drive?.bind(wheel,3,'z',.165).bind(lock).bind(gate).bind(lever).bind(jaws);
  const pick:Record<LatheStep,Object3D[]>={
    blank:[gate,hood],clamp:[lock,rig.getObjectByName('Lathe · drive dogs')!],
    cut:[wheel],fit:[jaws,split],ready:[lever],
  };
  return {
    pick,
    signal(active?:LatheStep,power=0){
      for(const id of Object.keys(inlay) as LatheStep[]){
        inlay[id].emissiveIntensity=id===active?power:0;
      }
    },
    pose(u:number,engaged:number,sending:number|undefined){
      const fed=smoothstep(u,.857,.913)-smoothstep(u,.926,.992);
      gate.rotation.z=-1.52*fed;
      lock.rotation.z=-.42+1.23*engaged;
      wheel.rotation.z=6*Math.PI*u+(drive?.backlash??0);
      const released=rig.userData.cutPhase===undefined?smoothstep(u,.654,.71)-smoothstep(u,.819,.865):
        sending===undefined?0:smoothstep(sending,0,.32)-smoothstep(sending,1.12,1.52);
      lever.rotation.z=-.49-.82*released;
      const fit=rig.userData.fit as number|undefined;
      split.visible=fit!==undefined;
      jaws.visible=fit!==undefined&&fit<1;
      if(fit!==undefined){
        const open=.131*(1-smoothstep(fit,.04,.56));
        for(const slide of slides)slide(open);
        split.position.z=-.32*(1-smoothstep(fit,-1,0));
        jaws.position.z=split.position.z-.35*smoothstep(fit,.66,1);
      }
    },
  };
}
