import {
  Float32BufferAttribute, MeshStandardMaterial, Vector3, type TubeGeometry,
} from 'three';
import { reflectionShader } from '../render/baked-light';
import { bindGlass } from '../render/transmission';

type Signal={value:number};
type Vessel={
  radius:number;
  length:number;
  phase:number;
  curved?:boolean;
  amber?:boolean;
  level?:Signal;
  travel?:Signal;
  pressure?:Signal;
};

// TubeGeometry's radial UV coordinate wraps on the underside. Carry the
// tangent of each section as well so a bent tube refracts like a succession
// of cylinders in its own frame, including on the mirrored engine banks.
export function carryAxis(tube:TubeGeometry){
  const axis=new Float32BufferAttribute(new Float32Array(3*tube.attributes.position.count),3);
  const stride=tube.parameters.radialSegments+1;
  for(let i=0;i<axis.count;i++){
    const t=tube.tangents[Math.floor(i/stride)];
    axis.setXYZ(i,t.x,t.y,t.z);
  }
  tube.setAttribute('pipeAxis',axis);
}

const common=/* glsl */`
  varying vec3 vessel,axial;
  uniform vec3 pipeSize;
  uniform float glassTime;
  uniform bool localAvailable;
  float seedDrop(vec2 p) {
    vec3 v=fract(p.xyx*vec3(.1031,.11369,.13787));
    v+=dot(v,v.yzx+19.19);
    return fract((v.x+v.y)*v.z);
  }
  // Local coordinates wrap at an integer number of columns. A small
  // subset of beads grows, slips and leaves a thinning vertical trail.
  vec3 condensate(float columns,float gravity,float phase) {
    vec2 scale=vec2(columns,columns/(PI2*pipeSize.x));
    vec2 cell=vessel.xy*scale+vec2(pipeSize.z*13.44,phase);
    float lane=floor(cell.x);
    float key=mod(lane,columns);
    float seed=seedDrop(vec2(key,phase));
    float runoff=step(.71,seed)*smoothstep(.4,.92,abs(gravity));
    float clock=glassTime*(.044+.058*seed)+seed*11.;
    float slide=floor(clock)+smoothstep(.51,.94,fract(clock));
    cell.y+=seed*19.+gravity*runoff*(slide*2.37+.019*glassTime);
    vec2 id=vec2(key,floor(cell.y));
    float s=seedDrop(id);
    float wide=.049+.157*s*s*s;
    vec2 p=fract(cell)-.5;
    p-=.45*vec2(seedDrop(id+3.7)-.5,seedDrop(id+1.6)-.5);
    p.x+=.042*sin(4.*cell.y+16.*seed)*runoff;
    p.y*=1.-.26*runoff;
    p/=wide;
    float d2=dot(p,p);
    float aa=clamp(fwidth(d2),.03,.63);
    float visible=smoothstep(.45,.68,s)*(1.-smoothstep(.045,.23,fwidth(cell.x)));
    float cap=(1.-smoothstep(.77-aa,1.+aa,d2))*visible;
    float streak=exp(-p.x*p.x*2.9)*smoothstep(.28,.84,p.y*gravity)
      *(1.-smoothstep(.84,2.48,abs(p.y)))*runoff*visible;
    return vec3(p*cap+.16*streak*vec2(p.x,0.),cap+.28*streak);
  }
  vec3 localRay(vec3 dir,float rough){
    if(!localAvailable)return vec3(.027,.047,.062);
    vec3 pos=cameraPosition-vViewPosition*mat3(viewMatrix)-vec3(0.,0.,-4.);
    return reflectedRoom(pos,dir*mat3(viewMatrix),rough);
  }
  float schlick(float cosine,float f0){
    return f0+(1.-f0)*pow(1.-clamp(cosine,0.,1.),5.);
  }
`;

