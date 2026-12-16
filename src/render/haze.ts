import { sunlightShader } from './sunlight';
import { Data3DTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three';

// A small periodic density field. Trilinear sampling gives neighbouring
// rays the same eddies, including when a camera move reveals a new bay.
const size=64;
let density:Uint8Array<ArrayBuffer>|undefined;
function turbulence() {
  const values=new Uint8Array(size**3);
  const energy=new Float32Array(values.length);
  let seed=0x4652414d;
  for(let f=4,strength=.56;f<=32;f*=2,strength*=.535){
    const grid=Float32Array.from({length:f**3},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296-.5;
    });
    const axis=Array.from({length:size},(_,i)=>{
      const x=i*f/size,lo=Math.floor(x),t=x-lo;
      return {lo,hi:(lo+1)%f,t:t*t*(3-2*t)};
    });
    const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
    let k=0;
    for(const z of axis)for(const y of axis){
      const a=(z.lo*f+y.lo)*f,b=(z.lo*f+y.hi)*f,c=(z.hi*f+y.lo)*f,d=(z.hi*f+y.hi)*f;
      for(const x of axis){
        const ab=mix(mix(grid[a+x.lo],grid[a+x.hi],x.t),mix(grid[b+x.lo],grid[b+x.hi],x.t),y.t);
        const cd=mix(mix(grid[c+x.lo],grid[c+x.hi],x.t),mix(grid[d+x.lo],grid[d+x.hi],x.t),y.t);
        energy[k++]+=strength*mix(ab,cd,z.t);
      }
    }
  }
  for(let i=0;i<values.length;i++)values[i]=Math.max(0,Math.min(255,127.5+energy[i]*409));
  return values;
}

// The film and fire read the same fixed field but own separate GPU
// textures. Arming a fault must not regenerate four octaves of noise.
export function makeHazeField(){
  const field=new Data3DTexture(density??=turbulence(),size,size,size);
  field.format=RedFormat;
  field.magFilter=field.minFilter=LinearFilter;
  field.wrapS=field.wrapT=field.wrapR=RepeatWrapping;
  field.needsUpdate=true;
  return field;
}

export const mediumShader=/* glsl */`
  uniform highp sampler3D airField;
  uniform float airTime;
  // Two currents carry the vapour across the room at different speeds.
  float density(vec3 p) {
    vec3 wind=vec3(.069,.048,-.041)*airTime;
    vec3 flow=(p-wind)*vec3(.108,.204,.132);
    float curl=texture(airField,flow.zxy*.63+.014*airTime).r-.5;
    float billow=texture(airField,flow+vec3(.14,-.17,.085)*curl).r;
    float wisp=texture(airField,flow.yzx*2.15+.09*wind.zxy+billow*.32).r;
    return smoothstep(.25,.74,.72*billow+.28*wisp);
  }

  ${sunlightShader}

`;

