import type { Vector3 } from 'three';
import type { PickedPart } from '../workshop/picked-part';
import type { AcousticRole } from '../workshop/parts-index';
import type { Grip } from '../workshop/manual-drive';
import { impactStrength, type WorkshopSound } from '../workshop/sound-events';
import type { Clip, Voice, createRecordingPlayer } from './recording-player';

type Player = ReturnType<typeof createRecordingPlayer>;
type Take = (...variants: Clip[]) => Clip;
const clamp = (v:number, low=0, high=1) => Math.max(low,Math.min(high,v));

// Classify a complete object, not the material of whichever triangle the ray
// happened to hit. A brass label and the spine belong to the same book.
function body(part: PickedPart) {
  if (part.acoustic) return part.acoustic;
  if (part.tool) return part.tool;
  const name = part.object.name;
  if (/\bweb (in|out)\b/i.test(name)) return 'paper';
  if (/\bbearings?\b|journal set/i.test(name)) return 'bearing';
  if (/engraved roller|feed roller/i.test(name)) return 'roller';
  if (/Recorder · paper|Printer · (supply|take-up)/i.test(name)) return 'paperRoll';
  if (/Metering float/i.test(name)) return 'float';
  if (/Meter · fittings|\bband\b/i.test(name)) return 'collar';
  if (/\bnib\b/i.test(name)) return 'nib';
  if (/Store · book/i.test(name)) return 'book';
  if (part.kind==='drawer' || /drawer|cabinet front/i.test(name)) return 'drawer';
  if (/Store · case|wood|trim|frame|desk|walnut/i.test(name)) return 'case';
  if (/telescope/i.test(name)) return 'optics';
  if (/coil/i.test(name)) return 'coil';
  if (/armillary/i.test(name)) return 'armillary';
  if (/jars|dial|\bmeter\b|lamp|glass|gauge|globe|lens|column/i.test(name)) return 'glass';
  if (/lever|terminal|switch|button|lock|key/i.test(name)) return 'switch';
  if (/wheel|rotor|gear|mandrel|crank|weights|impeller|spindle/i.test(name)) return 'wheel';
  if (/instrument|housing|bed|vessel|cylinder|receiver/i.test(name)) return 'housing';
  if (part.kind==='screw' || part.half.length()<.046) return 'screw';
  if (/washer|\bring\b|plate|disc|scale/i.test(name)) return 'disc';
  const {x,y,z}=part.half, size=part.half.length();
  if (Math.max(x,y,z)>.915*size) return 'rod';
  if (Math.min(x,y,z)<size*.118) return 'disc';
  if (part.kind==='knob'||size<.115) return 'knob';
  return size>.37 ? 'housing' : 'casting';
}

function mechanism(drive?: Grip, part?: PickedPart, role?:AcousticRole) {
  const name=drive?.node.name ?? part?.object.name ?? '';
  if(role==='roller'||role==='paperRoll'||role==='paper')return 'roller';
  if(role==='float'||role==='nib'||role==='screw')return 'fine';
  if(role==='bearing'||role==='collar')return 'fitting';
  if (drive?.node.parent?.name==='Prototype · sidereal movement') return 'clockwork';
  if (/valve|isolator|stop wheel/i.test(name)) return 'valve';
  if (/vice|lead screw|carriage handwheel/i.test(name)) return 'screwDrive';
  if (/hand control|lever|crank|hopper key|centre lock|press$/i.test(name)) return 'lever';
  if (/flywheel|rotor|impeller|governor|distributor|piston/i.test(name)) return 'flywheel';
  if (/Tower · |Gear · /i.test(name)) return 'gear';
  if (/pressure|reading|needle|dial|\bmeter\b|lamp|pointer|hand$|glass/i.test(name)) return 'fine';
  if (/reel|roller|spindle|drum|conveyor|mandrel|stock/i.test(name)) return 'roller';
  if (drive?.hub.direction||drive && drive.radius>=.14) return 'gear';
  return part?.kind==='screw' ? 'fine' : 'fitting';
}

