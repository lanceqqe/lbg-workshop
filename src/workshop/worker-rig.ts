import { fabric, loadSwatches } from './textiles';
import { inspection } from './inspection';
import { eyesClosed } from './shift';
import { workerMotion } from './worker-motion';
import { initDynamics } from './joint-dynamics';
import { serviceWalk } from './service-walk';
import { breathing } from './idle';
import { dress } from './dress';
import { fitHarness } from './harness';
import { builds, carriage, stance } from './build';
import { whiskers } from './whiskers';
import { facialResponse, bindJaw, neckFollow, expressionTargets } from './expression';
import { settleHair } from './groom';
import { sleeve } from './sleeve';
import { boot } from './work-leather';
import { workwear, wovenSuit } from './cloth';
import { complexion, loadComplexions } from './complexion';
import { operateHandle, outfit, trades } from './artisans';
import type { Machine } from './bench-mechanism';
import { faceHair } from './face-hair';
import { loadGlove } from './glove-last';
import { headSurface, loadHeads } from './head-surface';
import { sculptFace } from './face-pattern';
import { makeEyes, shadeFace } from './fitter-portrait';
import { textureMaterial } from './material-maps';
import { fitBench } from './bench-fitter';
import { Vector3, MathUtils, Mesh, MeshStandardMaterial, SkinnedMesh, type Bone, type Group, type Object3D } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { finish, group } from './parts';

