import { Vector3, type CatmullRomCurve3 } from 'three';

// One pressure-driven column per run. In a uniform bore, incompressibility
// constrains the volume flux to be the same at every cross-section. Distances
// are metres, time is seconds and pressure is expressed as head in metres.
export function pipeFlow(path:CatmullRomCurve3,bore:number,amber:boolean,phase:number,count:number,pump?:number){
  const length=path.getLength(), cells=64, spacing=length/cells, sign=amber?-1:1;
  const frames=path.computeFrenetFrames(cells,false);
  const height=path.getPoint(1).y-path.getPoint(0).y;
  const dye=new Float32Array(cells+1);
  const bend=new Float32Array(cells+1);
  let elbows=0;
  for(let i=1;i<=cells;i++){
    bend[i]=frames.tangents[i-1].angleTo(frames.tangents[i]);
    elbows+=bend[i];
  }
  const drag=1.6+.042*length/(2*bore)+elbows*.55;
  const speed=(amber?.31:.43)*(pump?.52:1);
  const head=drag*speed*speed/19.62;
  // Pressure disturbances travel down the column, reflect from the
  // return elbow and decay. The dye and buoyant air have different speeds.
  const wave=new Float32Array(cells+1),fluxWave=new Float32Array(cells);
  const state={velocity:sign*speed,distance:0,head,dye,wave,supply:1,nominal:speed};
  let supply=1,previous=1;
  const pressure=(stroke:number)=>{
    // A double acting pump feeds the line through two check valves.
    return height+sign*head*(.55+1.16*Math.abs(Math.cos(stroke))+.16*Math.sin(stroke*.47));
  };
  const pockets=Array.from({length:count},(_,i)=>{
    const size=.022+.167*(.5+.5*Math.cos(7.63*i+phase))**4;
    return {size,at:0,v:0,x:0,y:0,dx:0,dy:0,stretch:1};
  });
  function reset(t:number,drive:number){
    state.velocity=sign*speed*drive;previous=supply=drive;
    wave.fill(0);fluxWave.fill(0);
    state.distance=0;
    for(let i=0;i<=cells;i++)dye[i]=.53+.29*Math.sin(i*.35+phase*14)+.17*Math.cos(i*.84+t);
    pockets.forEach((p,i)=>{
      p.at=(phase+i*.618034+.048*Math.sin(i*2.33))%1;
      p.stretch=1;
      p.v=state.velocity;
      p.x=bore*.41*Math.cos(i*2.4);
      p.y=bore*.41*Math.sin(i*2.4);
      p.dx=p.dy=0;
    });
  }
  const tangent=new Vector3(),normal=new Vector3(),binormal=new Vector3();
  function section(u:number){
    const i=Math.min(cells-1,Math.floor(u*cells)),f=u*cells-i;
    tangent.lerpVectors(frames.tangents[i],frames.tangents[i+1],f).normalize();
    normal.lerpVectors(frames.normals[i],frames.normals[i+1],f).normalize();
    binormal.crossVectors(tangent,normal).normalize();
    return i;
  }
  function advance(t:number,dt:number,drive:number,stroke:number){
    const v=state.velocity;
    supply+=(drive-supply)*(1-Math.exp(-dt*12.4));
    state.supply=supply;
    const pump=(pressure(stroke)-height)*supply*supply;
    state.head=height+pump;
    const loss=Math.max(0,1-supply)*3.1;
    state.velocity+=dt*((9.81*pump-.5*drag*v*Math.abs(v))/length-loss*v);
    state.distance+=dt*state.velocity;
    const pulse=sign>0?0:cells;
    wave[pulse]=Math.max(-1,Math.min(1,wave[pulse]*.83+4.8*(supply-previous)+
      .016*supply*Math.sin(stroke*2)));
    previous=supply;
    for(let i=0;i<cells;i++)fluxWave[i]=.986*(fluxWave[i]+.526*(wave[i]-wave[i+1]));
    for(let i=1;i<cells;i++)wave[i]=.992*(wave[i]+.526*(fluxWave[i-1]-fluxWave[i]));
    const far=cells-pulse;
    wave[far]=.945*(wave[far]+sign*.526*fluxWave[sign>0?cells-1:0]);
    // Conservative upwind transport. March against the flow so each face
    // samples its upstream neighbour from the previous time step.
    const flux=Math.min(1,Math.abs(state.velocity)*dt/spacing);
    const inlet=sign>0?0:cells;
    for(let i=cells-inlet;i!==inlet;i-=sign)dye[i]+=flux*(dye[i-sign]-dye[i]);
    dye[inlet]=.15+.58*Math.abs(Math.cos(stroke))+.21*Math.sin(1.74*t+phase)**2;
    for(const p of pockets){
      const i=section(p.at);
      const rise=Math.sqrt(9.81*bore*p.size)*.49;
      const wall=Math.hypot(p.x,p.y)/bore;
      const relax=1-Math.exp(-dt/(.043+.29*p.size));
      const axial=state.velocity*(1.08-.27*wall*wall)+rise*tangent.y+.19*fluxWave[i];
      p.v+=(axial-p.v)*relax;
      p.at+=p.v*dt/length;
      if(p.at<0 || p.at>=1){
        if(supply<.026){p.at=p.at<0?.0001:.9999;p.v=0;}
        else p.at-=Math.floor(p.at);
        p.x=bore*.38*Math.sin(t*1.86);
        p.y=bore*.42*Math.cos(t*1.31);
        p.dx=p.dy=0;
      }
      // Resolve buoyancy perpendicular to the run and the turn of the
      // centreline. Air drifts to the inside of an elbow.
      const change=frames.tangents[i+1];
      const curve=.055*p.v*p.v/spacing;
      const swirl=(p.at*16-t*.63+phase*6.283185)*.73;
      const eddy=bore*(.06+.39*supply+.5*Math.abs(wave[i]))*(.65+.35*Math.cos(p.at*19+phase));
      p.dx+=(rise*normal.y+curve*normal.dot(change)+eddy*Math.cos(swirl)-p.dx)*relax;
      p.dy+=(rise*binormal.y+curve*binormal.dot(change)+eddy*Math.sin(swirl)-p.dy)*relax;
      p.x+=dt*p.dx;
      p.y+=dt*p.dy;
      const limit=bore*(.89-p.size*1.35), dist=Math.hypot(p.x,p.y);
      if(dist>limit){
        const nx=p.x/dist,ny=p.y/dist;
        p.x=limit*nx;p.y=limit*ny;
        const outward=Math.max(0,p.dx*nx+p.dy*ny);
        p.dx-=outward*nx;p.dy-=outward*ny;
      }
      const strain=Math.abs(p.v-state.velocity)*2.3+bend[i]*.6;
      p.stretch+=(1+Math.min(.24,strain*.64)-p.stretch)*relax;
    }
  }
  let last=-Infinity,lastStroke=0;
  const step=1/120;
  function solve(time:number,drive=1,stroke=time*2.87+phase*6.28){
    const tick=Math.floor(time*120+1e-7);
    if(tick<last || tick-last>120){
      reset(time,drive);
      last=tick-24;
      lastStroke=stroke-.2*2.87*drive;
    }
    if(tick===last)return;
    const increment=(stroke-lastStroke)/(tick-last);
    while(last<tick)advance(++last*step,step,drive,lastStroke+=increment);
    lastStroke=stroke;
  }
  function locate(p:typeof pockets[number],point:Vector3,axis:Vector3){
    const i=section(p.at);
    path.getPointAt(p.at,point);
    point.addScaledVector(normal,p.x).addScaledVector(binormal,p.y);
    axis.copy(tangent);
    // Inlets and outlets are occluded by the metal ferrules.
    return bore*p.size*(1-.12*wave[i])*Math.min(1,p.at*length/bore,(1-p.at)*length/bore);
  }
  return {state,pockets,solve,locate};
}