const optics=/* glsl */`
  uniform sampler2D glassSource,glassDepth;
  uniform mat4 glassProjection;
  uniform vec2 glassClip;
  uniform bool glassAvailable;
  uniform float liquidLevel,fluidTravel,fluidPressure;
  float behind(vec2 uv){
    float z=texture2D(glassDepth,uv).r;
    return glassClip.x*glassClip.y/(glassClip.y-z*(glassClip.y-glassClip.x));
  }
  vec2 ontoFilm(vec3 p){
    vec4 q=glassProjection*vec4(p,1.);
    return .5+.5*q.xy/max(.001,q.w);
  }
  // Refract across the wall, the inside of the bore, and the far wall.
  // Each intersection is solved in the plane perpendicular to the run.
  // Clip the transmitted ray to scene depth. At a disocclusion we have
  // the local radiance captures, not the colour of the foreground lip.
  vec3 transmitted(vec3 eye,vec3 n,vec3 axis,float ior,float radius,
                   out float path,out float critical){
    const float glassIOR=1.49;
    const float inner=.909;
    vec3 wallRay=refract(-eye,n,1./glassIOR);
    vec3 lateral=wallRay-axis*dot(axis,wallRay);
    float aa=max(.0001,dot(lateral,lateral));
    float b=dot(lateral,n);
    float proj=max(0.,b*b-aa*(1.-inner*inner));
    float wall=min(1.,(-b-sqrt(proj))/aa);
    vec3 into=normalize(n+wall*lateral);
    vec3 core=refract(wallRay,into,glassIOR/ior);
    critical=1.-smoothstep(.0001,.032,proj)*step(.5,dot(core,core));
    if(dot(core,core)<.5)core=wallRay;
    lateral=core-axis*dot(axis,core);
    float chord=clamp(-2.*inner*dot(into,lateral)/max(.0001,dot(lateral,lateral)),.0,5.6);
    path=chord*radius;
    vec3 farSide=normalize(inner*into+chord*lateral);
    vec3 exitWall=refract(core,-farSide,ior/glassIOR);
    vec3 outside=normalize(inner*farSide+wall*(exitWall-dot(exitWall,axis)*axis));
    vec3 ray=refract(exitWall,-outside,glassIOR);
    float tir=1.-step(.5,dot(ray,ray));
    critical=max(critical,tir);
    if(tir>.5)ray=reflect(-eye,n);
    vec3 local=localRay(ray,.079);
    if(!glassAvailable)return local;
    vec2 uv=gl_FragCoord.xy/vec2(textureSize(glassSource,0));
    float range=max(.0,behind(uv)-vViewPosition.z);
    vec3 start=-vViewPosition;
    vec3 exitPoint=start+radius*(wall*(wallRay+exitWall)+chord*core);
    float travel=max(0.,range+exitPoint.z-start.z)/max(.12,-ray.z);
    // Limit the screen-space trace to the neighbouring apparatus. The
    // same cylinder continues to see the windows outside the viewport.
    float horizon=min(travel,.19+radius*4.3);
    vec2 target=ontoFilm(exitPoint+ray*horizon);
    vec2 edges=min(target,1.-target);
    float screen=smoothstep(.0,.043,min(edges.x,edges.y))*smoothstep(.025,.28,-ray.z);
    float depth=behind(target)-vViewPosition.z;
    // Do not pick up a second copy of a nearby bubble at the
    // distant exit ray as well as at its own position in the bore.
    screen*=smoothstep(radius*1.95,radius*2.32,depth);
    screen*=1.-.54*smoothstep(radius*3.,radius*14.,range);
    vec3 farColour=mix(local,texture2D(glassSource,target).rgb,screen);
    // Air pockets, the float and the delivered spindle are *inside* the
    // cylinder. End the path at that surface instead of the back glass.
    float inside=1.-smoothstep(radius*.98,radius*2.24,range);
    vec2 bent=ontoFilm(start+core*min(path,range/max(.2,-core.z)));
    float d=behind(bent)-vViewPosition.z;
    float hit=1.-smoothstep(radius*1.71,radius*2.3,d);
    vec2 sampleUV=mix(uv,bent,hit*smoothstep(0.,.015,d)*.33);
    path=mix(path,min(path,range/max(.2,-core.z)),inside);
    return mix(farColour,texture2D(glassSource,sampleUV).rgb,inside);
  }
`;

const liquid=/* glsl */`
  vec3 eye=normalize(vViewPosition);
  vec3 axis=normalize(axial);
  float radius=vessel.z;
  float angle=PI2*vessel.x;
  float height=vessel.y;
  float travel=height-fluidTravel;
  float swirl=sin(17.3*travel+.56*sin(6.8*travel+angle)+2.*angle);
  float eddy=sin(8.1*travel-3.*angle+.69*swirl);
  float density=.89+.076*swirl+.042*eddy+fluidPressure*.083;
  #ifdef USE_COLOR
    density*=.68+.46*vColor.g;
  #endif
  #ifdef GAUGE
    float contact=liquidLevel-height;
    if(contact<0.)discard;
    float meniscus=1.-smoothstep(.0,.0046,contact);
    normal=normalize(normal+axis*(.42*meniscus));
    density*=1.+.31*meniscus;
  #endif
  float path,critical;
  #ifdef AMBER
    vec3 extinction=vec3(1.78,8.9,19.6);
    float ior=1.46;
    vec3 body=vec3(.252,.068,.009);
  #else
    vec3 extinction=vec3(14.6,3.38,3.12);
    float ior=1.333;
    vec3 body=vec3(.006,.114,.107);
  #endif
  vec3 background=transmitted(eye,normal,axis,ior,radius,path,critical);
  vec3 beer=exp(-extinction*(path*density));
  vec3 scatter=body*(.42+.14*eddy+.15*swirl+.31*fluidPressure)
    +min(outgoingLight,vec3(.51))*.53;
  float grazing=1.-abs(dot(eye,normal));
  float focus=pow(max(0.,1.-abs(grazing-.417+.018*eddy)*7.9),2.);
  vec3 caustic=body*focus*(.22+.49*max(0.,swirl))*(.62+fluidPressure);
  vec3 through=background*beer+scatter*(1.-beer)+caustic;
  vec3 inside=localRay(reflect(-eye,normal),.093);
  float rim=schlick(1.-grazing,.007);
  outgoingLight=mix(through,inside*.81+scatter*.41,min(.91,critical*.68+rim));
  diffuseColor.a=glassAvailable?1.:.58;
`;