export async function loadWorkerAsset() {
  try {
    const [{ GLTFLoader }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'),initDynamics()]);
    const [{scene}] = await Promise.all([
      new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}media/mechanic.glb?cast=3`),
      loadComplexions(), loadHeads(), loadGlove(), loadSwatches(),
    ]);
    return scene;
  } catch (error) {
    console.warn('Не удалось загрузить модель рабочего LBG', error);
    return undefined;
  }
}

export function makeRiggedWorkerFactory(asset: Group) {
  return (parent: Object3D, x: number, z: number, heading: number, variant: number, machine?:Machine) => {
    const worker = group(parent, x, 0, z);
    worker.name = 'rigged-mechanic';
    worker.rotation.y = heading;
    const model = clone(asset);
    worker.add(model);
    const bone = (name: string) => model.getObjectByName(name) as Bone;
    const head = bone('head');
    const neck=neckFollow(head);
    const spine = bone('spine');
    const chest = bone('chest');
    const sleeves = (['l', 'r'] as const).map((side, index) => ({
      sign: index === 0 ? 1 : -1,
      upper: bone(side + '_upper_arm'),
      lower: bone(side + '_forearm'),
      hand: bone(side + '_hand'),
    }));

    for(const [i,prefix] of ['l','r'].entries())boot(bone(prefix+'_foot'),i?-1:1,worker,machine?.id??5);
    let drape:ReturnType<typeof outfit>;
    const jacket = variant===3 || machine ? textureMaterial(finish(machine?trades[machine.id].coat:0x424758,0,.91),'tweed',3,3,.021) : undefined;
    const replaced:Mesh[] = [];
    const lids:Mesh[]=[];
    model.traverse((object) => {
      if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
      // Feet and hands use their own lasts. Keep the donor's skeleton.
      if(object.material.name==='Oiled leather' && jacket)replaced.push(object);
      if ((variant===3 || machine) && object.material.name==='Skin'){
        const id=machine?.id??5;
        object.geometry=headSurface(id);
        object.material=object.material.clone();
        object.material.color.setHex(machine?trades[machine.id].skin:0xc58b6a);
        sculptFace(object,id);
        if(object instanceof SkinnedMesh)bindJaw(object,head);
        shadeFace(object,id===5);
        if(machine)expressionTargets(object,id);
        complexion(object,id);
        lids.push(object);
      }
      if ((variant === 3 || machine) && object.material.name === 'Eyes') {
        // Use articulated eyes on the head bone.
        replaced.push(object);
      }
      if (object.material.name !== 'Wool suit') return;
      if (jacket && object instanceof SkinnedMesh) {
        const id=machine?.id??5;
        const dye={1:0x554845,2:0x36474a,4:0x594239,5:0x3c465d,7:0x463a46,9:0x344055}[id];
        const cloth=textureMaterial(finish(dye,.01,.88),'tweed',2,3.8,.013);
        cloth.name='Wool trousers';
        cloth.vertexColors=true;
        fabric(cloth,'worsted',2,3.55,.93);
        fabric(jacket,'worsted',2,1.94,1.16);
        wovenSuit(cloth);
        jacket.name=machine?trades[machine.id].name+' twill':'Indigo jacket';
        dress(object,cloth,jacket,id);
      }
    });
    replaced.forEach(mesh=>mesh.removeFromParent());
    const balance=stance(bone,machine?.id??5);
    if (jacket && !machine) {
      const fit=fitBench(parent,worker,bone,jacket,balance);
      if(lids[0]){
        faceHair(head,lids[0],5);
        whiskers(head,lids[0],5,0x492819);
      }
      return (t:number)=>{fit(t);settleHair(head,t);};
    }
    if(machine)drape=outfit(worker,head,chest,machine.id,false,lids[0]);
    if(machine&&lids[0])faceHair(head,lids[0],machine.id);
    if(machine)fitHarness(worker,chest);
    if(machine && (machine.id===1||machine.id===9) && lids[0])whiskers(head,lids[0],machine.id,trades[machine.id].hair);
    const aim=machine && makeEyes(head,machine.id);
    const feedSide = Math.sign(x*z);
    const feed = sleeves.find(arm=>arm.sign===feedSide)!;
    const clothMotion=machine && jacket && sleeves.map(({upper,lower,hand,sign})=>{
      const working=sign===feedSide;
      const fabric=workwear(jacket,'sleeve',machine.id*10+(working?1:0),machine.id,working);
      if(machine.id===2||machine.id===7)fabric.color.setHex(machine.id===2?0xc9ad84:0xb8b4a5);
      fabric.vertexColors=true;
      return sleeve(upper,lower,hand,fabric,sign,machine.id,working);
    });
    const check=machine?inspection(parent,machine.id):undefined;
    const capture=machine?workerMotion(bone,machine.id):undefined;
    const point=new Vector3(), secondary=new Vector3();
    const fixation=group(worker);
    fixation.name='Operator fixation';
    const solve=machine && sleeves.map(arm=>operateHandle(worker,arm.upper,arm.lower,arm.hand,
      arm===feed?machine.knob:machine.support,arm.sign,false,machine.id));
    return (time: number) => {
      const phase=time*1.12;
      const air=breathing(machine?.id??5,time);
      const {load:effort,lead,weight:brace}=machine?.motion??{load:0,lead:0,weight:0};
      const press=machine?.id===1 || machine?.id===7;
      const walk=machine?serviceWalk(machine.id,time):undefined;
      const cycle=walk?.task.phase??time/6.4;
      const idle=walk?walk.task.pause(.16):{read:0,inspect:0,rest:0};
      const release=idle.rest*(1-.64*effort);
      const away=walk?.release??0;
      const gauge=walk?.gauge??0, stretch=walk?.stretch??0;
      const test=walk&&check?.(walk);
      if(walk&&walk.task.easeGrip>0)walk.hands[feedSide===1?1:0]=walk.task.easeGrip;
      if(test&&walk&&test.release<1){
        walk.hands[test.side===1?0:1]=test.release;
        walk.motion.pitch+=test.force*.042;
      }
      const study=walk?.glove??0;
      if(walk){
        worker.rotation.y=heading+walk.yaw;
        worker.position.x=x+walk.x;
        worker.position.z=z+walk.z;
        worker.userData.handRelease=Math.max(away,walk.task.easeGrip);
        for(const foot of [walk.left,walk.right]){
          foot.x/=worker.scale.x;
          foot.z/=worker.scale.z;
        }
      }
      const captured=walk && away>0?capture?.(walk):undefined;
      const {effort:strength,supply,prepare}=walk?.task??{effort:0,supply:0,prepare:0};
      const load=brace*(1+.58*strength);
      balance(load-.23*release,feedSide,cycle,walk,captured);
      if(capture)spine.rotation.y=0;
      spine.rotation.z=feedSide*(.019-.055*load+.038*supply-.04*idle.inspect+.032*prepare)*(1-away)-.067*(walk?.support??0)+(walk?walk.motion.lean-walk.motion.roll:0);
      spine.rotation.x=.066+(machine?builds[machine.id].lean:0)-.011*air.rib+load*(press?.114:machine?.id===4?.06:.031);
      spine.rotation.x=MathUtils.lerp(spine.rotation.x,.074+(walk?walk.motion.pitch+.119*(walk.style.load-1):0)+.072*(walk?.observe??0)+.026*(walk?.compression??0)-.078*stretch,away);
      chest.rotation.y=feedSide*MathUtils.lerp(.055-.129*lead+.061*supply+.068*idle.read,.11,away)+(walk?walk.motion.shoulders-walk.motion.twist:0)+feedSide*(.14*stretch-.19*study);
      chest.rotation.z=spine.rotation.z*-.43+.029*release*feedSide;
      chest.rotation.x=-.023*air.rib-.028*brace
        +.062*idle.inspect-.055*release-.033*idle.read-.039*prepare-.023*lead*strength;
      if(machine){
        if(captured){
          spine.quaternion.slerp(captured.spine,.78*captured.weight);
          chest.quaternion.slerp(captured.chest,.86*captured.weight);
        }
        if(walk)carriage(spine,chest,machine.id,walk);
        neck.reset();
        machine.focus.getWorldPosition(point);
        point.lerp(machine.glance.getWorldPosition(secondary),.37);
        point.lerp(machine.dial.getWorldPosition(secondary),idle.read*.65);
        point.lerp(machine.inspection.getWorldPosition(secondary),idle.inspect*.82+away*.095);
        if(test&&gauge>0){
          test.point.getWorldPosition(point).lerp(test.dial.getWorldPosition(secondary),test.look);
        }
        head.parent!.worldToLocal(point).sub(head.position);
        const yaw=Math.atan2(point.x,point.z);
        const pitch=Math.atan2(.068-point.y,Math.hypot(point.x,point.z));
        const glance=MathUtils.smoothstep(away,.09,.95)*Math.max(1-gauge,walk?.glance??0);
        head.rotation.set(
          MathUtils.lerp(MathUtils.clamp(pitch*.79,-.38,.48),walk?.tilt??.12,glance),
          MathUtils.lerp(MathUtils.clamp(yaw*.81,-.72,.72),walk?.gaze??0,glance),
          -.036*feedSide+.013*Math.sin(time*1.41+machine.id)+feedSide*(.069*idle.inspect-.035*release),'YXZ',
        );
        if(captured)head.quaternion.slerp(captured.head,.46*captured.weight);
        if(walk)neck.stabilize(walk.gaze,walk.tilt+.055,.69*glance);
        neck.apply();
      }
      if(!solve) for (const [index, arm] of sleeves.entries()) {
        const shift = Math.sin(phase + index * 1.6);
        arm.upper.rotation.set(-.19 + shift * .06, -.15 * arm.sign, -.61 * arm.sign);
        arm.lower.rotation.set(-.63 - brace*.22 + shift * .07, -.15 * arm.sign, -.055 * arm.sign);
        arm.hand.rotation.set(.07, -.11 * arm.sign, .095 * arm.sign);
      }
      drape?.(time);
      solve?.forEach((update,i)=>update(lead-brace,effort*(1-release*(sleeves[i]===feed?.2:.58)),walk?.hands[i]??0,
        sleeves[i].sign*(walk?.motion.arms[i]??0),walk?.returning,time+machine!.id*.67,study,stretch,
        (walk?.motion.hands[i]??0)+(machine!.id===4?.017:0),walk?.style.reach,walk?.joints[i],walk?.swingWeight,captured?.arms[i],
        test&&test.release<1&&test.side===sleeves[i].sign?test.handle:undefined));
      clothMotion?.forEach(update=>update(time));
      if(machine){
        const t=time+machine.id*1.47;
        const closure=eyesClosed(machine.id,time);
        const eyeIdle=walk!.task.pause(0);
        machine.glance.getWorldPosition(point);
        point.lerp(machine.dial.getWorldPosition(secondary),eyeIdle.read*.86);
        point.lerp(machine.inspection.getWorldPosition(secondary),Math.max(eyeIdle.inspect,walk?.observe??0));
        if(walk){
          secondary.set(Math.sin(walk.eyeYaw),1.62-Math.sin(walk.tilt),Math.cos(walk.eyeYaw));
          point.lerp(worker.localToWorld(secondary),MathUtils.smoothstep(away,0,.86));
          if(test&&gauge>0){
            test.point.getWorldPosition(secondary).lerp(test.dial.getWorldPosition(fixation.position),test.eyes);
            point.lerp(secondary,gauge*(1-walk.glance));
          }
        }
        fixation.position.copy(worker.worldToLocal(point));
        const pitch=aim?.(fixation)??0;
        for(const face of lids){
          const w=face.morphTargetInfluences!;
          w[0]=.073+.109*effort+closure*(.927-.109*effort);
          w[1]=(.18+.63*brace+.093*Math.sin(1.83*t)+.21*idle.inspect-.12*release)*(1-closure);
          w[2]=(.31+.19*air.rib+.26*effort)*(1-air.lips);
          w[3]=air.lips*(1-.45*effort);
          w[4]=pitch*(1-w[0]);
          if(walk)facialResponse(face,machine.id,walk,(test?.eyes??0)*gauge,walk.observe,(test?.look??0)*gauge);
        }
        settleHair(head,time);
      }
    };
  };
}
