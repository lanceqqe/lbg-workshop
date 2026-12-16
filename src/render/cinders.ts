import {
  CustomBlending, OneFactor, SrcAlphaFactor, ZeroFactor, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, PlaneGeometry, ShaderMaterial, Vector2, type Scene, type Texture, type Vector3,
} from 'three';
import type { ReleaseSource } from '../workshop/pressure-release';

// The same closed-form trajectory is evaluated at both shutter endpoints
// and along the smoke ribbon. Acceleration and drag stay independent of fps.
const flight=/* glsl */`
  attribute vec4 launch,velocity,life;
  uniform float elapsed;
  uniform vec2 viewport;
  varying float distanceZ;
  vec3 path(float t){
    t=max(0.,t);
    float drag=velocity.w;
    float dragTime=(1.-exp(-drag*t))/drag;
    vec3 p=launch.xyz+velocity.xyz*dragTime;
    float seed=life.z;
    if(life.w>1.5){
      vec2 wind=vec2(sin(seed*82.+2.73*t),cos(seed*13.-2.1*t));
      p.xz+=wind*t*.18;
      p.y+=t*(.49+.46*seed-.28*t);
    }else p.y-=9.81*(t-dragTime)/drag;
    return p;
  }
  vec2 tangent(vec4 a,vec4 b){
    vec2 v=(a.xy/max(.063,a.w)-b.xy/max(.063,b.w))*viewport;
    return length(v)>.0001?normalize(v):vec2(cos(life.z*22.),sin(life.z*22.));
  }
`;
const depth=/* glsl */`
  uniform sampler2D depthMap,paths;
  uniform vec2 planes,viewport;
  varying float distanceZ;
  float visibility(){
    #ifdef DIRECT
      return 1.;
    #else
      vec2 uv=gl_FragCoord.xy/viewport;
      float z=texture2D(depthMap,uv).r;
      float wall=planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
      float visible=smoothstep(-.007,.036,wall-distanceZ);
      vec4 gas=texture2D(paths,uv);
      float ahead=distanceZ*gas.a-gas.b;
      return visible*(1.-gas.a*smoothstep(-.43,.91,ahead));
    #endif
  }
`;

