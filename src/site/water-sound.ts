import { MathUtils, Ray, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { benchSound, pipeSources, type PipeSource } from '../workshop/sound-events';
import type { Clip, Voice, createRecordingPlayer } from './recording-player';

const {clamp,damp,smoothstep,lerp}=MathUtils;
type Player=ReturnType<typeof createRecordingPlayer>;
export type WaterReading={
  owner:string; distance:number; pipeDistance:number; gain:number; speed:number; pan:number;
  focus:number; facing:number; blocked:boolean; voice?:Voice;
};
type Source={pipe:PipeSource;index:number;voice?:Voice};
type Loop=(clip:Clip,gain:number,rate:number,pan:number,cutoff:number)=>void;

export function makeWaterSound(player:Player,take:(...a:Clip[])=>Clip,pan:(point:Vector3)=>number,
  loop:Loop,observe?:(row:WaterReading)=>void){
  let sources:Source[]=[];
  let screens:ReturnType<typeof baffles>=[];
  let walking=0,nextBubble=0,bubble:Voice|undefined;
  const ray=new Ray(),hit=new Vector3(),to=new Vector3(),eye=new Vector3();
  const nearest=new Vector3(),meter=new Vector3(),point=new Vector3(),view=new Vector3();
  function baffles(roots:Object3D[]){
    return roots.map(root=>({inverse:root.matrixWorld.clone().invert(),...benchSound(root)}));
  }
  function attach(room:Scene,roots:Object3D[]){
    for(const root of roots)root.updateWorldMatrix(true,false);
    screens=baffles(roots);
    sources=pipeSources(room).map(pipe=>({pipe,index:roots.findIndex(root=>root.name===pipe.owner)}));
    walking=room.userData.walking?1:0;
  }
  function reset(){
    for(const s of sources){s.voice?.fade(.09);s.voice=undefined}
    loop('supplyFlow',0,1,0,0);loop('returnFlow',0,1,0,0);
    bubble?.fade(.08);bubble=undefined;nextBubble=0;
  }
  function occluded(from:Vector3,target:Vector3){
    for(const {screens:boxes,inverse} of screens){
      eye.copy(from).applyMatrix4(inverse);
      if(eye.lengthSq()>42)continue;
      to.copy(target).applyMatrix4(inverse);
      ray.origin.copy(eye);ray.direction.subVectors(to,eye).normalize();
      for(const box of boxes)if(ray.intersectBox(box,hit)&&hit.distanceToSquared(eye)+.01<eye.distanceToSquared(to))return true;
    }
    return false;
  }
  function facing(camera:PerspectiveCamera,p:Vector3){
    view.copy(p).applyMatrix4(camera.matrixWorldInverse);
    if(view.z>=0)return 0;
    const front=-view.z/Math.max(.01,view.length());
    view.applyMatrix4(camera.projectionMatrix);
    return smoothstep(front,.18,.76)*(1-smoothstep(Math.max(Math.abs(view.x),Math.abs(view.y)),.84,1.28));
  }
  function frame(camera:PerspectiveCamera,pos:number,dt:number,walk:boolean,active:boolean,central:boolean){
    camera.updateWorldMatrix(true,false);
    walking=damp(walking,walk?1:0,6,dt);
    let directed=0;
    for(const {index} of sources)if(index>=0)
      directed=Math.max(directed,(1-walking)*(1-smoothstep(Math.abs(index-pos),.045,.88)));
    let main:PipeSource|undefined,d2=3.8**2;
    for(const s of sources){
      const {pipe,index}=s;
      if(!pipe.owner){
        if(active&&central)for(const p of pipe.path){
          const d=p.distanceToSquared(camera.position);
          if(d<d2){d2=d;nearest.copy(p);main=pipe}
        }
        continue;
      }
      let best=Infinity;
      for(const p of pipe.path){
        const d=p.distanceToSquared(camera.position);
        if(d<best){best=d;point.copy(p)}
      }
      const pipeDistance=Math.sqrt(best);
      const pipeBlocked=pipeDistance<6&&occluded(camera.position,point);
      // Follow the *visible liquid* on the instrument. Removed columns
      // contribute neither a position nor a second, unmetered water bed.
      let focus=0;
      if(index>=0){
        let count=0;
        meter.setScalar(0);
        for(const {node,mount} of screens[index].meters)if(!mount?.detached){
          meter.add(node.getWorldPosition(view));count++;
        }
        if(count){
          meter.divideScalar(count);
          focus=(1-walking)*(1-smoothstep(Math.abs(index-pos),.045,.88))*facing(camera,meter)
            *smoothstep(pipeDistance,.45,1.65);
          point.lerp(meter,.78*focus);
        }
      }
      const distance=camera.position.distanceTo(point);
      const angle=facing(camera,point);
      // Test the two real endpoints. The pan interpolation between them
      // may travel straight through the solid back of the instrument.
      const meterBlocked=focus>0&&occluded(camera.position,meter);
      const shadow=lerp(Number(pipeBlocked),Number(meterBlocked),focus);
      const speed=clamp(Math.abs(pipe.flow.velocity)/pipe.flow.nominal,0,1);
      const physical=1-smoothstep(pipeDistance,.45,3.8);
      const presence=(1-smoothstep(distance,4,6))/(1+.065*Math.max(0,distance-1.1)**2);
      const near=lerp(physical*physical,presence,focus);
      // A nearby riser remains audible. At arm's length or in free walk it
      // recovers its own inverse-distance mix even behind the guided camera.
      const mask=index<0?directed*smoothstep(distance,.33,.76):0;
      const transmission=(1-.64*shadow)*lerp(1,.085+.22*angle,mask);
      const level=active?(pipe.bore<.03?.134:.172)*speed*near*transmission:0;
      const side=pan(point),rate=.74+.27*speed;
      const cut=520+Math.sqrt(near)*(3160+focus*1320)*(.54+.46*angle)*(1-.49*shadow);
      if(level<(s.voice?.0006:.001)){
        s.voice?.fade(active?.095:.035);s.voice=undefined;
      }else if(s.voice)s.voice.adjust(level,rate,side,cut);
      else s.voice=player.play(pipe.supply?'supplyFlow':'returnFlow',level,rate,side,true,cut);
      observe?.({owner:pipe.owner,distance,pipeDistance,gain:s.voice?level:0,speed,pan:side,focus,facing:angle,blocked:shadow>.5,voice:s.voice});
    }
    const strength=main?clamp(Math.abs(main.flow.velocity)/(main.bore<.03?.18:.36),0,1):0;
    const proximity=1-smoothstep(Math.sqrt(d2),.54,3.8);
    const level=strength*proximity*proximity*(main&&main.bore<.03?.7:1);
    const balance=main?pan(nearest):0,cutoff=520+proximity*3050;
    loop('returnFlow',main?.supply?0:.207*level,.8+.25*strength,balance,cutoff);
    loop('supplyFlow',main?.supply?.196*level:0,.74+.22*strength,balance,cutoff);
    if(level<.014){
      bubble?.fade(.11);bubble=undefined;
    }else if(level>.28&&player.time()>nextBubble){
      bubble=player.play(take('bubbles1','bubbles2'),.138*level,1.08,balance,false,cutoff);
      nextBubble=player.time()+5.94;
    }else bubble?.adjust(.138*level,1.08,balance,cutoff);
  }
  return {attach,reset,frame};
}
