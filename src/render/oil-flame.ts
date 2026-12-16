import { flameSheet,oilTiles } from './flame-sheet';

// The burn front is a thin layer between a fuel-rich stream and clear air.
// Integrate emission separately from extinction so hot filaments can be
// bright without turning the whole column into an opaque orange surface.
export const oilVertex=/* glsl */`
  uniform float frame;
  varying vec3 endPoint,eye,tileA,tileB,dimensions;
  varying vec4 lens;
${oilTiles}
  void main(){
    endPoint=position;
    dimensions=vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));
    eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    lens=vec4(gl_Position.zw,projectionMatrix[3].z,projectionMatrix[3].z/(projectionMatrix[2].z-1.));
    float base=mod(floor(frame),72.);
    tileA=oilTile(base);
    tileB=oilTile(mod(base+1.,72.));
  }
`;

export const oilFragment=/* glsl */`
  uniform highp sampler3D flow,oil;
  uniform sampler2D vapourDepth,vapourSource;
  uniform vec2 vapourClip,venting;
  uniform float bearing;
  uniform float age,power,salt,frame,blendFlow;
  varying vec3 endPoint,eye,tileA,tileB,dimensions;
  varying vec4 lens;
  ${flameSheet}
  vec2 gasAt(vec3 q,vec4 roll,vec4 lace){
    vec2 tracer=vec2(0.);
    if(blendFlow<1.){
      vec2 axis=q.xz-.5+(roll.zx-.5)*(.14+.63*q.y);
      float r=length(axis);
      float mixture=.223-.36*q.y-r+.18*(roll.a-.64)+.17*(lace.r-.5);
      tracer=vec2(max(0.,mixture*2.73),1.-smoothstep(.09,.37,r));
    }
    if(blendFlow==0.)return tracer;
    vec2 d=sampleOil(q,tileA,tileB,fract(frame));
    return mix(tracer,d,blendFlow);
  }

  vec4 parcel(vec3 p,inout float previous,out vec2 bend){
    float incoming=previous;previous=0.;
    bend=vec2(0.);
    float h=.5*p.y+.5;
    if(h>.91||h<.002)return vec4(0.);
    vec2 axis=p.xz;
    float drift=smoothstep(.01,.5,h);
    vec3 relative=dimensions*(p+vec3(0.,.916,0.));
    float clearance=1.;
    if(bearing>.001){
      // Keep a clear journal, split the feed around the flange, then
      // let the two streams meet and roll above the top of the wheel.
      float r=length(relative.xy);
      float rim=1.-smoothstep(.52*bearing,1.23*bearing,r);
      float gap=abs(relative.z);
      float wrap=rim*(1.-smoothstep(.043,.275,gap));
      axis.y-=wrap*.132*clamp(13.*axis.y,-1.,1.);
      axis.x+=.067*wrap*sin(age*11.4+salt+axis.y*8.);
      clearance=1.-wrap*(1.-smoothstep(.014,.078,gap))*.93;
      clearance*=smoothstep(.018,.069,r+.32*gap);
    }
    axis+=drift*vec2(.147*sin(3.31*age+salt-8.*h),.12*cos(2.65*age+.73*salt-7.*h));
    if(dot(axis,axis)>.86)return vec4(0.);
    vec3 seed=vec3(salt,.29*salt,.68*salt);
    vec3 uv=vec3(axis.x,h*2.04,axis.y)+seed-vec3(.064,1.19,-.035)*age;
    vec4 roll=textureLod(flow,uv*.72,0.);
    vec4 lace=textureLod(flow,uv.zxy*2.24+.246*roll.yzx,0.);
    float turbulence=.75*(roll.a-.68)+.96*(lace.g-.5);
    float shear=.084*(roll.r-.5)+.145*(h-.29);
    axis+=vec2(axis.y,-axis.x)*(shear+drift*.67*(roll.b-.5));
    // A pin of hot oil spreads along the bearing. Lateral ignition
    // advances separately from the upward convection front.
    float start=age+.148-.37*abs(axis.x)-.19*abs(axis.y)-.84*h
      +.085*turbulence+.043*sin(axis.x*14.+salt);
    float catchUp=smoothstep(-.035,.113,start);
    vec3 q=vec3(axis.x*.5+.5,h,axis.y*.5+.5);
    q+=vec3(.087,.061,.087)*(roll.rgb-.5)*(.36+.64*drift);
    q+=vec3(.040,.022,.040)*(lace.zxy-.5);
    vec2 gas=gasAt(q,roll,lace);
    float bound=1.-smoothstep(.34,.49,max(abs(q.x-.5),abs(q.z-.5)));
    float soot=gas.y*bound;
    if(venting.x>=0.){
      float delay=h*2.46-turbulence*.18;
      float open=smoothstep(.0,.29,venting.x-delay)*(1.-smoothstep(-.03,.35,venting.y-delay));
      float density=soot*open*(1.18+.57*turbulence)*smoothstep(.0,.083,h);
      vec3 ash=mix(vec3(.013,.012,.011),vec3(.079,.083,.091),smoothstep(.09,.68,h));
      ash+=vec3(.174,.026,.002)*exp(-h*12.)*exp(-venting.x*1.46);
      return vec4(ash*density,density);
    }
    float fuel=gas.x*bound*clearance;
    if(fuel+soot<.003&&incoming<.012)return vec4(0.);
    float micro=textureLod(flow,uv.yzx*5.82+.31*lace.rgb,0.).x-.5;
    bend=(roll.xz-.5+.57*(lace.yx-.5))*soot*smoothstep(.028,.26,h)*catchUp;
    // Taper towards the seal at the foot. Cold air cuts into the edges
    // of the stream and opens gaps between the individual hot folds.
    float pool=length(axis*vec2(1.13,1.64));
    float base=smoothstep(.23,.56,pool+.24*turbulence)*(1.-smoothstep(.03,.183,h));
    float air=smoothstep(.11,.61,.78*(lace.z-.5)+.63*(roll.g-.5)+.36*micro);
    float f=fuel*max(.0,1.+.74*turbulence+.45*micro-1.16*air-.89*base);
    previous=f;
    vec2 front=flameFront(incoming,f);
    float integral=front.x,surface=front.y;
    float wet=smoothstep(.01,.074,h+.066*turbulence+.032*micro-.052*base);
    float reaction=integral*catchUp*wet*(1.-.75*air);
    // Temperature varies across each fold, darkening the rich interior
    // and the edges of cooling shreds well before the column fades.
    float hot=.23+.47*surface+.48*turbulence+.87*(roll.r-.5)+.39*micro
        +.24*soot-.79*h-.11*(1.-power)+.48*(lace.b-.5);
    float root=1.-smoothstep(.015,.104,h);
    vec3 burn=reaction*flameLight(hot,surface);
    burn*=1.12+.096*(1.-smoothstep(.04,.37,h));
    burn+=vec3(.026,.18,.73)*root*surface*wet*catchUp;
    float smoke=soot*(1.03+1.23*smoothstep(.12,.64,h))*(.74+.54*turbulence+.67*air);
    float light=catchUp*(1.-smoothstep(.055,.46,h))*(.71+.31*roll.x);
    vec3 ash=vec3(.014,.016,.019)+vec3(.129,.011,.0007)*light;
    float extinction=smoke+4.96*reaction+1.28*f;
    return vec4(burn+smoke*ash,extinction);
  }

  void main(){
    float travel=length(endPoint-eye);
    vec3 ray=(endPoint-eye)/travel;
    vec3 wall=(1.+sign(ray)*endPoint)/max(abs(ray),vec3(.00001));
    float start=max(travel*(lens.w/lens.y-1.),-min(wall.x,min(wall.y,wall.z)));
    float finish=0.;
    if(vapourClip.x>0.){
      float z=texelFetch(vapourDepth,ivec2(gl_FragCoord.xy),0).r;
      float d=vapourClip.x*vapourClip.y/(vapourClip.y-z*(vapourClip.y-vapourClip.x));
      finish=min(finish,travel*(d/lens.y-1.));
    }
    // Remove the empty corners of the box before sampling the flow.
    float inv=1./max(.00001,dot(ray.xz,ray.xz));
    if(inv<99000.){
      float mid=-dot(ray.xz,endPoint.xz)*inv;
      float r2=mid*mid+(.982-dot(endPoint.xz,endPoint.xz))*inv;
      if(r2<=0.)discard;
      float halfSpan=sqrt(r2);
      start=max(start,mid-halfSpan);finish=min(finish,mid+halfSpan);
    }
    // Slab above the last soot tracer. Allow for the frame interpolation,
    // the extra convective travel and both domain warps.
    if(ray.y>.0001)finish=min(finish,(.74-endPoint.y)/ray.y);
    if(ray.y<-.0001)start=max(start,(.74-endPoint.y)/ray.y);
    if(finish<=start)discard;
    float nearView=1.-smoothstep(2.2,9.,lens.y);
    float rate=venting.x>=0.?mix(6.,13.,nearView):mix(14.,50.,nearView);
    float ds=max(1./rate,(finish-start)/float(STEPS));
    float previous=0.;
    float transmission=1.;
    vec3 sum=vec3(0.);
    float depth=0.,weight=0.;
    vec2 distortion=vec2(0.);
    for(int i=0;i<STEPS;i++){
      float entry=start+float(i)*ds;
      if(entry>=finish)break;
      float stepSize=min(ds,finish-entry);
      float t=entry+stepSize*.5;
      vec2 bend;
      vec4 cell=parcel(endPoint+ray*t,previous,bend);
      distortion+=bend*transmission*stepSize;
      if(cell.a<.0004)continue;
      float mass=stepSize*power;
      float opacity=1.-exp(-cell.a*mass);
      float w=transmission*opacity;
      depth+=w*t;weight+=w;
      sum+=cell.rgb*transmission*mass*(1.-.5*opacity);
      transmission*=1.-opacity;
      if(transmission<.004)break;
    }
    if(weight<.0003)discard;
    vec2 zw=mix(vec2(lens.z,0.),lens.xy,1.+depth/(weight*travel));
    gl_FragDepth=.5+.5*zw.x/zw.y;
    if(vapourClip.x>0.&&dot(distortion,distortion)>.000001){
      vec2 size=vec2(textureSize(vapourSource,0)),uv=gl_FragCoord.xy/size;
      vec2 shift=clamp(distortion*power*.052,vec2(-.004),vec2(.004))*vec2(size.y/size.x,1.);
      vec3 diff=texture2D(vapourSource,uv+shift).rgb-texture2D(vapourSource,uv).rgb;
      sum+=clamp(diff,vec3(-.42),vec3(.42))*(.79*transmission);
    }
    gl_FragColor=vec4(sum,1.-transmission);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
