import { fitting } from './parts-index';
import { carryAxis, glassWall, liquidColumn } from './sight-glass';
import { ManualDrive, couplePump, followInput, gripOf } from './manual-drive';
import { respond } from './interaction';
import { bend, casting, machinedEnd, screw, turned } from './foundry';
import { DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Uint8BufferAttribute, TorusGeometry, CatmullRomCurve3, Mesh, SphereGeometry, TubeGeometry, Vector3, type Object3D } from 'three';
import { batchRigid, box, brass, cylinder, dark, finish, group, place } from './parts';
import { makeSteam, makeSteamTexture, releaseValve } from './steam';
import { radial } from './views';
import { pipeFlow } from './pipe-flow';
import { pipeSources } from './sound-events';

const tau=2*Math.PI;
export function circulation(scene:Object3D,lite:boolean){
  const copper=finish(0xab542b,.72,.36), enamel=finish(0x1b4845,.56,.44);
  const gasket=finish(0x302019,.025,.866);
  gasket.name='Leather · compression seal';
  copper.userData.alloy='copper';
  enamel.userData.alloy='enamel';
  const steam=makeSteamTexture();
  const cranks:Array<(t:number)=>void>=[];
  const updates:Array<(t:number)=>void>=[];
  const steamJets:Array<(t:number)=>void>=[];
  const bubble=new SphereGeometry(1,lite?10:18,lite?7:13);
  const bead=finish(0xbde8dc,.06,.085);
  bead.transparent=true;
  bead.depthWrite=true;
  bead.customProgramCacheKey=()=> 'air-water-interface-3';
  bead.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eye=normalize(vViewPosition);
      float c=saturate(dot(eye,normal));
      vec3 n=inverseTransformDirection(normal,viewMatrix);
      vec3 reflected=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
      // Total internal reflection at the water/air boundary and a small
      // inverted crown highlight, with the surrounding liquid visible.
      float internal=1.-smoothstep(.59,.73,c);
      float rim=1.-smoothstep(.13,.33,c);
      float sky=smoothstep(-.46,.46,reflected.y);
      float arc=pow(max(0.,dot(reflected,normalize(vec3(-.36,.88,.32)))),21.);
      float tip=pow(max(0.,dot(normal,normalize(eye+vec3(-.48,.67,.06)))),109.);
      float lower=smoothstep(-.84,-.62,n.y)*(1.-smoothstep(-.62,-.37,n.y));
      vec3 film=mix(vec3(.008,.018,.016),vec3(.24,.4,.42),sky);
      outgoingLight=film*(.18+.47*internal)+vec3(.12,.23,.26)*lower
        +vec3(1.19,1.08,.93)*tip+vec3(.43,.71,.74)*arc+min(reflectedLight.directSpecular,vec3(.81));
      diffuseColor.a=clamp(.079+.58*internal+.28*rim+.37*lower+tip+.57*arc,.08,.93);
      #include <opaque_fragment>`);
  };
  const up=new Vector3(0,1,0), tangent=new Vector3(), point=new Vector3();
  // Only the six central risers use the tower clock. Measure the actual
  // local crank, including hand motion, a held pawl and an empty bearing.
  function pumpInput(owner:Object3D,wheel:Object3D,rate:number){
    const hub=gripOf(wheel)!.hub;
    let last=NaN,angle=0,speed=1;
    return {owner,wheel,measure(now:number){
      const dt=now-last,stroke=wheel.rotation.z;
      if(!(dt>=0&&dt<1))speed=hub.stopped?0:1;
      else if(dt>0)speed=Math.abs(stroke-angle)/(rate*dt);
      if(!(dt===0)){last=now;angle=stroke;}
      return speed;
    }};
  }
  function pipe(parent:Object3D,coords:number[][],r:number,colour:number,phase:number,local?:ReturnType<typeof pumpInput>,pumpId?:number){
    const path=new CatmullRomCurve3(coords.map(([x,y,z])=>new Vector3(x,y,z)));
    const length=path.getLength(), steps=lite?48:80;
    const tube=group(parent);
    tube.name=colour?'Amber feed':'Verdigris return';
    const bore=r*.909;
    const core=new TubeGeometry(path,steps,bore,lite?24:56);
    const skin=new TubeGeometry(path,steps,r,lite?24:56);
    carryAxis(core);
    carryAxis(skin);
    const travel={value:0},pressure={value:0};
    const spec={radius:r,length,phase,curved:true,amber:!!colour,travel,pressure};
    const shell=place(tube,new Mesh(skin,glassWall(spec)));
    shell.renderOrder=2;
    const fluid=place(tube,new Mesh(core,liquidColumn(spec)));
    fluid.renderOrder=1;
    const clips=group(tube);
    for(const fraction of [0,.05,.31,.68,.95,1]){
      path.getPointAt(fraction,point); path.getTangentAt(fraction,tangent);
      const socket=group(clips,point.x,point.y,point.z);
      socket.quaternion.setFromUnitVectors(up,tangent);
      const end=fraction===0||fraction===1;
      if(lite||r<.03){
        cylinder(socket,r*1.23,r*(end?1.55:.57),end?copper:enamel,0,0,0,14);
        for(const s of [-1,1])cylinder(socket,r*(end?1.54:1.32),r*.18,brass,0,s*r*(end?.61:.26),0,lite?14:28);
      }else{
        // The soft seat grips the glass. Only the retaining shoulders
        // touch the copper nut. Both are hollow across the moving column.
        const h=end?.775:.373;
        // Only the low inspection collar on the tower passes right
        // beside a bench flywheel. The high straps are seen from below.
        const close=r>.08&&fraction<=.05;
        const profile=(points:number[][])=>points.map(([x,y])=>[r*x,r*y]);
        turned(socket,profile([[.983,-h],[1.058,-h],[1.102,-h+.045],[1.102,h-.045],
          [1.058,h],[.983,h],[.983,-h]]),gasket,0,0,0,close?80:28);
        const seat=end?.55:.226;
        turned(socket,profile([[1.084,-seat],[1.186,-seat],[1.233,-seat+.04],
          [1.233,seat-.04],[1.186,seat],[1.084,seat],[1.084,-seat]]),end?copper:enamel,0,0,0,close?80:28);
        const rim=end?1.54:1.316;
        for(const sign of [-1,1]){
          const y=sign*(end?.61:.253);
          turned(socket,profile([[1.074,y-.093],[rim-.048,y-.093],[rim,y-.059],
            [rim,y+.048],[rim-.054,y+.098],[1.074,y+.098],[1.074,y-.093]]),brass,0,0,0,close?120:28);
        }
        if(!end&&(fraction===.31||fraction===.68)){
          // Clamping ears and a through bolt on the accessible side.
          const clamp=group(socket);
          clamp.rotation.y=phase*.64+(fraction===.31?.37:-.34);
          for(const side of [-1,1])
            casting(clamp,r*.18,r*.372,r*.347,r*.038,enamel,side*r*.124,0,r*1.285);
          const bolt=cylinder(clamp,r*.069,r*.616,dark,0,0,r*1.38,12);
          bolt.rotation.z=Math.PI/2;
          for(const side of [-1,1]){
            const nut=cylinder(clamp,r*.115,r*.089,brass,side*r*.255,0,r*1.38,6);
            nut.rotation.z=Math.PI/2;
            fitting('screw',nut);
          }
        }
      }
      if(end&&!lite)for(let i=0;i<6;i++){
        const x=r*1.34*Math.cos(tau*i/6),z=r*1.34*Math.sin(tau*i/6);
        const stem=cylinder(socket,r*.093,r*1.67,dark,x,0,z,8);
        const head=cylinder(socket,r*.124,r*.093,copper,x,r*.754,z,6);
        const nut=cylinder(socket,r*.118,r*.093,brass,x,-r*.754,z,6);
        fitting('screw',stem,head,nut);
      }
    }
    batchRigid(clips);
    fitting('support',tube);
    const count=r<.03?7:lite?10:32;
    const flow=pipeFlow(path,bore,!!colour,phase,count,pumpId);
    // The glass is fixed. The nearest elbow can be several metres from
    // the group's origin. Sample its centreline once, in world space.
    tube.updateWorldMatrix(true,false);
    pipeSources(scene).push({path:path.getSpacedPoints(r<.03?8:28).map(p=>p.applyMatrix4(tube.matrixWorld)),
      supply:!!colour,bore,flow:flow.state,owner:local?.owner.name});
    const dots=place(tube,new InstancedMesh(bubble,bead,count));
    dots.name='Entrained air';
    dots.userData.fluidParticle=true;
    dots.instanceMatrix.setUsage(DynamicDrawUsage);
    shell.geometry.computeBoundingSphere();
    dots.boundingSphere=shell.geometry.boundingSphere!.clone();
    dots.boundingSphere.radius+=r;
    const orientation=new Quaternion(),matrix=new Matrix4(),size3=new Vector3();
    // A single normalized byte per channel is sufficient for the advected
    // concentration. Bias-free values above one are restored by the shader.
    const tint=new Uint8BufferAttribute(new Uint8Array(core.attributes.position.count*3),3,true);
    tint.setUsage(DynamicDrawUsage);
    core.setAttribute('color',tint);
    const stride=core.parameters.radialSegments+1;
    fluid.name='Pressure column';
    updates.push(t=>{
      const now=scene.userData.airTime??t;
      const drive=local?local.measure(now):scene.userData.lineSpeed??1;
      flow.solve(now,Math.max(0,Math.min(1.86,drive)),local?.wheel.rotation.z??t*2.87+phase*tau);
      if(local){
        const state=local.owner.userData;
        state.pumpSpeed=flow.state.supply;
        state.pumpFlow=Math.abs(flow.state.velocity)/flow.state.nominal;
        state.pumpStroke=local.wheel.rotation.z;
        state.litresPerMinute=Math.PI*bore*bore*Math.abs(flow.state.velocity)*60000;
        state.pumpHeadPa=Math.abs(flow.state.head-(coords.at(-1)![1]-coords[0][1]))*9810;
      }
      const {dye,distance,head,wave}=flow.state;
      travel.value=distance;
      pressure.value=Math.min(.48,Math.abs(head)*.035+.18*(local?flow.state.supply:scene.userData.linePressure??1));
      for(let j=0;j<=steps;j++){
        const index=Math.round(j*64/steps);
        const c=dye[index]+wave[index]*.51;
        const red=Math.round(180*(.55+.67*c)),green=Math.round(180*(.34+.929*c)),blue=Math.round(180*(.49+.678*c));
        for(let k=3*j*stride;k<3*(j+1)*stride;k+=3){
          tint.array[k]=red;tint.array[k+1]=green;tint.array[k+2]=blue;
        }
      }
      tint.needsUpdate=true;
      for(let i=0;i<count;i++){
        const pocket=flow.pockets[i];
        const size=flow.locate(pocket,point,tangent);
        // Keep the air volume constant as a pocket stretches in a bend.
        const axial=pocket.stretch, transverse=1/Math.sqrt(axial);
        const scale=Math.max(.00001,size);
        orientation.setFromUnitVectors(up,tangent);
        size3.set(transverse*scale,axial*scale,transverse*scale);
        dots.setMatrixAt(i,matrix.compose(point,orientation,size3));
      }
      dots.instanceMatrix.needsUpdate=true;
    });
  }
  function exhaust(parent:Object3D,x:number,y:number,z:number,phase:number,size:number){
    const vent=group(parent,x,y,z);
    cylinder(vent,.058,.235,copper,0,-.115,0,12);
    cylinder(vent,.083,.042,brass,0,0,0,12);
    const plume=group(vent);
    plume.scale.setScalar(size);
    plume.rotation.y=phase*tau;
    const owner=parent.parent?.name.startsWith('Gallery drive')?parent.parent:undefined;
    steamJets.push(makeSteam(plume,steam,lite,phase,.54,1,t=>releaseValve(t,phase*18,10.6+2.7*Math.cos(phase*15))*
      Math.min(1,owner?owner.userData.pumpSpeed??1:scene.userData.linePressure??1)));
  }
  const engine=scene.getObjectByName('central-engine')!;
  for(let i=0;i<3;i++){
    const face=group(engine);
    face.rotation.y=i*tau/3;
    // The two lines terminate in separate manifolds, clear of the front gears.
    for(const s of [-1,1]){
      const circuit=group(face);
      circuit.scale.x=s;
      const fittings=group(circuit);
      // Convert the shared manifold offsets back into each bank's frame.
      // The inlet and outlet turn on opposite sides of the common post.
      const inletX=1.676*Math.sin(Math.PI/3)-.206*.5;
      const inletZ=1.676*.5+.206*Math.sin(Math.PI/3);
      const x=s===-1?1.485:1.393;
      const shoulder=s===-1?1.426:x;
      const route=[[inletX,.88,inletZ],[inletX,.99,inletZ],[shoulder,1.3,1.03],
        [x,1.77,1.052],[1.421,2.22,1.026],[1.432,2.72,1.022],[1.365,3.226,1.01],
        [1.251,3.424,.947],[1.055,3.46,.833]];
      for(const [y,tx,tz] of [[1.3,shoulder,1.03],[2.72,1.432,1.022]]){
        const bx=1.136,bz=.662,dx=tx-bx,dz=tz-bz,l=Math.hypot(dx,dz);
        const bracket=group(fittings,bx,y,bz);
        bracket.rotation.y=Math.atan2(dx,dz);
        casting(bracket,.061,.041,l-.081,.009,enamel,0,0,(l-.081)*.5);
        casting(bracket,.03,.008,l-.087,.003,brass,0,.02,(l-.087)*.5);
        cylinder(bracket,.101,.046,brass,0,0,l,42);
        cylinder(bracket,.104,.026,copper,0,0,l,42);
        if(!lite)screw(bracket,0,.025,l*.61,.011,y);
      }
      batchRigid(fittings);
      pipe(circuit,route,.087,s===1?0:1,.13+i*.21);
      if(s===1)exhaust(circuit,1.242,.91,.617,i*.29,.6);
    }
  }
  for(let i=0;i<4;i++){
    // Share the pump root so a ruptured casing takes its pipework with it.
    const drive=scene.getObjectByName('Gallery drive '+i)!;
    const bay=group(drive);
    const input=pumpInput(drive,drive.getObjectByName('Gallery · flywheel')!,1.28);
    pipe(bay,[[-.34,.21,.094],[-.71,.31,.112],[-.789,.533,.118],[-.79,1.71,.115],
      [-.67,2.145,.023],[-.34,2.241,-.175],[.43,2.235,-.19],[.52,2.08,-.196],[.52,1.868,-.196]],.068,i%2,i*.21,input);
    box(bay,.421,.084,.13,brass,-.591,.855,.021);
    cylinder(bay,.047,.69,copper,-.412,1.884,-.125,12);
    exhaust(bay,-.413,2.404,-.119,.08+i*.223,.73);
    fitting('support',bay);
  }
  // Two tabletop test pumps. The crank pin slides in a horizontal slot.
  for(const id of [4,7]){
    const station=scene.getObjectByName('station-'+id)!;
    const pump=group(station,id===7?-.738:.734,1.033,.087);
    pump.name='Duplex test pump';
    pump.rotation.y=id===7?-.34:.25;
    const mount=group(pump);
    mount.userData.bolted=true;
    casting(mount,.373,.059,.374,.012,enamel,0,.031);
    if(!lite){
      for(const side of [-1,1]){
        for(const z of [-.135,.135])cylinder(mount,.014,.013,brass,.163*side,.073,z,6);
        cylinder(mount,.0065,.196,brass,side*.075,.165,.071,12);
        cylinder(mount,.011,.018,enamel,side*.075,.267,.071,8);
      }
      for(const y of [.128,.15,.172,.194,.216])machinedEnd(mount,.074,.0708,.006,enamel,0,y,.071);
      turned(mount,[[.019,.282],[.061,.282],[.061,.294],[.039,.306],[.029,.312],[.019,.312]],brass,0,0,.071);
    }
    box(mount,.362,.011,.359,brass,0,.062);
    turned(mount,[[0,.067],[.07,.067],[.071,.069],[.071,.27],[.067,.275],[.019,.275],
      [.019,.256],[.058,.25],[.058,.084],[0,.084]],copper,0,0,.071,48);
    for(const h of [.086,.235,.279])machinedEnd(mount,.081,h>.26?.019:.0708,.018,brass,0,h,.071);
    casting(mount,.058,.472,.062,.005,enamel,0,.297,-.086);
    cylinder(mount,.042,.145,brass,0,.483,-.06,12).rotation.x=Math.PI/2;
    cylinder(mount,.035,.295,copper,-.132,.199,-.05,10);
    machinedEnd(mount,.048,.017,.021,brass,-.132,.344,-.05);
    // Power is supplied by a compact motor behind the yoke. The jacket
    // and the panel are a short local circuit, isolated from the distributor.
    turned(mount,[[.014,-.193],[.046,-.193],[.06,-.18],[.062,-.127],
      [.055,-.114],[.04,-.112],[.014,-.112],[.014,-.193]],enamel,0,.483,0,40).rotation.x=Math.PI/2;
    for(const dz of [-.176,-.159,-.142])machinedEnd(mount,.066,.0617,.006,copper,0,.483,dz).rotation.x=Math.PI/2;
    cylinder(mount,.018,.021,brass,0,.483,-.196,6).rotation.x=Math.PI/2;
    bend(mount,[[-.132,.242,-.05],[-.134,.26,.019],[-.091,.265,.067],[-.065,.249,.071]],.011,copper,14);
    const hydraulic=group(station);hydraulic.name='Local · instrument loop '+id;
    const side=id===7?-1:1;
    for(const [n,y] of [.134,.225].entries()){
      const tap=station.worldToLocal(pump.localToWorld(new Vector3(n?-.132:0,y,n?-.05:.071)));
      const px=side*(.688+n*.062),z=-.156-.077*n;
      const py=n?1.438:1.213;
      const route=[tap.toArray(),[tap.x,y+1.033,tap.z-.088],
        [px,y+1.033,-.08],[px,py,z+.031],[side*.667,py,z],[side*.615,py,z]];
      bend(hydraulic,route,n?.009:.011,n?copper:brass,23);
      for(const k of [.637,.655])cylinder(hydraulic,.017,.009,copper,side*k,py,z,8).rotation.z=Math.PI/2;
    }
    batchRigid(hydraulic);fitting('support',hydraulic);
    batchRigid(mount);
    const wheel=group(pump,0,.483,.012);
    wheel.name='Test pump · flywheel';
    const drive=respond(wheel,.168);
    const hub=new ManualDrive().bind(wheel,1,'z',.162);
    couplePump(station,()=>(wheel.rotation.z-id)/2.87);
    place(wheel,new Mesh(new TorusGeometry(.148,.015,lite?6:14,lite?36:80),brass));
    if(!lite){
      turned(wheel,[[.128,-.009],[.14,-.014],[.151,-.014],[.153,-.009],
        [.153,.008],[.15,.011],[.136,.011],[.132,.014],[.128,.01],[.128,-.009]],
        enamel,0,0,0,80).rotation.x=Math.PI/2;
      place(wheel,new Mesh(new TorusGeometry(.132,.003,8,72),brass),0,0,.013);
      for(let j=0;j<8;j++){
        const seat=group(wheel);
        seat.rotation.z=j*Math.PI/4;
        casting(seat,.018,.108,.018,.006,enamel,0,.082);
        casting(seat,.029,.019,.02,.005,brass,0,.122);
        screw(seat,0,.124,.011,.006,j*.71);
      }
      cylinder(wheel,.03,.008,brass,0,0,.028).rotation.x=Math.PI/2;
      cylinder(wheel,.019,.017,enamel,0,0,.035,6).rotation.x=Math.PI/2;
      cylinder(wheel,.02,.007,brass,.071,0,.092).rotation.x=Math.PI/2;
    }else for(let j=0;j<4;j++)box(wheel,.286,.017,.014,enamel).rotation.z=j*Math.PI/4;
    cylinder(wheel,.041,.053,copper,0,0,0,12).rotation.x=Math.PI/2;
    cylinder(wheel,.014,.093,brass,.071,0,.041,12).rotation.x=Math.PI/2;
    batchRigid(wheel);
    const slider=group(pump,0,.483,.071);
    slider.name='Test pump · slider';
    cylinder(slider,.016,.294,brass,0,-.163,0,10);
    for(const s of [-1,1]){
      box(slider,.194,.012,.019,copper,0,s*.02);
      box(slider,.012,.05,.019,copper,s*.09,0);
    }
    batchRigid(slider);
    followInput(slider,wheel);
    pipe(pump,[[.066,.189,.071],[.128,.192,.068],[.151,.143,-.017],[.102,.111,-.144],
      [.016,.109,-.169],[-.111,.111,-.155],[-.133,.132,-.083]],.0195,id===7?0:1,.12,pumpInput(station,wheel,2.87),id);
    const jet=group(pump,-.132,.359,-.05);
    jet.scale.setScalar(.305);
    steamJets.push(makeSteam(jet,steam,lite,id*.08,.91,1,t=>
      Math.min(1,station.userData.pumpSpeed??1)*releaseValve(t,id*.71,5.27)));
    cranks.push(t=>{
      t=scene.userData.airTime??t;
      wheel.rotation.z=hub.read((t+.87*drive.advance)*2.87+id);
      station.userData.machinePhase=wheel.rotation.z/tau;
      slider.position.y=.483+.071*Math.sin(wheel.rotation.z);
    });
  }
  // Twin copper mains follow the curve of the wall above the cupboards.
  const ribs=group(scene);
  for(const [j,r] of [11.74,11.97].entries()){
    const y=4.52+j*.265;
    const path=new CatmullRomCurve3(Array.from({length:56},(_,i)=>radial(tau*i/56,r,y)),true);
    place(ribs,new Mesh(new TubeGeometry(path,lite?112:224,j?.068:.103,lite?10:22,true),j?brass:copper));
    for(let k=0;k<28;k++){
      const a=tau*k/28, pos=radial(a,r,y);
      const support=group(ribs,pos.x,pos.y,pos.z);
      support.rotation.y=a;
      cylinder(support,j?.103:.143,.099,enamel,0,0,0,12).rotation.z=Math.PI/2;
      box(support,.067,.057,12.51-r,brass,0,-.093,(12.51-r)/2);
    }
  }
  batchRigid(ribs);
  return (time:number,airTime=time)=>{
    for(const crank of cranks)crank(time);
    for(const update of updates)update(time);
    for(const jet of steamJets)jet(airTime);
  };
}
