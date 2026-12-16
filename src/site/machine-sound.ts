import { MathUtils, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { onLine } from '../workshop/manual-drive';
import { benchSound } from '../workshop/sound-events';
import { makeWaterSound, type WaterReading } from './water-sound';
import type { Clip, Voice, createRecordingPlayer } from './recording-player';

type Player = ReturnType<typeof createRecordingPlayer>;
type Take = (...variants: Clip[])=>Clip;
type Pan = (point: Vector3)=>number;
type Loop = (clip:Clip,gain:number,rate?:number,balance?:number,cutoff?:number,offset?:number)=>void;
const {smoothstep,clamp}=MathUtils;
const tau=2*Math.PI;
const reference=['Drive · crank','Mint · ram','Winder · mandrel 1','Test pump · flywheel',
  'Mill · lower roll','Prototype · sidereal movement','Test pump · flywheel',
  'Printer · engraved roller','Recorder · paper','Lathe · drive dogs'];
type Station = {
  root:Object3D; source:Vector3; phase:number; gain:number; distance:number;
  level:number; next:number; voice?:Voice; rate:number; volume:number;
  motion:ReturnType<typeof benchSound>; angle:number; travel:number; index:number; reel?:Object3D;
  playback:number;
};

// A guided move mixes its two endpoints at equal power. In walk mode
// distance alone selects the nearby machines, regardless of the last slide.
export function makeMachineSound(player:Player,take:Take,pan:Pan,loop:Loop,observe?:(row:WaterReading)=>void) {
  let benches:Station[]=[], terminal:Object3D|undefined;
  const water=makeWaterSound(player,take,pan,loop,observe);
  let capsuleSeated=false;
  const point=new Vector3();
  const previous=new Float32Array(3).fill(NaN);
  const arrived=[false,false,false];
  const rails: Array<Voice|undefined>=[];
  const baseLoops:Clip[]=['duplex','indexing','winder','rolling','pressIdle','feedPaper',
    'journal','recorderPaper','paperEdge','spindle','cut'];
  function close(s:Station,seconds=.09){
    s.voice?.fade(seconds);
    s.voice=undefined;
  }
  function reset(){
    for(const s of benches){
      close(s);s.phase=s.angle=s.travel=s.index=NaN;
      s.gain=s.next=s.playback=0;s.reel=undefined;
    }
    for(const clip of baseLoops)loop(clip,0);
    for(const voice of rails)voice?.fade(.065);
    rails.length=0;
    water.reset();
    previous.fill(NaN);capsuleSeated=false;
  }
  function attach(room:Scene){
    benches=reference.map((name,i)=>{
      const root=room.getObjectByName('station-'+(i+1))!;
      const node=root.getObjectByName(name);
      const source=node?node.getWorldPosition(new Vector3()):root.position.clone().setY(root.position.y+1.4);
      if(i===5)source.y+=.39;
      return {root,source,phase:NaN,gain:0,level:0,distance:0,next:0,rate:1,volume:1,
        motion:benchSound(root),angle:NaN,travel:NaN,index:NaN,playback:0};
    });
    water.attach(room,benches.map(s=>s.root));
    terminal=benches[9].root.getObjectByName('Dispatch · capsule');
    capsuleSeated=benches[9].root.userData.focus>.8;
  }

  function delivery(s:Station,dt:number){
    const lathe=s.motion.lathe!;
    const runs:Float32Array=lathe.rig.userData.railProgress;
    // Incoming, newly turned and queued stock can roll simultaneously.
    // During hand dispatch the live piece also travels the third run.
    for(let i=0;i<runs.length;i++){
      const x=runs[i],before=previous[i],dx=x-before;
      previous[i]=x;
      if(!(before>=0)||x<.02)arrived[i]=x>.969;
      const speed=!arrived[i]&&dx>.0001&&dx<.65&&s.gain>.018?dx/dt:0;
      if(speed<=.035){rails[i]?.fade(.078);rails[i]=undefined;continue}
      const piece=lathe.stock[i===2&&lathe.rig.userData.dispatch!==undefined?1:i];
      const side=pan(piece.getWorldPosition(point));
      const rate=clamp(.67+speed*.14,.72,1.33);
      rails[i]??=player.play('rail',0,rate,side,true,6500);
      rails[i]?.adjust(s.gain*clamp(speed*.122,.095,.375),rate,side,6500);
      if(x>.969){
        arrived[i]=true;
        const hit=i===0?take('seat1','seat3'):i===1?take('railEnd','seat2'):take('solid3','solid2');
        player.play(hit,(i===0?.29:i===1?.55:.42)*s.gain,i===1?.91:1,side);
        if(i===1)player.play(take('solid1','solid2'),.455*s.gain,.87,side,false,2600,.042);
      }
    }
    if(terminal){
      const seated=s.root.userData.focus>.8;
      if(seated&&!capsuleSeated&&s.gain>.08){
        const side=pan(terminal.getWorldPosition(point));
        player.play('steam2',.126*s.gain,1.17,side,false,3800);
        player.play('joint2',.195*s.gain,.88,side,false,3600);
      }
      capsuleSeated=seated;
    }
  }

  function running(s:Station,id:number,dt:number,drive:number,held?:Object3D){
    const t=Number(s.root.userData.machinePhase),before=s.phase;
    s.phase=t;
    const powered=onLine(s.root);
    const approaching=!s.voice&&s.gain>.045;
    const moving=t>before && t-before<.48 && (!powered||drive>.01);
    const level=moving&&s.root!==held?s.gain:0;
    const balance=pan(s.source),near=1-smoothstep(s.distance,1.2,5.8);
    const cutoff=1250+near*11600;
    const rate=powered?clamp(drive,.57,1.45):1;
    const crossed=(x:number)=>Math.floor(t-x)>Math.floor(before-x);
    const now=player.time();
    const play=(clip:Clip,volume:number,pitch=1,offset=0)=>{
      close(s,.055);
      s.rate=rate*pitch;s.volume=volume;
      s.voice=player.play(clip,volume*level,s.rate,balance,false,cutoff,offset,offset?{attack:.002}:undefined);
    };
    if(s.voice){
      if(s.gain<.003||held===s.root||(powered?!drive:t===before&&dt>0))close(s);
      else s.voice.adjust(s.volume*s.gain,s.rate,balance,cutoff);
    }
    const {mint,winding,mill,print,recorder,lathe}=s.motion;
    const measured=Number.isFinite(before)&&dt>0&&dt<.32;
    const seconds=Math.max(.001,dt);
    if(id===0)loop('duplex',.176*level,rate*.89,balance,Math.min(cutoff,3700));
    if(mint){
      // A new blank takes the place of the previous one at the cycle seam.
      const x=mint.blank.position.x;
      const velocity=measured&&x>s.travel?(x-s.travel)/seconds:0;
      s.travel=x;
      const feed=clamp(velocity/.44,0,1.35);
      loop('indexing',.164*level*Math.sqrt(feed),.69+.43*feed,pan(mint.blank.getWorldPosition(point)),cutoff);
      if(level>.017&&crossed(.5)){
        // First impacts are 100/175 ms into these press recordings.
        // The return at 330/395 ms stays part of the same stroke.
        const stamp=take('stamp1','stamp2');
        play(stamp,.47,1,stamp==='stamp1'?.09:.165);
      }
    }
    if(winding){
      const {mandrel,guide,turret,engaged,indexing}=winding;
      const angle=mandrel.rotation.x,x=guide.position.x;
      const same=measured&&s.reel===mandrel;
      // The other mandrel becomes the take-up after every half turn.
      // The guide reverses, but the *length* of wire paid out stays positive.
      const rpm=same?Math.abs(angle-s.angle)/seconds/tau*60:0;
      const slide=same?Math.abs(x-s.travel)/seconds:0;
      const wire=clamp(Math.min(rpm/447,slide/.136)*engaged,0,1.45);
      const swap=same?clamp((indexing-s.index)/seconds*.52,0,1):0;
      const gain=moving?s.gain:0;
      const pitch=.58+.545*wire+.18*swap;
      loop('winder',gain*(.338*Math.sqrt(wire)+.073*swap),pitch,balance,Math.min(cutoff,6800),s.playback);
      if(wire||swap)s.playback+=dt*pitch;
      if(same&&s.index<1&&indexing===1&&gain>.017)
        player.play('headLock',.265*gain,1,pan(turret.getWorldPosition(point)),false,6300,.10,{attack:.002});
      s.angle=angle;s.travel=x;s.index=indexing;s.reel=mandrel;
    }
    if(mill){
      const a=mill.roll.rotation.z,delta=a-s.angle;
      const speed=measured&&moving?clamp(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))*2.8/(tau*seconds),0,1.55):0;
      s.angle=a;
      // One continuous hot-rolling take across successive billets. Only
      // the bearing rumble remains when there is air in the nip.
      const load=clamp(mill.pressure,0,1);
      const pitch=.56+.36*speed+.081*load;
      loop('rolling',s.gain*Math.sqrt(speed)*(.047+.312*load),pitch,balance,
        Math.min(cutoff,740+load*5750),s.playback);
      // Coast to a stop, then resume the same take instead of replaying
      // its first transient at each new batch or camera approach.
      if(speed)s.playback+=dt*pitch;
    }
    if(print){
      const angle=print.roller.rotation.x,y=print.carriage.position.y;
      const feed=measured?clamp(Math.abs(angle-s.angle)/seconds/5,0,1.4):0;
      const stroke=measured?clamp(Math.abs(y-s.travel)/seconds/.038,0,1.4):0;
      const automatic=print.shaft.detached?0:level;
      const paper=print.spans.every(m=>m.detached)?0:automatic*feed;
      loop('feedPaper',.141*paper,.66+.4*feed,pan(print.web.getWorldPosition(point)),Math.min(cutoff,9400));
      loop('pressIdle',automatic*(.032+.086*stroke),.76*rate+.22*stroke,balance,Math.min(cutoff,3250));
      // The one complete press pass already contains the closure and return.
      if(automatic>.017&&crossed(.251))play(take('press1','press2'),.435,.955,.213);
      s.angle=angle;s.travel=y;
    }
    if(recorder){
      const {drum,pen,paper,nib,stand,radius,height}=recorder;
      const a=drum.rotation.y,y=pen.position.y;
      const turning=measured&&!stand.detached&&!paper.detached;
      const velocity=turning?Math.abs(a-s.angle)/seconds:0;
      const speed=clamp(velocity/.44,0,1.55);
      const contact=turning&&!nib.detached&&Math.abs(y-drum.position.y)<height/2;
      const slip=contact?Math.hypot(velocity*radius,(y-s.travel)/seconds):0;
      const stroke=slip>.0005?clamp(slip/.057,0,1.6):0;
      const tip=pen.localToWorld(point.set(0,0,radius));
      loop('journal',s.gain*.236*speed,.45+.27*speed,balance,Math.min(cutoff,1760));
      loop('recorderPaper',s.gain*.049*speed,.5+.23*speed,balance,Math.min(cutoff,5200));
      // Only the dry friction of paper under the point was available.
      loop('paperEdge',s.gain*.052*stroke*(1-smoothstep(s.distance,1.55,3.85)),.83+.22*stroke,
        pan(tip),Math.min(cutoff,8950));
      s.angle=a;s.travel=y;
    }
    if(lathe){
      delivery(s,seconds);
      const a=lathe.chuck.rotation.x;
      const spin=measured&&moving?clamp((a-s.angle)/seconds/10.615,0,1.55):0;
      s.angle=a;
      const cut=lathe.stock[1].visible?1-smoothstep(lathe.clearance,.00065,.0036):0;
      const gain=s.gain*Math.sqrt(spin),pitch=.56+.44*spin;
      loop('cut',.355*gain*cut,pitch,pan(lathe.edge.getWorldPosition(point)),Math.min(cutoff,7900));
      loop('spindle',gain*(.27-.233*cut),pitch,balance,Math.min(cutoff,8500));
    }
    if(level<.017 || now<s.next)return;
    if(id===3&&(approaching||crossed(.25)&&Math.floor(t)%2===0)){
      play('piston1',.31,1.075);s.next=now+3.12;
    }
    // The 28-tooth mesh gives the alternating tabletop tick and answer.
    if(id===5&&Math.floor(t*28)>Math.floor(before*28)){
      const even=Math.floor(t*28)%2===0;
      play(even?take('tick','tick2'):take('tock','tock2'),.243,1.18);
      s.next=now+.22;
    }
    if(id===6&&(approaching||crossed(.61)&&Math.floor(t)%2===1)){
      play('piston2',.34,.928);s.next=now+3.5;
    }
  }
  function frame(room:Scene,camera:PerspectiveCamera,position:number,dt:number,held?:Object3D){
    const data=room.userData;
    const disabled=data.ruined||data.cascade;
    const speed=Number(data.lineSpeed??1);
    const walking=data.walking&&!data.crafting;
    let loudest=0;
    for(const [id,s] of benches.entries()){
      const {winding,mint,print,recorder}=s.motion;
      if(winding)winding.mandrel.localToWorld(s.source.set(winding.guide.position.x,0,0));
      else if(mint)mint.ram.getWorldPosition(s.source);
      else if(print)print.roller.getWorldPosition(s.source);
      else if(recorder)recorder.drum.getWorldPosition(s.source);
      const d=s.distance=camera.position.distanceTo(s.source);
      const offset=Math.abs((data.crafting?9:position)-id);
      const directed=Math.sqrt(1-smoothstep(offset,0,1));
      const distance=1/(1+.121*Math.max(0,d-2.16)**2);
      s.level=disabled?0:walking?(1-smoothstep(d,.93,4.12))*distance:directed*distance;
      loudest=Math.max(loudest,s.level);
    }
    for(const [id,s] of benches.entries()){
      const weight=walking?s.level*smoothstep(s.level,loudest*.25,Math.max(.001,loudest*.94)):s.level;
      s.gain=MathUtils.damp(s.gain,weight,disabled?28:11,dt);
      running(s,id,dt,s.root.userData.driveSpeed??speed,held);
    }
    water.frame(camera,position,dt,!!walking,!disabled,!data.lineDamaged&&speed>.04);
  }
  return {frame,reset,attach};
}
