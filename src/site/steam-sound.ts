import { MathUtils, Vector3, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { onLine } from '../workshop/manual-drive';
import { steamPorts } from '../workshop/sound-events';
import type { Clip, Voice, createRecordingPlayer } from './recording-player';

type Outlet={
  node:Object3D; port:{opening:number}; owner:Object3D; tower:boolean; local:boolean;
  size:number; point:Vector3; released:boolean;
};

export function makeSteamSound(player:ReturnType<typeof createRecordingPlayer>,take:(...c:Clip[])=>Clip,
  pan:(p:Vector3)=>number){
  const outlets:Outlet[]=[];
  let current:Outlet|undefined,voice:Voice|undefined;
  function attach(scene:Scene){
    outlets.length=0;
    scene.traverse(node=>{
      const port=steamPorts.get(node);
      if(!port)return;
      let owner=node;
      while(owner.parent&&owner.parent!==scene)owner=owner.parent;
      const tower=node.name.startsWith('Steam outlet ');
      const local=owner.name.startsWith('Gallery drive ')||owner.name.startsWith('station-')&&!onLine(owner);
      outlets.push({node,port,owner,local,tower,size:node.scale.x,point:new Vector3(),released:false});
    });
  }
  function reset(){
    voice?.fade(.046);voice=current=undefined;
    for(const v of outlets)v.released=false;
  }
  // During a cascade all three tower releases open together.
  function nearestRelease(camera:PerspectiveCamera){
    let nearest=Infinity,side=0;
    for(const v of outlets)if(v.tower){
      v.node.getWorldPosition(v.point);
      const d=v.point.distanceToSquared(camera.position);
      if(d<nearest){nearest=d;side=pan(v.point)}
    }
    return side;
  }
  function frame(scene:Scene,camera:PerspectiveCamera,entrance:number){
    if(scene.userData.cascade||scene.userData.ruined){reset();return}
    let best:Outlet|undefined,gain=0,cutoff=0,priority=0;
    for(const v of outlets){
      const pressure=v.local?1:v.owner.userData.admission??scene.userData.linePressure??1;
      const open=v.port.opening*pressure;
      if(open<.025){v.released=false;continue}
      v.node.getWorldPosition(v.point);
      const d=camera.position.distanceTo(v.point);
      const near=1-MathUtils.smoothstep(d,.65,5.1);
      const presence=v.tower?Math.max(near,entrance/(1+.027*Math.max(0,d-3)**2)):near;
      const level=(v.tower?.162:.092)*v.size*presence*Math.min(1,open);
      // Keep a single breath at the closest open valve. A small margin
      // avoids switching back and forth between adjacent release ports.
      const weight=level*(v===current?1.2:1);
      if(level>.003&&weight>priority){
        best=v;gain=level;priority=weight;cutoff=1750+near*5950;
      }
    }
    if(best!==current){voice?.fade(.075);voice=undefined;current=best}
    if(!best)return;
    const balance=pan(best.point),rate=best.tower?.83:1.08;
    if(!best.released){
      voice=player.play(take('steam1','steam2'),gain,rate,balance,false,cutoff,.076,{attack:.009});
      best.released=!!voice;
    }
    voice?.adjust(gain,rate,balance,cutoff);
  }
  return {attach,reset,frame,nearestRelease};
}