const shell=/* glsl */`
  vec3 eye=normalize(vViewPosition);
  vec3 axis=normalize(axial);
  vec3 tangent=normalize(cross(axis,normal)+vec3(1.e-6));
  float gravity=dot(axis,mat3(viewMatrix)*vec3(0.,1.,0.));
  vec3 drops=condensate(16.,gravity,4.75)+condensate(39.,0.,8.23)*.74;
  float hand=sin(31.*vessel.y+sin(PI2*vessel.x*6.))*.0027;
  vec3 skin=normalize(normal+tangent*(hand+.47*drops.x)+axis*(.39*drops.y));
  float cosI=clamp(dot(skin,eye),0.,1.);
  float f=schlick(cosI,.0387);
  vec3 r=reflect(-eye,skin);
  vec3 environment=localRay(r,.051);
  // A curved drop also gathers diffuse light from the reflected room.
  // The actual direct source and shadowing already enter directSpecular.
  // Integrate the upper hemisphere, attenuated by local probe radiance.
  float bounced=dot(environment,vec3(.2126,.7152,.0722));
  float skyShare=smoothstep(-.24,.87,(r*mat3(viewMatrix)).y);
  float glintDrop=.51*skyShare*bounced/(.13+bounced);
  vec3 light=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
  float stripe=1.-smoothstep(.0,.38,cosI);
  vec3 glint=environment*(.73+.24*drops.z)+min(light*2.62,vec3(2.8));
  glint+=vec3(.037,.061,.064)*(stripe+.43*drops.z);
  glint+=vec3(.53,.68,.75)*drops.z*glintDrop;
  #ifdef AIR_CYLINDER
    float path,critical;
    vec3 background=transmitted(eye,skin,axis,1.,vessel.z,path,critical);
    float reflectance=clamp(f*(1.74-f)+.23*critical+.093*drops.z,.04,.94);
    outgoingLight=mix(background*vec3(.965,.99,.995),glint,reflectance);
    diffuseColor.a=glassAvailable?1.:.15+f*.72;
  #else
    outgoingLight=glint;
    diffuseColor.a=min(.88,f*1.62+.072*stripe+.47*drops.z);
  #endif
`;

function opticalFinish(spec:Vessel,mode:'liquid'|'shell'|'air'){
  const core=mode==='liquid',transmit=mode!=='shell';
  const material=new MeshStandardMaterial({
    color:core?(spec.amber?0xc67523:0x159f95):0xcce6e7,metalness:0,roughness:core?.14:.089,
    transparent:true,depthWrite:transmit,opacity:core?.57:.112,
    vertexColors:core&&!!spec.curved,
  });
  const frame=bindGlass(material,transmit);
  const flags=(spec.curved?'#define BENT_PIPE\n':'')+(spec.amber?'#define AMBER\n':'')+
    (spec.level?'#define GAUGE\n':'')+(mode==='air'?'#define AIR_CYLINDER\n':'');
  material.name='Optics · '+mode;
  material.customProgramCacheKey=()=> 'vessel-2-'+mode+flags;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,frame,{
      pipeSize:{value:new Vector3(spec.radius,spec.length,spec.phase)},
      fluidTravel:spec.travel??{value:0},fluidPressure:spec.pressure??{value:0},
      liquidLevel:spec.level??{value:0},
    });
    shader.vertexShader=flags+`
      uniform vec3 pipeSize;
      varying vec3 vessel,axial;
      #ifdef BENT_PIPE
        attribute vec3 pipeAxis;
      #endif
    `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      #ifdef BENT_PIPE
        vec2 site=uv.yx;
        axial=mat3(modelViewMatrix)*pipeAxis;
      #else
        vec2 site=uv;
        axial=modelViewMatrix[1].xyz;
      #endif
      vessel=vec3(site.x,site.y*pipeSize.y,pipeSize.x*length(mat3(modelViewMatrix)*normal));`);
    if(core&&spec.curved)shader.vertexShader=shader.vertexShader.replace(
      '#include <color_vertex>','#include <color_vertex>\nvColor.rgb*=255./180.;');
    shader.fragmentShader=flags+shader.fragmentShader
      .replace('#include <common>','#include <common>\n'+reflectionShader)
      .replace('#include <lights_pars_begin>',common+(transmit?optics:'')+'\n#include <lights_pars_begin>')
      .replace('#include <opaque_fragment>',(core?liquid:shell)+'\n#include <opaque_fragment>');
  };
  return material;
}

export function liquidColumn(spec:Vessel){return opticalFinish(spec,'liquid');}
export function glassWall(spec:Vessel){return opticalFinish(spec,'shell');}
export function airCylinder(radius:number,length:number,phase=0){
  return opticalFinish({radius,length,phase},'air');
}