// One continuous take per moving assembly. Short contacts below follow the
// travel of the handle independently of the pitch of the rotating part.
type Motion = { clip: Clip; rate: number; gain: number; cutoff: number };
const rotation: Partial<Record<ReturnType<typeof mechanism>, Motion>> = {
  flywheel:  { clip:'grind',     rate:.64, gain:.255, cutoff:2450 },
  valve:     { clip:'valveStem', rate:.49, gain:.144, cutoff:3150 },
  lever:     { clip:'linkage',   rate:.73, gain:.221, cutoff:3650 },
  screwDrive:{ clip:'threads',   rate:.81, gain:.245, cutoff:4400 },
  gear:      { clip:'pinion',    rate:.72, gain:.255, cutoff:5150 },
  roller:    { clip:'spindle',   rate:.72, gain:.160, cutoff:5150 },
};

export function makeHandlingSound(player: Player, take: Take, pan: (p: Vector3)=>number,
  distance: (p: Vector3)=>number, inPool: (p: Vector3)=>boolean) {
  let drive: ReturnType<typeof mechanism>='fitting';
  let object: ReturnType<typeof body> | undefined;
  let resisted=false, opened=false, travel=0, next=0, lastMove=-1;
  let paper:Voice|undefined, friction:Voice|undefined;
  // All substeps in a draw compete on predicted level at the ear. Keep
  // only the loudest four, even when hundreds of fragments hit together.
  const queue:{score:number;play:(gain:number)=>void}[]=[];
  let load=0,debrisDelay=0;
  let fragment:typeof queue[number]|undefined;
  function enqueue(score:number,play:(gain:number)=>void){
    if(queue.length===4&&score<=queue[3].score)return;
    queue.push({score,play});
    queue.sort((a,b)=>b.score-a.score);
    if(queue.length>4)queue.pop();
  }
  function clear(){queue.length=0;load=debrisDelay=0;fragment=undefined;release();}
  const heavy = () => drive==='valve'||drive==='flywheel'||drive==='screwDrive'||drive==='lever'||drive==='gear';

  function release() {
    travel=next=0; lastMove=-1;
    resisted=opened=false;
    drive='fitting'; object=undefined;
    paper?.fade(.105); paper=undefined;
    friction?.fade(.09); friction=undefined;
  }
  function tick(dt:number) {
    // Select the loudest real landing per short simulation interval.
    // This also bounds the event rate on 120 Hz displays.
    debrisDelay-=dt;
    if(fragment&&debrisDelay<=0){
      enqueue(fragment.score,fragment.play);
      fragment=undefined;debrisDelay=.082;
    }
    load*=Math.exp(-dt*14);
    for(const event of queue){
      event.play(1/(1+load));
      load+=event.score*.84;
    }
    queue.length=0;
    if (friction && player.time()-lastMove>.115) {
      friction.fade(.112);
      friction=undefined;
    }
  }
  const grab:WorkshopSound['grab']=(_root,point,item)=>{
    release();
    const {part,drive:link,web,surface}=item;
    const role=part?.acoustic??item.acoustic;
    drive=mechanism(link,part,role);
    object=web?'paper':part?body(part):role;

    if (!player.audible()) return;
    const balance=pan(point);
    const touch=(clip:Clip,gain=.32,rate=1,hz=9200,offset=0,decay?:number)=>
      player.play(clip,gain,rate,balance,false,hz,offset,{group:'handling',hold:.122,decay});
    const floor=surface==='stone';
    const scale=part ? clamp(1.07-part.half.length()*.56,.73,1.09) : 1;
    switch (object) {
      case 'silent':return;
      case 'paper': touch('paper1',.218,1.09); break;
      case 'paperRoll': touch(take('paper2','paper3'),.215,scale*.92,6700,.095); break;
      case 'roller': touch(take('grip3','grip1','lift6'),.36,scale*.89,5150); break;
      case 'bearing': touch(take('lift4','grip2','grip3'),.28,scale*.88,4850); break;
      case 'collar': touch(take('lift5','grip2'),.214,scale,5500); break;
      case 'float': case 'nib': touch(take('lift5','lift2'),.152,1.14,6100,0,.117); break;
      case 'book': touch(floor?take('binding3','binding4'):take('binding1','binding2'),.26,scale,4400,floor?.095:.09,.19); break;
      case 'drawer': touch(floor?take('box2','box3'):take('toolsOut','drawerPull','box6'),.34,scale); break;
      case 'case': touch(take('woodTap','woodStop'),floor?.214:.255,scale,3350,0,.12); break;
      case 'wrench': touch(floor?take('grip2','lift6','grip1'):take('grip1','grip3','lift6'),.385,scale*.93,5800); break;
      case 'driver': touch(take('lift1','lift3','lift4'),.33,scale); break;
      case 'dividers': touch(take('grip2','lift5'),.27,1.06); break;
      case 'compass': touch(take('lift5','pinch1','lift2'),.29,1.12); break;
      case 'caliper': touch(take('lift6','grip3','lift2'),.33,.85); break;
      case 'screw': touch(take('pinch1','pinch2','lift5'),.25,1.07); break;
      case 'glass': touch(take('rim2','rim4','rim3'),.26,scale); break;
      case 'optics': touch(take('joint2','seat3','lift2'),.31,scale); break;
      case 'coil': touch(take('chain1','box5','lift4'),.31,scale,4900); break;
      case 'armillary': touch(take('chain3','grip2','chain2'),.29,scale); break;
      case 'switch': touch(take('release1','release2','slack'),.29,1.12); break;
      case 'wheel': touch(take('box1','box3','box6'),.39,scale*.82,3600); break;
      case 'housing': touch(floor?take('box2','box3','box1'):take('box4','box5','box6'),.34,scale,4900); break;
      case 'disc': touch(take('pinch2','chain1','grip3'),.27,scale); break;
      case 'rod': touch(take('lift4','lift1','joint1'),.31,scale); break;
      case 'knob': touch(take('lift2','pinch2','lift3'),.25,scale); break;
      case 'casting': touch(take('box5','box2','box1'),.29,scale); break;
      default:
        if (drive==='clockwork') touch(take('pinch1','pinch2','lift5'),.202,1.19);
        else if (drive==='valve') touch(take('seat1','seat2'),.245,.84,3400);
        else if (drive==='flywheel') touch(take('box4','box6','box2'),.315,.72,3300);
        else if (drive==='screwDrive') touch(take('joint1','joint2'),.30,.84,4650);
        else if (drive==='lever') touch(take('woodTap','woodStop'),.32,.92);
        else if (drive==='roller') touch(take('grip3','lift2'),.26,.83);
        else if (drive==='gear') touch(take('box3','box5','grip1'),.28,.8,4300);
        else touch(take('pinch1','lift5','pinch2'),.225,1.13);
    }
  };

  const move:WorkshopSound['move']=(kind,amount,point)=>{
    if (!player.audible()||object==='silent') return;
    const now=player.time(), balance=pan(point);
    if(object==='paper'&&kind!=='paper'&&kind!=='blocked'){
      if(kind==='turn'&&Math.abs(amount)>.008&&now>=next){
        player.play('paper1',.16,1.15,balance);
        next=now+.21;
      }
      return;
    }
    if(kind==='lift'){
      player.play('steam1',.237,.76,balance,false,4250);
      player.play('slide',.315,1.02,balance,false,3900);
      return;
    }
    if (kind==='button' || kind==='lock') {
      player.play(kind==='button'?'latch2':take('latch1','release2'),.42,.89,balance);
      return;
    }
    if (kind==='remove') {
      if (object==='wheel'||object==='rod'||object==='housing'||object==='roller') player.play('remove',.195,.86,balance,false,4700);
      else if (object==='switch'||object==='knob') player.play(take('latch2','tooth1'),.215,1.08,balance);
      else if (object==='screw') player.play(take('tooth2','slack'),.17,1.17,balance);
      return;
    }
    if (kind==='slide'||kind==='guard') {
      travel+=Math.abs(amount);
      if (!opened && travel>.008) {
        player.play(kind==='guard'?'slide':'drawerPull',.27,1.21,balance,false,6900,
          kind==='guard'?.55:0);
        opened=true;
      }
      return;
    }
    if (kind==='blocked') {
      if (!resisted && amount>.001) {
        resisted=true; paper?.fade(.04); friction?.fade(.06); friction=undefined;
        player.play(heavy()?take('seat2','seat3','clutch4'):'slack',.37,heavy()?.75:1,balance);
      }
      return;
    }
    resisted=false;
    const delta=Math.abs(amount);
    travel+=delta;
    const motion=rotation[drive];
    if (kind==='turn' && motion && delta>.0007) {
      const velocity=clamp(delta/Math.max(.012,now-lastMove),0,9);
      lastMove=now;
      const rate=motion.rate+velocity*(drive==='valve'?.025:.043);
      const gain=motion.gain+.011*velocity;
      friction??=player.play(motion.clip,0,rate,balance,true,motion.cutoff);
      friction?.adjust(gain,rate,balance,motion.cutoff);
    }
    if (now<next||travel<(kind==='paper'?.045:heavy()?.108:.142)) return;
    if (kind==='paper') {
      paper?.fade(.034);
      paper=player.play(travel>.5?'paper3':travel>.18?'paper2':'paper1',.38,clamp(.88+travel*.2,.9,1.23),balance);
      next=now+.19;
    } else if (drive==='valve') {
      player.play(take('wheel1','wheel3','wheel2','seat3'),.34,.77,balance,false,4300);
      player.play(take('creak1','creak2','creak4'),.106,.63,balance,false,3950);
      next=now+.39;
    } else if (drive==='flywheel'||drive==='gear') {
      const slow=drive==='flywheel';
      player.play(slow?take('mesh1','mesh2','mesh3'):take('joint1','clutch1','joint2'),
        slow?.365:.315,slow?.665:.85,balance,false,slow?2680:4650);
      next=now+(slow?.48:.36);
    } else if (drive==='lever'||drive==='screwDrive') {
      player.play(drive==='lever'?take('clutch1','clutch4','clutch2','clutch3'):take('wheel2','joint2','wheel3'),
        .325,.825,balance,false,3850);
      next=now+.39;
    } else if (drive==='roller') {
      player.play(take('joint2','lift4','joint1'),.26,.91,balance); next=now+.34;
    } else if (object==='switch') {
      player.play(take('latch1','release1','latch2'),.29,1.03,balance); next=now+.27;
    } else if (object==='screw'||object==='knob') {
      player.play(take('creak3','tooth1','creak4','tooth2'),.218,.94,balance,false,6300); next=now+.195;
    } else if (drive==='clockwork') {
      player.play(take('tick2','tooth2','tock2','tooth1'),.226,1.255,balance,false,6300);
      next=now+.164;
    } else if (drive==='fine') {
      player.play(take('tooth2','pinch2','tooth1','pinch1'),.219,1.12,balance); next=now+.182;
    } else if (object==='rod'||object==='housing'||object==='casting'||object==='wheel') {
      player.play(take('joint1','lift4','joint2','seat1'),.26,.84,balance,false,4300); next=now+.32;
    } else {
      player.play(travel>.43?'crank':take('tooth1','tooth2','slack'),.25,.94,balance);
      next=now+.117;
    }
    travel=0;
  };

  const rangeAt=(point:Vector3)=>1/Math.hypot(1,.185*distance(point));
  const debris:WorkshopSound['debris']=(point,size,speed,surface,hit)=>{
    if(!player.audible()||speed<.85)return;
    const strength=impactStrength(speed,hit),balance=pan(point);
    const level=strength*rangeAt(point)*clamp(size*2.4,.13,.77);
    if(level<.055||fragment&&fragment.score>=level)return;
    fragment={score:level,play:attenuation=>{
      const clip=surface==='metal'?take('barB','iron2'):surface==='wood'?take('woodTap','woodStop'):
        size>.32?take('solid3','solid1','solid2'):size>.115?take('iron2','barB'):take('nut1','nut2');
      player.play(clip,level*attenuation,clamp(1.14-size*.61,.61,1.16),balance,false,
        (surface==='wood'?2500:4700)+4200*strength,clip.startsWith('solid')||clip.startsWith('nut')?.048:.009,
        {group:'fault',attack:.002,hold:.04+.056*strength,decay:(surface==='metal'?.64:.31)*strength});
    }};
  };
  const contact:WorkshopSound['contact']=(part,surface,speed,point,hit)=>{
    if (!player.audible())return;
    const type=body(part),size=part.half.length();
    const data=hit??{mass:clamp(size**2*9,.045,12),height:0,edge:0,slip:0};
    if(!Number.isFinite(speed))speed=Math.sqrt(19.62*data.height);
    if(type==='silent'||speed<.31)return;
    const balance=pan(point),range=rangeAt(point),wet=inPool(point);
    const strength=impactStrength(speed,data),edge=data.edge;
    if(type==='paper'){
      if(speed<.55)return;
      const level=range*(.06+.24*strength);
      enqueue(level*.48,gain=>{
        const clip=strength>.4?take('paper2','paper3'):take('paper1','paper2');
        const offset=clip==='paper1'?.061:clip==='paper2'?.173:.095;
        player.play(clip,level*gain,1.18-.23*strength,balance,false,5300+4600*strength,offset,
          {group:'handling',attack:.004,hold:.07+.11*strength,decay:.16+.21*strength});
      });
      return;
    }
    const wood=surface==='wood',metal=surface==='metal';
    const volume=(.042+.93*strength**1.23)*range;
    enqueue(volume,attenuation=>{
      const level=volume*attenuation;
      const pitch=clamp(1.071-.37*size+.026*(strength-.5),.695,1.097);
      // Damp the body on wood. Hard surfaces keep the leading edge and a
      // longer decay, especially when a fitting lands on a resonant bed.
      const attack=(wood?.009:metal?.002:.004)*(1.3-strength*.93);
      const decay=(wood?.165:metal?.92:.53)*(.23+strength);
      const hit=(clip:Clip,gain=1,rate=1,hz=14500,offset=0,ring=1)=>
        player.play(clip,level*gain,pitch*rate,balance,false,
          Math.min(hz,(wood?5300:metal?16300:11200)*(.34+.76*strength)),offset,
          {group:'handling',attack,hold:.036+.096*strength,decay:decay*ring});
      const thud=()=>take('solid1','solid2','solid3');
      const board=()=>take('board1','board2','board3','board4');
      const box=()=>wood?take('wood1','wood2','wood3'):take('stone1','stone2','stone3');
      const tap=()=>wood?take('bolt1','bolt2'):metal?take('barB','ringB'):take('nut1','nut2');
      // The bolt / nut takes start with 62–70 ms of room tone. Keep the
      // attack after the gain ramp, close to the contact of the tip.
      const tapOffset=metal?0:.044;
      switch(type) {
        case 'wrench': {
          const short=size<.147;
          if(wood){
            hit(strength<.42?'woodTap':'woodStop',.86,.94,5100,.008);
            if(strength>.33)hit(take('rod1','bolt2'),.44,.9,4300,.052);
          }else{
            const key=short?(strength<.32?'keySmallA':edge>.55?'keySmallC':'keySmallB'):
              strength<.32?'keyB':edge>.55?take('keyC','keyE'):strength<.62?'keyA':take('keyC','keyA');
            if(!metal)hit(strength<.32?'solid1':strength<.62?'solid2':'solid3',
              1.07-.35*edge,short?.93:.79,2150+1350*strength,.05,.41);
            hit(key,(metal?.71:.34)+.2*edge+.19*strength,(short?1:.87)+.09*edge,
              4900+6100*strength+2600*edge,.016,1.19);
            if(strength>.69)hit(metal?'barB':'iron2',.21,.84,6700,.017,.86);
          }
          break;
        }
        case 'driver':
          // A light rebound taps the tip. Only a hard fall knocks the handle.
          if (speed>2.5) hit(take('woodTap','woodStop'),.57,1.14,3900);
          hit(tap(),speed>2.5?.45:.55,.93,metal?10100:4800,tapOffset);
          break;
        case 'roller': hit(wood?take('rod1','rod3'):take('iron2','barA','iron1'),.85,.86,metal?9800:5600); break;
        case 'bearing': hit(wood?take('rod3','bolt2'):take('barA','barB'),.73,.79,6200); break;
        case 'collar': hit(wood?take('bolt1','bolt2'):take('ringB','barB'),.54,.97); break;
        case 'float': case 'nib': hit(tap(),type==='float'?.38:.29,1.14,8600,tapOffset,.51); break;
        case 'paperRoll':
          hit(take('paper3','paper2'),.44,1,5900,.109);
          if(speed>1.5)hit(take('pages2','pages4'),.51,.86,2700);
          break;
        case 'caliper': hit(wood?take('rod1','rod3'):take('barA','barB','ringA'),.8,.87,6300); break;
        case 'dividers': hit(wood?take('bolt2','rod3'):take('legsA','legsB','ringB'),.75,1.04); break;
        case 'compass': hit(wood?take('bolt1','bolt2'):take('legsA','legsB'),.61,1.14,7500); break;
        case 'book':
          hit(strength<.39?'pages1':take('pages2','pages5','pages4'),.97,wood?1.06:.93,metal?7700:5400,.01);
          hit(strength<.48?'binding2':'binding3',.32+.31*strength,.91,4300,.153,1.34);
          break;
        case 'case': hit(board(),.72,.88,3900); break;
        case 'drawer': hit(take('toolsIn','drawerPush','woodStop'),.82,.96); hit(board(),.57,1.03,3400); break;
        case 'glass': {
          // The jar on wood, dry base taps on stone, the brighter ringing
          // edge on metal. Only a firm landing uses a take with a rebound.
          if(wood)hit(take('rim1','rim3','rim2'),.8,1.08);
          else if(metal)hit(speed>2.5?take('glass1','glass4'):'glass1',.8,1.02,14500,.01);
          else hit(speed>2.5?take('glass3','glass5','glass2'):take('glass3','glass5'),.8,.94,5800);
          break;
        }
        case 'optics': hit(wood?take('rod1','rod3'):take('barA','barB'),.68,.84,5700); if(speed>1)hit(take('rim3','rim1'),.3); break;
        case 'coil': hit(box(),.8,.9,4200); hit(take('chain2','chain1'),.28,.88); break;
        case 'armillary': hit(wood?board():thud(),.81); hit(take('chain3','ringA','chain1'),.58,.9); break;
        case 'switch': hit(take('rim1','rim3','barA'),.71,metal?1.17:1,6600); break;
        case 'screw': hit(wood||metal?tap():strength<.4?'nut1':'nut2',.84,1.13,14500,tapOffset,.49); break;
        case 'disc': hit(take('disc1','disc2','disc3'),.91,wood?1:.82); break;
        case 'wheel':
          hit(wood?box():thud(),1,.75,2650,wood?0:.046);
          hit(strength<.49?'iron2':'iron1',wood?.26:.57,.77,5300,.018,1.73);
          break;
        case 'housing': hit(box(),.93,.91); if (!wood&&speed>2) hit('crash',.23,.86,3200); break;
        case 'rod': hit(wood?take('rod1','rod2','rod3'):take('iron1','barA','iron2'),.84,.91,metal?10500:5700); break;
        case 'knob': hit(wood?tap():take('ringA','ringB','legsA'),.71,.88,5900); break;
        default: hit(metal?take('iron2','ringA','iron1'):wood?box():thud(),.88);
      }
      if (surface==='stone' && speed>1.4 && wet) hit('splash',.22,1.13);
    });
  };
  const step:WorkshopSound['step']=(foot,left,speed)=>{
    if (!player.audible()) return;
    const fast=speed>2.38;
    const clip=left?take('heel1','sole3','heel5','sole1','heel3','sole5')
      :take('sole2','heel4','sole4','heel2','heel6');
    player.play(clip,fast?.59:.47,fast?1.09:.954,left?-.12:.12,false,fast?8100:6100);
    if (inPool(foot)) player.play('splash',.095,1.34,left?-.15:.15);
  };
  return {grab,move,contact,debris,step,release,clear,tick};
}
