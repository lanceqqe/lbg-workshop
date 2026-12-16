import { DataTexture, FloatType, MathUtils, NearestFilter, RepeatWrapping, RGFormat, type Object3D } from 'three';

// Pin centres, in metres, in the rotating carrier. The outer eyes sit on
// a vertical yoke on the inside of each weight. No link scales or stretches.
export const governor = {
  pin:.060, top:.006, arm:.139, offset:.095, halfYoke:.050,
  rest:.189, limit:.278, shaftRate:2.2, gear:5,
  height:.266, drum:.116, penDatum:.538,
};
const c=governor;
const turn=2*Math.PI;
export const governorPhase=(seconds:number)=>seconds*c.shaftRate;

export class GovernorMotion {
  angle=0;
  speed=0;
  radius=c.rest;
  drop=0;
  collar=0;
  bob=0;
  nib=0;
  private previous=0;
  private last=NaN;
  private epoch=0;
  get generation(){return this.epoch;}
  constructor(){this.solve();}
  private solve(){
    const span=this.radius-c.offset-c.pin;
    this.drop=Math.sqrt(c.arm*c.arm-span*span);
    this.bob=c.top-this.drop-c.halfYoke;
    this.collar=c.top-2*(this.drop+c.halfYoke);
    this.nib=c.penDatum+this.collar;
  }
  sample(angle:number,now:number){
    // ManualDrive retains the unwrapped phase on release. Use elapsed
    // scene seconds, not local shaft time (which stops while held).
    const dt=now-this.last;
    this.angle=angle;
    if(dt===0)return;
    if(!(dt>0&&dt<=.32)){
      // A seek or a suspended tab cannot supply a velocity or a stroke
      // through the missing interval. Rebase at the actual paper angle.
      this.speed=0;
      this.epoch++;
    }else{
      this.speed=Math.abs(angle-this.previous)/dt;
      const square=this.speed*this.speed;
      const wanted=c.rest+(c.limit-c.rest)*square/(square+4.84);
      this.radius=MathUtils.damp(this.radius,wanted,7.25,dt);
      this.solve();
    }
    this.previous=angle;
    this.last=now;
  }
}

const states=new WeakMap<Object3D,GovernorMotion>();
export function governorMotion(station:Object3D){
  let state=states.get(station);
  if(!state)states.set(station,state=new GovernorMotion());
  return state;
}

// One turn of paper. Each axial strip holds the full vertical interval
// traced within that strip. A stopped chart can receive a vertical mark,
// but it never scrolls or erases its neighbours. 8 KiB for the whole roll.
export const chartWidth=1024;
export class InkRoll {
  readonly ink=new Float32Array(chartWidth*2);
  readonly texture=new DataTexture(this.ink,chartWidth,1,RGFormat,FloatType);
  private x=0;
  private y=0;
  private generation=-1;
  constructor(){
    for(let i=0;i<this.ink.length;i+=2)this.ink[i]=1; // min > max = blank
    this.texture.name='Recorder · measured ink';
    this.texture.wrapS=RepeatWrapping;
    this.texture.minFilter=this.texture.magFilter=NearestFilter;
    this.texture.needsUpdate=true;
  }
  private stroke(column:number,a:number,b:number,replace:boolean){
    const i=2*(column&(chartWidth-1));
    this.ink[i]=Math.min(replace?1:this.ink[i],a,b);
    this.ink[i+1]=Math.max(replace?0:this.ink[i+1],a,b);
  }
  record(m:GovernorMotion){
    // CylinderGeometry u=0 faces +Z. At the fixed nib it decreases by
    // exactly the angle through which the drum has turned.
    const x=-m.angle*chartWidth/(turn*c.gear),y=.5+(m.nib-.25)/c.height;
    if(this.generation!==m.generation||x>this.x){
      this.generation=m.generation;
      this.stroke(Math.floor(x),y,y,true);
    }else{
      if(x===this.x&&Math.abs(y-this.y)<1e-7)return;
      const start=Math.floor(this.x),end=Math.floor(x);
      // Compute the intersection with each column boundary in unwrapped
      // coordinates. Only the write address wraps, including at u=0.
      const slope=x===this.x?0:(y-this.y)/(x-this.x);
      for(let k=Math.min(start,end+chartWidth-1);k>=end;k--){
        const a=k===start?this.y:y+(k+1-x)*slope;
        const b=k===end?y:y+(k-x)*slope;
        this.stroke(k,a,b,k!==start);
      }
    }
    this.x=x;this.y=y;
    this.texture.needsUpdate=true;
  }
}

// Both paper and ink use the same cylindrical UV. Draw the engraved grid
// analytically, leaving the stock's one existing map sampler for the roll.
export const chartFragment=/* glsl */`
  vec2 chart=vMapUv;
  float cells=float(textureSize(map,0).x);
  int column=int(floor(fract(chart.x)*cells));
  // Include the two neighbouring strips in the nib footprint so that
  // a near-vertical trace survives minification and the join at u=0.
  float edge=1.;
  for(int i=-1;i<=1;i++){
    int id=(column+i+int(cells))%int(cells);
    vec2 ink=texelFetch(map,ivec2(id,0),0).rg;
    float across=2.740*max(0.,abs(fract(chart.x*cells)-.5-float(i))-.5)/cells;
    edge=min(edge,max(across,max(ink.x-chart.y,chart.y-ink.y)));
  }
  vec2 ledger=chart*vec2(48.,20.);
  vec2 dist=abs(fract(ledger+.5)-.5);
  vec2 aa=max(vec2(.004),fwidth(ledger));
  vec2 ruled=1.-smoothstep(vec2(.008),.04+aa,dist);
  ruled*=1.-smoothstep(vec2(.32),vec2(1.0),aa);
  diffuseColor.rgb*=1.-.26*max(ruled.x,ruled.y);
  float coverage=1.-smoothstep(.0038,.0078+fwidth(chart.y)*.54,edge);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.011,.009),coverage);
`;