export const hazeShader=/* glsl */`
  const float glassLod=1.66;
  ${mediumShader}
  uniform float samplePhase,ruptureTime;
  uniform vec4 fireLight;
  // The moving front picks up settled powder from each of the four
  // landings. Integrate it along the same clipped path as the window rays.
  float liftedDust(vec3 p){
    if(p.y>3.93)return 0.;
    vec2 site=p.xz-vec2(0.,-4.);
    float r=length(site);
    float floorY=r<2.18?.55:r<4.12?0.:r<6.28?.61:r<8.52?1.24:1.92;
    float y=p.y-floorY;
    float t=ruptureTime-.051*r-.047;
    if(y<0.||y>1.89||t<=0.||t>=4.3)return 0.;
    float lift=1.-exp(-t*3.41);
    vec2 axis=site/max(.14,r);
    vec3 flow=vec3(site.x,y,site.y)-vec3(axis.x*1.44,.54,axis.y*1.44)*lift;
    float shape=texture(airField,flow*vec3(.123,.46,.123)+.033*t).r;
    float h=(.27+lift*.91)*(.68+.54*shape);
    if(y>h+.46)return 0.;
    float grain=texture(airField,flow.zxy*.718+.23*shape-.046*t).r;
    float front=smoothstep(.0,.135,t)*(1.-smoothstep(.19,4.3,t));
    float crest=1.-smoothstep(.04,.68,t);
    float tumble=1.-smoothstep(.05,h+.36,y+.43*(.53-grain));
    float heterogeneity=smoothstep(.19,.77,.58*shape+.42*grain);
    return (.51+.89*crest)*front*tumble*heterogeneity*smoothstep(.0,.049,y);
  }
  uniform mat4 worldFromView;
  uniform highp sampler3D airLight;
  uniform float airBounce;
  uniform vec4 smoke[3];
  // World-space smoke columns share the atmospheric density field. The
  // integration ends at the visible surface, even inside a moving gear.
  float sootDensity(vec3 here,vec4 vent){
    if(vent.w<.04)return 0.;
    vec3 d=(here-vent.xyz)/vent.w;
    float h=d.y;
    if(h<-.13||h>3.32)return 0.;
    d.xz+=h*vec2(.068*sin(h*3.1-airTime*1.4)+.117,.1*cos(h*2.7-airTime*1.23));
    float radius=.21+.399*h;
    float r2=dot(d.xz,d.xz)/(radius*radius);
    if(r2>1.82)return 0.;
    float billow=density(here*2.29-vec3(.12,.89,.06)*airTime);
    float core=1.-smoothstep(.15,1.76,r2+.79*(.51-billow));
    return (.23+.94*billow)*core*smoothstep(-.13,.23,h)*(1.-smoothstep(1.38,3.28,h));
  }
  uniform vec3 lamps[9],lampColour[9],lanterns[3],lanternAxes[3];
  // Three hooded lights on the retaining ring. The cone and colour follow
  // the actual lamp axes, clipped to the same visible ray as the cold shafts.
  vec3 crownLight(vec3 site){
    vec3 power=vec3(0.);
    for(int i=0;i<3;i++){
      vec3 delta=site-lanterns[i];
      float along=dot(delta,lanternAxes[i]);
      float r=.147+.477*max(along,0.);
      float offset=dot(delta,delta)-along*along;
      float cone=1.-smoothstep(.25,1.68,offset/(r*r));
      float taper=smoothstep(.02,.23,along)*(1.-smoothstep(2.42,4.52,along));
      power+=(i==1?vec3(.243,.35,.423):vec3(.54,.304,.13))*cone*taper/(.47+along*along);
    }
    return power;
  }
  uniform float lampPower[9];

  // Radiance around the pool of each lamp. The distance to the closest
  // point on the visible ray determines how much of the pool is in view.
  vec3 air(vec3 dir,float end) {
    vec3 fog=vec3(0.);
    vec3 travel=mat3(worldFromView)*dir;
    for(int i=0;i<9;i++) {
      if(lampPower[i]<.001)continue;
      vec3 colour=lampColour[i];
      vec3 lamp=lamps[i];
      float nearT=dot(lamp,dir);
      if(nearT<.1 || nearT>end+1.)continue;
      vec3 delta=mat3(worldFromView)*(dir*nearT-lamp);
      float d2=dot(delta,delta);
      if(d2>2.65)continue;
      float mask=smoothstep(-.61,.39,end-nearT);
      vec3 here=worldFromView[3].xyz+travel*nearT;
      float plume=density(here);
      float shade=1.-.81*smoothstep(-.11,.47,delta.y);
      fog+=colour*lampPower[i]*mask*(.32+plume)*shade*(.175*exp(-d2*1.9)+.72*exp(-d2*16.));
      // Light escaping below the reflector widens towards the worktop.
      // Integrate across the cone, fading the last sample at the surface.
      if(d2<1.38 && delta.y<.46)for(int j=-2;j<=2;j++){
        float t=float(j)*.235;
        vec3 p=delta+t*travel;
        float reach=smoothstep(-.07,.06,-p.y)*(1.-smoothstep(.41,1.14,-p.y));
        float r=.137-.64*min(p.y,0.);
        float beam=1.-smoothstep(.16,1.59,dot(p.xz,p.xz)/(r*r));
        fog+=colour*lampPower[i]*reach*beam*smoothstep(-.14,.14,end-nearT-t)*(.03+.189*density(here+t*travel));
      }
    }
    return fog;
  }

  // Henyey–Greenstein, in units of isotropic scattering. The glass
  // projectors share the attenuation and shadows used on the surfaces.
  float phaseFunction(float cosine) {
    const float g=.365;
    float d=1.+g*g-2.*g*clamp(cosine,-1.,1.);
    return (1.-g*g)*inversesqrt(d*d*d);
  }

  // Equal distances in the room instead of a fixed ray count per pixel.
  // A nearby dial ends the integral after a few centimetres. Moving its
  // silhouette cannot shift the entire shaft behind the edge. Four spatial
  // strata interleave with the lens sequence, staying in their own strata.
  vec4 scatter(vec3 dir,float end) {
    if(!enabled || end<.4)return vec4(0.);
    const float stride=.344;
    vec3 origin=worldFromView[3].xyz,travel=mat3(worldFromView)*dir;
    float reach=min(26.,end);
    // No workshop fog behind the open roof or outside the clerestory.
    if(travel.y>.001)reach=min(reach,(8.14-origin.y)/travel.y);
    vec2 o=origin.xz-vec2(0.,-4.);
    float a=max(.00001,dot(travel.xz,travel.xz)),b=dot(o,travel.xz);
    reach=min(reach,(sqrt(max(0.,b*b+a*(154.76-dot(o,o))))-b)/a);
    vec2 pattern=mod(floor(gl_FragCoord.xy),2.);
    float jitter=.125+.25*pattern.y+.5*mod(pattern.x+pattern.y,2.)+samplePhase;
    vec3 stepRoom=mat3(worldFromView)*dir*stride;
    vec3 here=worldFromView[3].xyz+stepRoom*jitter;
    vec4 delta=vec4(dir*stride,0.);
    vec3 dq=(windowFromView*delta).xyz;
    vec3 q=windowFromView[3].xyz+dq*jitter;
    float power=phaseFunction(dot(travel,toSun));
    vec3 radiance=vec3(0.),ambient=vec3(0.);
    float column=0.,soot=0.,mist=0.;
    bool dust=ruptureTime>=0.&&ruptureTime<5.04;
    vec3 colour=mix(vec3(1.,.23,.033),vec3(1.,.62,.29),exp(-max(0.,ruptureTime)*9.5));
    bool venting=smoke[0].w+smoke[1].w+smoke[2].w>.04;
    float throughput=1.;
    // Slowly varying density and indirect light can be shared between
    // neighbours. Projected leadwork and its moving occluders cannot.
    for(int i=0;i<76;i++){
      float metres=reach-float(i)*stride;
      if(metres<=0.)break;
      float ds=min(stride,metres);
      if(venting)for(int k=0;k<3;k++)soot+=ds*sootDensity(here,smoke[k]);
      if((i&1)==0){
        vec3 centre=here+.5*stepRoom;
        float drift=density(centre);
        float layer=smoothstep(.86,2.4,centre.y)*(1.-smoothstep(3.2,6.1,centre.y));
        vec3 radial=centre-vec3(0.,2.8,-4.);
        float engine=1.-smoothstep(5.,19.,dot(radial,radial));
        mist=.055+(.49+.52*layer+.35*engine)*drift*drift+.073*layer;
        if(airBounce>0.&&(i&3)==0){
          vec3 probe=centre+stepRoom-vec3(0.,0.,-4.);
          vec3 value=texture(airLight,probe/vec3(25.2,8.4,25.2)+vec3(.5,0.,.5)).rgb;
          ambient=min(.8*value*value,vec3(.158))*airBounce;
        }
      }
      vec3 source=throughGlass(q,here)*power*2.42;
      vec3 radial=here-vec3(0.,2.8,-4.);
      if(dot(radial.xz,radial.xz)<15.5 && here.y>1.82 && here.y<6.12)source+=crownLight(here)*.82;
      float mass=mist*ds;
      float powder=0.;
      vec3 light=vec3(0.);
      if(dust){
        powder=liftedDust(here)*ds*.48;
        vec3 toFire=fireLight.xyz-here;
        float r2=dot(toFire,toFire);
        light=colour*fireLight.w/(1.52+r2);
      }
      float extinction=mass*.041+powder;
      vec3 inScatter=(source*vec3(.152,.141,.118)+ambient*.053+.155*light)*mass;
      vec3 dustLight=(vec3(.101,.081,.059)+.36*source+light*1.22)*powder;
      radiance+=(inScatter+dustLight)*(throughput*(1.-.5*extinction));
      throughput*=1.-extinction*(1.-.5*extinction);
      column+=extinction;
      q+=dq;
      here+=stepRoom;
    }
    vec3 sky=vec3(.034,.057,.079)*mix(1.,.55,airBounce);
    float black=soot*1.43;
    vec3 vapour=radiance+sky*(1.-throughput);
    return vec4(mix(vec3(.006,.0068,.0073),vapour,exp(-.81*black)),column+black);
  }
`;
