import { fireLights } from './firelight';
import { prepareFractures } from './wreckage';
import { bearingFire, makeFireField } from './fire';
import { Group, MathUtils, PointLight, Vector3, Vector4, type Object3D, type Scene } from 'three';
import { driveLine } from './line-shaft';
import { gripOf } from './manual-drive';
import { collapse, prepareCollapse } from './collapse';
import { prepareResidue } from './residue';
import { cascade } from './cascade';
import { firstPersonBlast, type BlastView } from './blast-view';
import { towerCenter } from './views';
import type { PerspectiveCamera } from 'three';

// The initial fault and the remote exhaust are separate sources. Their
// plumes use wall time so that smoke keeps climbing above a stationary shaft.
export function makeFaults(scene:Scene,lite:boolean,camera:PerspectiveCamera,flyover=()=>false) {
  const residue=prepareResidue(scene);
  const field=makeFireField();
  const lamps=fireLights(scene);
  const line=driveLine(scene)!;
  const tower=scene.getObjectByName('central-engine')!;
  const shaft=gripOf(tower.getObjectByName('Tower · rotor')!)!.hub;
  let tornAt:number|undefined;
  const outlets=[1,2,3].map(i=>tower.getObjectByName('Steam outlet '+i)!);
  const heat=new PointLight(0xff631c,0,3.54,2);
  heat.name='Bearing heat';
  scene.add(heat);
  const columns=Array.from({length:3},()=>new Vector4(0,0,0,0));
  scene.userData.smoke=columns;
  const scaleAt=(column:Vector4,p:Vector3,s:number)=>column.set(p.x,p.y,p.z,s);
  const resources=prepareCollapse(scene,field,lite);
  const {sparks,plumes}=resources;
  let serial=0;
  function source(location:Vector3,scale:number,delay=0,transient=false){
    void resources.gas.oil.preload();
    const vent=new Group();
    vent.name=delay?'Tower · pressure release':'Overheated bearing';
    vent.position.copy(location);vent.scale.setScalar(scale);scene.add(vent);
    let elapsed=-delay,stopped=Infinity,flash=Infinity;
    const seed=.158+serial++*.2867;
    const plume=plumes.acquire(vent,seed*17,true);
    plume.mesh.position.y=1.48;
    plume.mesh.scale.set(.81,1.54,.81);
    plume.mesh.rotation.y=seed*27;
    vent.visible=false;
    return {
      stop(){stopped=Math.min(stopped,elapsed);},
      ignite(){flash=elapsed+(delay?.24:0);stopped=Math.min(stopped,flash+.46);},
      dispose(){plume.dispose();vent.removeFromParent();},
      tick(dt:number){
        elapsed+=dt;
        if(elapsed<0)return false;
        vent.visible=true;
        const burn=elapsed<stopped;
        const pressure=(transient?1.03:1.45)+(elapsed>=flash&&elapsed-flash<.53?.62:0);
        plume.update(elapsed,pressure,Math.max(-1,elapsed-stopped));
        const load=elapsed+1.65;
        const pulse=elapsed<.5?1:Math.pow(Math.max(Math.sin(load*2.83),0),8)*.65;
        if(burn)sparks.emit(location,elapsed,seed,pulse,scale,false);
        const flare=transient?(9.6*Math.exp(-3.87*elapsed)*(.69+.31*Math.cos(23.6*elapsed))):0;
        const intensity=flare+(burn?(.18+.77*pulse+.094*Math.sin(elapsed*25.23))*(delay?.45:1):0);
        if(intensity>heat.intensity){
          heat.position.copy(location);heat.position.y+=.105;
          heat.intensity=intensity;
        }
        if(transient&&elapsed>1.92)stopped=1.92;
        return elapsed>stopped+3.1;
      }
    };
  }
  const sources=new Set<ReturnType<typeof source>>();
  const damaged=new Set<Object3D>();
  const fires=new Map<ReturnType<typeof bearingFire>,Object3D>();
  function ignite(root:Object3D,point:Vector3,delay:number,size:number,mount?:{angle:number;radius:number}){
    fires.set(bearingFire(scene,plumes,point,delay,size,root,mount),root);
  }
  // The three low pinions are separate feeds. Start at the bank closest
  // to the fault, then follow the manifold around the tower.
  function igniteBanks(){
    const banks=outlets.map((_,i)=>{
      const bank=tower.getObjectByName('Tower · bank '+(i+1))!;
      const hub=bank.getObjectByName('Gear · 15');
      return hub&&{point:hub.localToWorld(new Vector3(0,0,.144)),angle:bank.rotation.y};
    }).filter(bank=>!!bank);
    banks.sort((a,b)=>a.point.distanceToSquared(origin)-b.point.distanceToSquared(origin));
    for(const [i,bank] of banks.entries())if(Math.random()<.37)
      ignite(tower,bank.point,.39+i*.67,.91+.31*Math.random(),{angle:bank.angle,radius:.31});
  }
  let pulls=0, recoil=0;
  let wreck:ReturnType<typeof collapse>|undefined;
  let chain:ReturnType<typeof cascade>|undefined;
  let view:BlastView|undefined;
  let prepare:ReturnType<typeof prepareFractures>|undefined;
  const origin=new Vector3(),relief=new Vector3(),active=new Vector3();
  let sinceJam=0,sinceStrike=0,coreVenting=false;
  function arm(){
    if(chain||wreck||!damaged.size)return;
    view=flyover()?undefined:firstPersonBlast(camera,!!scene.userData.walking);
    void resources.gas.preload();
    prepare??=prepareFractures(scene);
    const initial=damaged.values().next().value!;
    let index=0;
    chain=cascade(scene,camera,initial,(root,location,bench)=>{
      if(bench){
        sinceStrike=0;
        // The first bearing catches on every run. The following bearings
        // retain their independent chance of ignition along the shaft.
        index++;
        if(index===1||Math.random()<.52)
          ignite(root,location.clone(),index===1?.92:.36,.9+Math.random()*.33);
        if(index===Math.ceil(line.stations*.5))igniteBanks();
        if(index===Math.ceil(line.stations*.7))for(const outlet of outlets)
          ignite(tower,outlet.getWorldPosition(new Vector3()),.38+Math.random()*.56,1.16+.34*Math.random());
        active.copy(location);
        scene.userData.failingStation=root.name;
        scene.userData.impact?.('jam',location,root);
      }
      if(root!==initial||root===tower)sources.add(source(location.clone(),bench?.96:.61,0,true));
    },view);
  }
  function extinguish(){
    for(const fire of fires.keys())fire.dispose();
    fires.clear();lamps.reset();residue.clearHeat();
    delete scene.userData.firePower;
  }
  function reset(delay=0,keepLocal=false){
    if(wreck)return;
    shaft.shudder(0);
    tornAt=undefined;
    if(chain){
      for(const flue of sources)flue.dispose();
      sources.clear();
      chain.stop();chain=undefined;
      prepare=undefined;
    }
    view=undefined;
    coreVenting=false;extinguish();
    delete scene.userData.failingStation;
    for(const v of columns)v.w=0;
    for(const flue of sources)flue.stop();
    damaged.clear();
    line.start(delay,keepLocal);
    heat.intensity=pulls=recoil=0;
  }
  return {
    count(){
      const local=line.isolated();
      return damaged.size+(local&&!damaged.has(local)?1:0);
    },
    has(root:Object3D){return root===line.isolated()||line.connected(root)&&!!line.primary();},
    state:line.state,
    pulls(){return pulls;},
    torn(){return tornAt!==undefined;},
    stage:()=>chain?.count()??-1,
    view:()=>view,
    arm,
    // The main shaft has to be loaded afresh after it has stopped.
    // One full pull per grip. Holding, waiting and dismantling add nothing.
    force(point:Vector3){
      if(!damaged.size||chain||wreck||line.state()!=='stopped')return;
      pulls++;
      recoil=.62;
      line.strain(pulls/3);
      scene.userData.impact?.('strain',point,tower);
      if(pulls===3)arm();
    },
    jam(root:Object3D,point:Vector3,cause:'jam'|'tear'|'test'='jam'){
      if(!line.connected(root)||line.state()==='ruptured')return;
      // Only an explicit hall-wide test bypasses the press clutch. Its
      // normal trip cannot arm the cascade or vent the tower.
      if(cause!=='test'){
        if(root===line.isolated())return;
        if(line.isolate(root)){
          sources.add(source(point.clone(),.64,0,true));
          scene.userData.impact?.('jam',point,root);
          return;
        }
      }
      // A removed part cannot transmit power again on pointer-up. Allow
      // a previously stopped tower to progress to this state as well.
      if(cause==='tear'&&root===tower&&tornAt===undefined){
        tornAt=damaged.size?sinceJam:0;
        if(damaged.has(root)){
          active.copy(point);
          sinceStrike=0;
          sources.add(source(point.clone(),1.13));
        }
      }
      // The first bearing owns the fault. A stopped neighbouring
      // spindle cannot create another jam or another burning bearing.
      if(damaged.size)return;
      damaged.add(root);
      if(damaged.size===1){
        origin.copy(point);
        sinceJam=sinceStrike=0;
        active.copy(point);
        line.brake(root);
        // Use the nearest real relief valve, including the back of the tower.
        const vents=outlets.map(node=>node.getWorldPosition(new Vector3()));
        vents.sort((a,b)=>a.distanceToSquared(point)-b.distanceToSquared(point));
        relief.copy(vents[0]);
        sources.add(source(relief.clone(),.83,.34,true));
        scene.userData.impact?.('jam',point,root);
      }
      sources.add(source(point.clone(),root===tower?.91:.64,0,true));
    },
    tick(dt:number){
      if(damaged.size&&!wreck){
        sinceJam+=dt;sinceStrike+=dt;
        if(!chain){
          recoil=Math.max(0,recoil-dt);
          const age=tornAt===undefined?Infinity:sinceJam-tornAt;
          const catchForce=.138*Math.exp(-2.8*age)+.19*recoil;
          shaft.shudder(catchForce*(Math.sin(22*sinceJam)+.34*Math.sin(39*sinceJam)));
        }
        const complete=chain?.tick(dt);
        if(chain&&!complete)prepare?.step();
        const fraction=Number(scene.userData.overload??0);
        // Pulling the main wheel opens the larger tower bearing. Its
        // discharge stops at 1.92 s, then the last steam disperses over
        // the same 2.45 s lifetime as the individual plume particles.
        const openMain=tornAt!==undefined&&line.primary()===tower&&!chain;
        const discharge=openMain?.96*(1-MathUtils.smoothstep(sinceStrike,1.92,4.37))
          :.81*(1-MathUtils.smoothstep(sinceStrike,1.53,3.1));
        scaleAt(columns[0],active,MathUtils.smoothstep(sinceStrike,0,.61)*discharge);
        scaleAt(columns[1],relief,MathUtils.smoothstep(sinceJam,.34,.85)*(.91+.36*fraction)*(chain?1:1-MathUtils.smoothstep(sinceJam,1.75,3.31)));
        const preheat=MathUtils.smoothstep(fraction,.54,.97);
        if(preheat>0){
          const position=relief;
          if(!coreVenting){
            for(const outlet of outlets)sources.add(source(outlet.getWorldPosition(new Vector3()),1.31,0,true));
            coreVenting=true;
          }
          scaleAt(columns[2],position,preheat*1.67);
        }
        if(complete){
          chain?.stop();chain=undefined;
          line.burst();
          for(const f of sources)f.ignite();
          scene.userData.shadowChange=true;
          scene.userData.impact?.('rupture',relief,tower);
          wreck=collapse(scene,camera,lite,resources,prepare!,damaged.values().next().value!,origin,relief,view);
          prepare=undefined;
          residue.start(wreck.strikes,field,relief);
          const lit=new Set(fires.values());
          for(const strike of wreck.strikes){
            const {root,point,wait,power}=strike;
            if(lit.has(root))continue;
            // The undriven tables and gallery machines catch only when
            // the pressure front reaches them, never during a repairable jam.
            const bench=root.name.startsWith('station-');
            if(line.connected(root)||Math.random()>Math.min(.62,(bench?.41:.23)*power))continue;
            const seat=root.getObjectByName('Gallery · flywheel');
            const at=seat?seat.getWorldPosition(new Vector3()):point.clone();
            ignite(root,at,wait+.13+.12*Math.random(),(bench?1.02:.71)*Math.sqrt(power));
          }
          for(const [fire,root] of fires)fire.fall(wreck.strikes.find(s=>s.root===root)!);
        }
      }
      heat.intensity=0;
      sparks.begin();
      for(const f of sources)if(f.tick(dt)){
        f.dispose();
        sources.delete(f);
      }
      lamps.begin();
      residue.clearHeat();
      const age=wreck?.tick(dt,heat,lamps)??0;
      let firePower=0;
      for(const [fire,root] of fires){
        if(wreck&&fire.spent(age)){
          fire.dispose();fires.delete(fire);continue;
        }
        const level=fire.tick(dt,age);
        firePower+=level;
        if(level>.11)sparks.emit(fire.position,fire.age,fire.seed,level*.72,1,true);
        if(!wreck)residue.heat(fire.contact,fire.heat());
        else residue.illuminate(fire.position,level);
        lamps.add(root,fire.position,level*(.41+level*1.14),.22+.23*level,2.6+.84*level);
      }
      lamps.apply();sparks.end();
      if(fires.size||wreck)scene.userData.firePower=firePower;
      if(wreck){
        residue.tick(age);
        columns[0].w=Math.max(0,1-age*1.82);
        columns[1].w=Math.max(0,1.22-age*2.13);
        const sum=.42+.64*MathUtils.smoothstep(age,1.34,3.4)-.34*MathUtils.smoothstep(age,4.3,7.21);
        const drift=MathUtils.smoothstep(age,.18,2.1);
        columns[2].set(relief.x*(1-drift),MathUtils.lerp(relief.y,.61,drift),
          MathUtils.lerp(relief.z,towerCenter.z,drift),sum*(1-MathUtils.smoothstep(age,6,13)));
      }
    },
    reset,
    dispose(){
      reset();
      wreck?.dispose();extinguish();residue.dispose();
      for(const f of sources)f.dispose();
      sources.clear();
      resources.dispose();
      field.dispose();
      heat.removeFromParent();heat.dispose();
      delete scene.userData.smoke;
    }
  };
}