const sparkVertex=/* glsl */`
  ${flight}
  varying vec4 tint,shape;
  void main(){
    float t=elapsed-launch.w,u=t/life.x;
    if(t<=0.||u>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
    float seed=life.z;
    bool fleck=life.w<.5,coal=life.w>1.5;
    float spin=cos(17.31*seed+t*(6.37+17.2*seed));
    float shutter=(fleck?.0105:coal?.003:.0067)*(.47+.88*seed);
    vec3 world=path(t);
    vec4 end=projectionMatrix*viewMatrix*vec4(world,1.);
    vec4 start=projectionMatrix*viewMatrix*vec4(path(t-shutter),1.);
    if(min(end.w,start.w)<.065||world.y>8.31){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec2 dir=tangent(end,start);
    vec2 normal=vec2(-dir.y,dir.x);
    float actual=.5*life.y*projectionMatrix[1].y*viewport.y/end.w;
    float radius=clamp(actual*(fleck?1.:.58+.82*abs(spin)),.56,coal?3.1:5.3);
    float edge=2.94*radius;
    float lengthPx=length((end.xy/end.w-start.xy/start.w)*viewport)*.5;
    gl_Position=mix(start,end,uv.x);
    distanceZ=gl_Position.w;
    gl_Position.xy+=(dir*position.x+normal*position.y)*edge*2.*gl_Position.w/viewport;
    shape=vec4(mix(-edge,lengthPx+edge,uv.x),edge*position.y,lengthPx,radius);
    float fade=(1.-smoothstep(fleck?.36:.53,1.,u))*smoothstep(.0,.017,t);
    float heat=clamp((coal?.54:1.)*(1.-.76*u)*(.72+.37*seed),0.,1.);
    float pulse=coal?.58+.39*sin(t*7.81+seed*51.)*spin:.75+.25*spin;
    float peak=(fleck?5.22:coal?3.34:8.13)*pulse;
    vec3 energy=peak*vec3(1.,.049+.52*heat*heat,.003+.18*pow(heat,4.));
    float reach=length(world.xz-vec2(0.,-4.));
    float floorY=reach<2.18?.55:reach<4.12?0.:reach<6.28?.61:reach<8.52?1.24:1.92;
    fade*=smoothstep(-.016,.052,world.y-floorY)*(1.-smoothstep(11.8,12.46,reach));
    tint=vec4(energy,fade*clamp(actual*1.84,.24,1.)*smoothstep(.07,.56,end.w));
  }
`;
const sparkFragment=/* glsl */`
  ${depth}
  varying vec4 tint,shape;
  void main(){
    float along=clamp(shape.x,0.,shape.z);
    float f=(along+.64)/(shape.z+.64);
    float tail=mix(.028,1.,f*f);
    float r=length(vec2(shape.x-along,shape.y))/(shape.w*(.51+.49*f));
    float core=1.-smoothstep(.06,1.24,r);
    float glow=core+.145*exp(-r*r*.51);
    float a=glow*tail*tint.a;
    if(a<.002)discard;
    gl_FragColor=vec4(tint.rgb*vec3(1.,.46+.54*f,.17+.83*f),a*visibility());
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const trailVertex=/* glsl */`
  ${flight}
  varying vec3 site;
  varying vec4 trail;
  void main(){
    float t=elapsed-launch.w;
    float memory=.38+.53*life.z;
    float u=t-memory*(1.-uv.y);
    if(t<=0.||t>memory+life.x){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec3 p=path(u);
    float lag=t-max(0.,u);
    vec3 lift=vec3(.083*sin(life.z*22.+u*13.2),.74+life.z*.41,.15*cos(life.z*5.+u*8.7));
    p+=lift*lag;
    vec4 arc=viewMatrix*vec4(p,1.);
    vec4 end=projectionMatrix*arc;
    vec4 start=projectionMatrix*viewMatrix*vec4(path(u-.012)+lift*(lag+.012),1.);
    vec2 dir=tangent(end,start);
    float width=.017+.36*lag;
    arc.xy+=vec2(dir.y,-dir.x)*width*position.x;
    gl_Position=projectionMatrix*arc;
    distanceZ=-arc.z;
    float alpha=smoothstep(0.,.061,u)*(1.-smoothstep(.41,1.,u/life.x))
      *smoothstep(.001,.061,lag)*(1.-smoothstep(.13,1.,lag/memory));
    site=p*vec3(.91,1.72,.91)-vec3(.0,.54*t,0.);
    trail=vec4(position.x,life.z,alpha,lag);
  }
`;
const trailFragment=/* glsl */`
  ${depth}
  uniform highp sampler3D flow;
  varying vec3 site;
  varying vec4 trail;
  void main(){
    vec4 billow=texture(flow,site*.62+trail.y);
    vec3 fold=texture(flow,site.zxy*1.65+billow.rgb*.15+trail.x*.067).rgb;
    float edge=abs(trail.x+.54*(billow.g-.5));
    float d=(1.-smoothstep(.0,.92,edge))*smoothstep(.21,.78,billow.r*.41+fold.r*.59);
    float a=d*trail.z*.72;
    if(a<.003)discard;
    vec3 ash=vec3(.035,.032,.029)+vec3(.123,.103,.083)*billow.b;
    ash+=vec3(.8,.14,.012)*exp(-trail.w*16.);
    gl_FragColor=vec4(ash,a*visibility());
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

type Inputs={
  elapsed:{value:number};depthMap:{value:Texture|null};paths:{value:Texture};flow:{value:Texture};
  planes:{value:Vector2};
};

export function makeCinders(uniforms:Inputs,capacity:number){
  const viewport={value:new Vector2(1,1)},group=new Group();
  const inputs={...uniforms,viewport};
  function batch(count:number,smoke:boolean){
    const plane=new PlaneGeometry(2,2,1,smoke?14:1);
    const geometry=new InstancedBufferGeometry();
    geometry.setIndex(plane.index);
    for(const name of ['position','uv'])geometry.setAttribute(name,plane.attributes[name]);
    function bind(name:string){
      const a=new InstancedBufferAttribute(new Float32Array(count*4),4);
      geometry.setAttribute(name,a);
      return a;
    }
    const launch=bind('launch'),velocity=bind('velocity'),life=bind('life');
    const material=new ShaderMaterial({
      uniforms:inputs,transparent:true,depthWrite:false,depthTest:false,
      vertexShader:smoke?trailVertex:sparkVertex,fragmentShader:smoke?trailFragment:sparkFragment,
    });
    if(!smoke){
      // Do not change the material and optical coverage held in HDR alpha.
      material.blending=CustomBlending;
      material.blendSrc=SrcAlphaFactor;material.blendDst=OneFactor;
      material.blendSrcAlpha=ZeroFactor;material.blendDstAlpha=OneFactor;
    }
    const mesh=new Mesh(geometry,material);
    mesh.name=smoke?'Slag · smoke wakes':'Slag · filings and cooling cinders';
    mesh.renderOrder=smoke?8:9;
    mesh.frustumCulled=false;
    mesh.onBeforeRender=renderer=>{
      const target=renderer.getRenderTarget();
      if(target)viewport.value.set(target.width,target.height);
      else renderer.getDrawingBufferSize(viewport.value);
    };
    geometry.instanceCount=0;group.add(mesh);
    return {
      add(p:Vector3,wait:number,x:number,y:number,z:number,k:number,duration:number,r:number,seed:number,kind:number){
        const index=geometry.instanceCount++;
        launch.setXYZW(index,p.x,p.y,p.z,wait);
        velocity.setXYZW(index,x,y,z,k);
        life.setXYZW(index,duration,r,seed,kind);
      },
      direct(){
        material.defines={DIRECT:1};
        material.depthTest=true;
      },
      commit(){
        launch.needsUpdate=velocity.needsUpdate=life.needsUpdate=true;
      },
      mesh,
      dispose(){geometry.dispose();material.dispose();},
    };
  }
  const sparks=batch(1240+capacity*124,false),trails=batch(50+capacity*4,true);
  function release(sources:ReleaseSource[]){
    const random=Math.random;
    for(const {origin,kind,delay,size} of sources){
      const core=kind==='core',jet=kind==='outlet',main=core||jet;
      const count=core?635:jet?438:kind==='vent'?39:114;
      const bearing=Math.atan2(origin.x,origin.z+4);
      const streams=Array.from({length:main?13:5},()=>({
        yaw:bearing+(random()-.5)*(jet?2.81:6.2832),elevation:random()*2.1-.82,wait:random()*.134,
      }));
      for(let i=0;i<count;i++){
        const stream=streams[i%streams.length],seed=random();
        const type=i%11===0?1:i%4===0?2:0,coal=type===2,fine=type===0;
        const spread=.084+.92*random()**3;
        const yaw=stream.yaw+spread*(random()-.5)*2.;
        const pitch=stream.elevation+spread*(random()-.5)*1.41;
        const velocity=(coal?1.48+random()*4.43:fine?11+random()*21:7+random()*13)*(main?1:.64);
        const horizontal=velocity*Math.cos(pitch);
        const k=coal?1.62:fine?.94+random()*2.07:.66+random()*.7;
        const radius=(coal?.005+random()*.008:fine?.0016+random()*.0049:.006+random()*.011)*(main?1:.82);
        const duration=coal?2.1+random()*4.35:fine?.26+random()*.78:.73+random()*1.24;
        const start=delay+stream.wait+random()*(coal?.63:.066);
        const p=origin.clone();
        p.x+=size*(random()-.5)*.32;p.y+=size*(random()-.5)*.25;p.z+=size*(random()-.5)*.32;
        const x=Math.sin(yaw)*horizontal,y=coal?velocity:velocity*Math.sin(pitch),z=Math.cos(yaw)*horizontal;
        sparks.add(p,start,x,y,z,k,duration,radius,seed,type);
        if(type===1&&i%44===0)trails.add(p,start,x,y,z,k,duration,radius,seed,type);
      }
    }
    sparks.commit();trails.commit();
  }
  return {release,group,
    prepare(scene:Scene,direct:boolean){
      if(direct){sparks.direct();trails.direct();}
      scene.add(group);
    },
    tick(t:number){trails.mesh.visible=t<=4.96;sparks.mesh.visible=t<=9.5;},
    dispose(){group.removeFromParent();sparks.dispose();trails.dispose();},
  };
}
