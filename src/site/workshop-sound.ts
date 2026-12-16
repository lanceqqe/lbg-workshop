import { makeMachineSound } from './machine-sound';
import { liftOff, seated } from '../workshop/lens-motion';
import { makeHandlingSound } from './handling-sound';
import { makeSteamSound } from './steam-sound';
import type { Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { WorkshopSound } from '../workshop/sound-events';
import { createRecordingPlayer, type Clip, type Voice } from './recording-player';

const clamp = (x: number, min=0, max=1) => Math.max(min, Math.min(max, x));
const crossed = (before: number, after: number, mark: number) =>
  after > before && Math.floor(after-mark) > Math.floor(before-mark);

// The two hollows below the pumps are the deep spots in terrace.ts.
// Damp stone elsewhere still sounds like stone.
function inPool(p: Vector3) {
  const x = p.x-4.05, z = p.z+4+2.84;
  return Math.hypot(.55*x+.53*z, 1.03*x-1.05*z) < .54 ||
    Math.hypot((p.x+2.01)*.96, (p.z+4-4.27)*1.53) < .54;
}

export function createWorkshopSound() {
  const player = createRecordingPlayer(silence);
  const handling = makeHandlingSound(player,take,pan,p=>listener?.position.distanceTo(p)??2,inPool);
  const loops = new Map<Clip, Voice>();
  const machines=makeMachineSound(player,take,pan,loop);
  const steam=makeSteamSound(player,take,pan);
  const takes = new Map<string, number>();
  let scene: Scene | undefined, listener: PerspectiveCamera | undefined;
  let tower: Object3D | undefined;
  let held: Object3D | undefined;
  let warning: Voice | undefined;
  let exhausting=false, water:Voice|undefined;
  let previous = -1, lastRotor = NaN, lastAir = NaN;
  let state = '', stoppedFor = 0, sinceStrike = Infinity;
  let nextTick = 0, nextWater = 0;
  let nextFault = 0, nextChange = 0;
  let damagedAt:Vector3|undefined, faultStage=0, nextKnock=Infinity;
  let settling:Voice|undefined;
  let live = false;

  function take(...variants: Clip[]) {
    const pool=variants.join('|');
    const index = (takes.get(pool) ?? 0) % variants.length;
    takes.set(pool, index+1);
    return variants[index];
  }
  function pan(p: Vector3) {
    if (!listener) return 0;
    const e = listener.matrixWorldInverse.elements;
    const right = e[0]*p.x+e[4]*p.y+e[8]*p.z+e[12];
    return clamp(right / Math.max(.55, listener.position.distanceTo(p)), -.8, .8);
  }
  function loop(clip: Clip, volume: number, speed=1, balance=0, cutoff=16500, offset=0) {
    let voice = loops.get(clip);
    if (volume < .001) {
      if (voice) { voice.fade(clip==='engine' ? .16 : .105); loops.delete(clip); }
      return;
    }
    if (!voice) {
      voice = player.play(clip, 0, speed, balance, true, cutoff,offset);
      if (!voice) return;
      loops.set(clip, voice);
    }
    voice.adjust(volume, speed, balance, cutoff);
  }
  // Track *every* one-shot in a fault, including clanks already replaced
  // by the next one. Repair must not rewind a healthy, independent shaft.
  function fault(clip:Clip,gain:number,rate=1,balance=0,hz=18000){
    return player.play(clip,gain,rate,balance,false,hz,0,{group:'fault'});
  }
  function clearFault(){
    player.stop('fault');
    damagedAt=settling=water=warning=undefined;
    nextKnock=sinceStrike=Infinity;
    exhausting=false;
    for(const id of ['siren','fire','embers'] as const)loop(id,0);
    stoppedFor=faultStage=nextWater=nextFault=0;
  }
  function repair(){
    clearFault();
    player.stop('handling');
    handling.clear();
    held = undefined;
  }
  function reset(rupture=false) {
    // Burning bearings keep falling after the drive breaks up. Preserve
    // only those two live fire layers until their actual flames die.
    const burning=new Map<Clip,Voice>();
    if(rupture)for(const [key,voice] of loops)
      if(key==='fire'||key==='embers')burning.set(key,voice);
    player.stop(undefined,new Set(burning.values()));
    loops.clear();
    machines.reset();
    steam.reset();
    repair();
    for(const [key,voice] of burning)loops.set(key,voice);
    previous = -1;
    lastRotor = lastAir = NaN;
    state = '';
    nextChange = nextTick = 0;
  }
  function silence() {
    live = false;
    reset();
  }
  function change(position: number,dt:number) {
    const from = previous;
    previous = position;
    if (from < 0 || from === position || player.time() < nextChange) return;
    const base = Math.floor(Math.min(from,position));
    const forward = position > from;
    const through = (mark: number) => forward
      ? from < base+mark && position >= base+mark
      : from > base+mark && position <= base+mark;
    const speed=Math.abs(position-from)/Math.max(.001,dt);
    // Trim the measured pre-roll of each take. A fast change only has
    // room for the landing. Gentle scrubbing makes both contacts audible.
    if (through(forward?seated:liftOff)) {
      const clip=take('latch1','latch2');
      player.play(clip,.42,1,0,false,14800,clip==='latch1'?.164:.129,{attack:.002});
    } else if (speed<2.1&&through(forward?liftOff:seated)) {
      const clip=take('release1','release2');
      player.play(clip,.32,1,0,false,12800,clip==='release1'?.282:.252,{attack:.002});
    } else return;
    nextChange = player.time()+.185;
  }

  const impact: WorkshopSound['impact'] = (kind, point, root) => {
    if (!player.audible()) return;
    const now = player.time(), balance = point ? pan(point) : 0;
    if (kind==='strain') {
      if (now>=nextFault) {
        warning = fault(take('strain','clutch3','wheel2'), .216, .84, balance);
        if(root===tower)fault(take('mesh1','mesh2','mesh3'),.26,.65,balance,3500);
        nextFault = now+1.4;
      }
      return;
    }
    if (kind==='rupture') {
      const sounding=loops.has('siren');
      reset(true);
      if(sounding)fault('sirenStop',.116,.935,-.21,4600);
      // A mine blast carries the initial pressure and the long low decay.
      // The heavy door and scrap in a concrete tank give the machinery a room.
      fault('blast', 1.08, .96,balance*.44);
      player.play('rupture',.63,.734,balance,false,16000,.046,{group:'fault',attack:.002});
      fault('crash', .345, .82, .18);
      return;
    }
    // The actual damaged assembly selects the first clank and its resonance.
    const id=Number(root?.name.split('-')[1]);
    const clank=():Clip=>{
      if(root===tower)return take('iron1','mesh2','iron2');
      if(id===1)return take('seat2','clutch3','seat3');
      if(id===2)return take('stamp2','solid3','stamp1');
      if(id===3)return take('chain2','chain1','joint2');
      if(id===5)return take('barA','iron1','barB');
      if(id===8)return take('clutch4','latch2','clutch1');
      if(id===10)return take('mesh2','joint1','seat1');
      return take('solid1','solid2','solid3');
    };
    if (scene?.userData.cascade) {
      const load=scene.userData.overload??0;
      if (load<.9) {
        fault(clank(),.303,.81,balance,4750);
        fault(take('solid1','solid2','solid3'),.214,.81,balance,2400);
        if(load>.36)fault('grind',.105+.11*load,.79+.25*load,balance,3200);
        nextFault=now+.76;
      }
      return;
    }
    warning?.fade();handling.release();
    damagedAt=point?.clone();faultStage=0;nextKnock=now+.27;
    fault('jam',.404,.87,balance);
    fault(clank(),.42,.86,balance,5900);
    nextFault=now+.65;
  };

  function cooldown(now:number){
    if(!damagedAt||now<nextKnock)return;
    const d=listener?.position.distanceTo(damagedAt)??2;
    const level=clamp(1.12-.107*d,.18,1);
    const balance=pan(damagedAt);
    const knock=faultStage===0?take('iron2','rod3','railEnd'):
      faultStage===1?take('joint1','mesh3','seat2'):take('nut1','chain1','release2','joint2','rim2','creak3');
    settling=fault(knock,level*(faultStage===0?.297:faultStage===1?.22:.131),
      faultStage===0?.794:.905,balance,3700);
    faultStage++;
    nextKnock=now+(faultStage===1?1.04:faultStage===2?2.62:4.38+1.3*Math.sin(now));
  }

  const frame: WorkshopSound['frame'] = (room, camera, position, dt) => {
    if (!player.audible()) { if (live) silence(); return; }
    if (room!==scene) {
      reset();
      scene = room;
      machines.attach(room);
      steam.attach(room);
      tower = room.children.find(s=>s.name==='central-engine');
    }
    live = true;
    listener = camera;
    const data = room.userData;
    const now = player.time(), air = data.airTime as number;
    const line = data.lineState as string;
    const speed = data.lineSpeed as number;
    const focus = data.walking||data.crafting ? 0 : clamp(1-position);
    const distance = Math.hypot(camera.position.x, camera.position.z+4);
    const towerFocus = clamp((5.6-distance)/3.3);
    const near = Math.max(towerFocus,.81*focus);
    const clockFocus = near;
    const rotor = (tower?.userData.rotorAngle ?? 0)/.49;
    if (state!==line) {
      if (line==='braking') { sinceStrike = 0; stoppedFor = 0; }
      if (line==='starting') clearFault();
      if (line==='ruptured') { stoppedFor = 0; water?.fade(); }
      state = line;
    }
    handling.tick(dt);
    machines.frame(room,camera,position,dt,held);
    steam.frame(room,camera,focus);
    if(!data.cascade&&(line==='braking'||line==='stopped'))cooldown(now);
    if(data.cascade){settling?.fade();damagedAt=undefined;}
    const load = Number(data.overload ?? 0);
    const fire = Number(data.firePower ?? 0);
    const burning = Math.min(1,Math.sqrt(fire)*.51);
    // The active fire volumes drive the sound, including their staggered
    // ignition, fall to the floor and burn-out. Leave space for the blast.
    const ruinAge = Number(data.ruinTime ?? 0);
    const duck = line==='ruptured' ? clamp((ruinAge-.32)/1.55,.12,1) : 1;
    loop('siren', data.cascade ? (.158+.133*load)*clamp(1.29-load,.49,1) : 0,.935,-.21,4750);
    loop('fire', .415*burning*duck,.925,.08,8900);
    loop('embers', .72*burning*duck,1.02,-.16,13300);
    if (data.cascade && water) { water.fade(.055); water=undefined; }
    if (!data.walking && !data.crafting && !data.cascade && !data.ruined) change(position,dt);
    if (line==='braking' || line==='stopped') {
      const before = sinceStrike;
      sinceStrike += dt;
      if (before<.58 && sinceStrike>=.58) {
        // The second plume is at the actual pressure release selected by
        // the fault controller, often on the far side of the tower.
        const outlet=data.smoke?.[1];
        if(outlet?.w>0)fault(take('steam1','steam2'),.235,.78,pan(outlet));
      }
    }
    if (data.cascade && (data.overload ?? 0)>.55 && !exhausting) {
      exhausting = true;
      fault('vent',.154,1.08,steam.nearestRelease(camera));
    }
    if (!data.cascade) exhausting = false;
    const coasting = line!=='ruptured' && line!=='stopped' && speed>.01;
    const motion = coasting && held!==tower ? clamp(speed,0,1.15) : 0;
    loop('hall', data.ruined?0:.145);
    loop('engine', (.118+near*.30)*motion, clamp(speed,.36,1.5), tower ? pan(tower.position)*.72 : 0, 680+near*3600);
    if (coasting) {
      if (clockFocus>.15 && !data.cascade && Math.floor(rotor/1.12)>Math.floor(lastRotor/1.12) && now>=nextTick && held!==tower) {
        const even = Math.floor(rotor/1.12)%2===0;
        player.play(even ? take('tick','tick2') : take('tock','tock2'), .28*clockFocus, 1,.1);
        nextTick = now+.46;
      }
      if (near>.32 && crossed(lastAir/17,air/17,.32)) player.play('wind',.095*near,1,-.21);
    } else {
      stoppedFor += dt;
      if (line==='stopped' && !data.cascade && stoppedFor>=2.09 && now>=nextWater) {
        water=fault(take('drop2','drop4','drop3','drop1'),.195,1,damagedAt?pan(damagedAt):-.28);
        nextWater=now+7.8+2.46*Math.sin(now*1.937);
      }
    }
    lastRotor=rotor; lastAir=air;
  };
  return {
    frame, impact, repair, reset, contact:handling.contact, move:handling.move, step:handling.step,
    grab(...args:Parameters<WorkshopSound['grab']>) {
      const [root,,item]=args;
      held=item.drive?.hub.direction && !scene?.userData.crafting ? root : undefined;
      handling.grab(...args);
    },
    release() { held=undefined; handling.release(); warning?.fade(.09); },
    debris:handling.debris,
    available: player.available,
    toggle: player.toggle,
    volume: player.volume,
    dispose: player.dispose,
  } satisfies WorkshopSound & Pick<typeof player, 'available'|'toggle'|'volume'|'dispose'>;
}
