import { flameSheet,oilTiles } from './flame-sheet';

// One box per source, sorted back to front. The interpolated exit point
// stays valid when the eye or near plane is already inside a hot column.
export const cloudVertex=/* glsl */`
  attribute vec4 centreTime, extentOpacity, flowState, sourceState;
  varying vec3 exitPoint,origin,frameA,frameB;
  varying vec3 oilA,oilB;
  varying float oilMix;
  varying vec4 params,energy;
  varying float viewZ,altitude;
  ${oilTiles}
  vec3 tile(float i){
    return vec3(mod(i,4.),mod(floor(i*.25),4.),floor(i*.0625))/vec3(4.,4.,3.);
  }
  void main(){
    float c=cos(sourceState.x),s=sin(sourceState.x);
    mat2 turn=mat2(c,-s,s,c);
    vec3 p=position*extentOpacity.xyz;
    p.xz=turn*p.xz;
    p+=centreTime.xyz;
    altitude=p.y-sourceState.y;
    origin=cameraPosition-centreTime.xyz;
    origin.xz=origin.xz*turn;
    origin/=extentOpacity.xyz;
    exitPoint=position;
    vec4 eye=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eye;
    viewZ=-eye.z;
    float frame=floor(flowState.x);
    frameA=tile(frame);frameB=tile(min(47.,frame+1.));
    float oilFrame=mod(flowState.w*143.17+centreTime.w*(31.6+7.8*flowState.w),72.);
    oilA=oilTile(floor(oilFrame));
    oilB=oilTile(mod(floor(oilFrame)+1.,72.));
    oilMix=fract(oilFrame);
    params=vec4(centreTime.w,flowState.w,sourceState.z,fract(flowState.x));
    energy=vec4(flowState.yz,extentOpacity.w,extentOpacity.y);
  }
`;

export const cloudFragment=/* glsl */`
  uniform highp sampler3D gas,flow,oil;
  uniform mat4 projectionMatrix;
  uniform sampler2D depthMap;
  uniform bool simulated;
  uniform float oilBlend;
  uniform vec2 inverseTarget,planes;
  varying vec3 exitPoint,origin,frameA,frameB;
  varying vec3 oilA,oilB;
  varying float oilMix;
  varying vec4 params,energy;
  varying float viewZ,altitude;
  #ifndef DIRECT
    layout(location=1) out highp vec4 optical;
  #endif

  ${flameSheet}
  vec4 medium(vec3 p,vec4 coarse){
    vec3 uv=clamp(p*.5+.5,vec3(.009),vec3(.991))/vec3(4.,4.,3.);
    if(simulated){
      return mix(textureLod(gas,frameA+uv,0.),textureLod(gas,frameB+uv,0.),params.w);
    }
    // Same ray path when streaming was interrupted or workers are blocked.
    float r=length(p*vec3(1.,.91,1.));
    float d=1.-smoothstep(.36,.81,r-.41*(coarse.a-.68)-.26*(coarse.g-.5));
    float heat=d*(.25+.58*coarse.x+.36*(coarse.a-.52));
    return vec4(d,heat,clamp(r*.53+p.y*.72+.12,0.,1.),d*(.62+.23*coarse.g));
  }
  void main(){
    vec3 delta=exitPoint-origin;
    float travel=length(delta);
    vec3 ray=delta/travel;
    float mid=-dot(exitPoint,ray);
    float span=1.-dot(exitPoint,exitPoint)+mid*mid;
    if(span<=0.)discard;
    float halfSpan=sqrt(span);
    float start=max(mid-halfSpan,travel*(planes.x/viewZ-1.));
    float end=min(0.,mid+halfSpan);
    #ifndef DIRECT
      ivec2 size=textureSize(depthMap,0);
      ivec2 cell=clamp(ivec2(gl_FragCoord.xy*inverseTarget*vec2(size)),ivec2(0),size-1);
      float depth=texelFetch(depthMap,cell,0).r;
      float wall=planes.x*planes.y/(planes.y-depth*(planes.y-planes.x));
      end=min(end,travel*(wall/viewZ-1.));
    #endif
    float sy=ray.y*energy.w;
    if(sy>.0001)start=max(start,-altitude/sy);
    if(sy<-.0001)end=min(end,-altitude/sy);
    if(end<=start)discard;
    float age=params.x,seed=params.y,detail=params.z;
    float fuel=energy.x,pulse=energy.y,loading=energy.z;
    float footprint=energy.w*projectionMatrix[1].y/max(.74,viewZ-.64*energy.w);
    float resolution=mix(.52,1.,smoothstep(.06,.73,footprint));
    float rate=detail*resolution*mix(13.2,48.,smoothstep(0.,.42,fuel));
    float stride=clamp(1./max(1.,rate),(end-start)/108.,(end-start)/5.);
    float t=start+.5*stride;
    float lightDepth=0.;
    vec4 sum=vec4(0.);
    vec2 refraction=vec2(0.);
    vec3 salt=vec3(seed,seed*5.381,seed*3.036);
    float motion=age/(1.+.28*age);
    float ignition=1.07*exp(-16.2*age);
    float flare=sin(37.*seed+3.*age);
    vec3 pocket=vec3(.28*flare,.064+.19*sin(seed*19.),.32*cos(seed*6.+age));
    vec3 vortex=vec3(.037,-.21,-.039)*motion;
    float opticalDensity=loading*mix(11.7,17.8,fuel);
    float previous=0.;
    for(int i=0;i<108;i++,t+=stride){
      if(t>=end)break;
      vec3 p=exitPoint+ray*t;
      float height=altitude+ray.y*t*energy.w;

      // Rotate the returning flow around the ring of the rising cap.
      vec2 radial=p.xz;
      float r=length(radial);
      float spin=(p.y-.1)*.57-motion*1.16;
      vec2 loop=vec2(r-.39,p.y-.124);
      float curl=1.24*motion/(1.+12.*dot(loop,loop));
      float s=sin(curl),c=cos(curl);
      vec2 roll=mat2(c,s,-s,c)*loop-loop;
      vec3 rotation=vec3(radial.x*roll.x/max(.13,r),roll.y,radial.y*roll.x/max(.13,r));
      vec3 q=p+rotation+vec3(-spin*p.z,.29*(r-.37),spin*p.x)*.38;
      vec3 uv=q*.93+salt+vortex;
      vec4 eddy=textureLod(flow,uv,0.);
      vec4 fold=vec4(.5,.5,.5,.68);
      float fine=smoothstep(0.,.39,fuel);
      if(fine>0.)fold=mix(fold,textureLod(flow,uv.zxy*2.54+eddy.xyz*.256+.13*vortex,0.),fine);
      vec3 sampleSite=p+.41*rotation+.249*(eddy.xyz-.5)+.113*(fold.zxy-.5);
      sampleSite.xz+=.074*vec2(p.z,-p.x)*sin(5.3*p.y-2.3*motion+seed*14.);
      vec4 cell=medium(sampleSite,eddy);
      // An empty stretch may skip a second step, capped by the smallest
      // resolved billow. Dense boundaries keep the full shading rate.
      if(cell.r<.024){previous=0.;if(stride<.036&&cell.r<.002)t+=stride;continue;}
      float lace=.5;
      if(detail>.69&&fuel>.014){
        vec4 grain=textureLod(flow,uv.yzx*6.82+fold.zxy*.294-.27*vortex,0.);
        lace=.83*grain.x+.56*(grain.a-.675)+.085;
      }
      float swirl=.74*(eddy.a-.68)+.61*(fold.a-.68)+.52*(fold.x-.5)+.81*(lace-.5);
      float d=clamp(cell.r*cell.r*(1.-.48*swirl)+.09*(eddy.r-.5),0.,1.38);
      if(d<.005){previous=0.;continue;}
      d*=smoothstep(.008,.13,height);
      vec3 emission=vec3(0.);
      if(fuel>.001){
        float pocketLight=max(0.,1.-5.2*dot(p-pocket,p-pocket));
        float knot=.95*cell.g+.19*cell.a-.258;
        float folds=.65*swirl+.89*(eddy.g-.5)+.52*(fold.z-.5);
        // Carry the thin oil sheets with the expanding and overturning
        // bulk flow. A different section of the stream feeds each vent.
        vec3 jet=sampleSite+.16*rotation+.078*(fold.rgb-.5);
        jet.xz+=vec2(.096*flare,.12*cos(seed*27.))*(.9+jet.y);
        vec3 stream=vec3(.5,.246,.5)+jet*vec3(.374,.321,.374);
        vec2 entrained=vec2(0.);
        if(oilBlend>0.&&stream.y>.008&&fuel>.035)
          entrained=sampleOil(stream,oilA,oilB,oilMix)*oilBlend;
        float front=clamp(.316*(knot+.31*folds)+.39*entrained.r+.063*(eddy.r-.5),0.,.84);
        vec2 sheet=flameFront(previous,front);
        previous=front;
        float hot=fuel*(.93*knot+folds+.073*entrained.g+.253*entrained.r
          +.31*pulse*pocketLight+.18*sheet.y)+ignition;
        float reaction=smoothstep(.12,.47,hot)*(.215+.159*sheet.x);
        emission=flameLight(hot,sheet.y)*reaction;
        emission+=vec3(.71,1.24,.63)*smoothstep(.99,1.39,hot);
      }
      float a=1.-exp(-d*stride*opticalDensity);
      float w=(1.-sum.a)*a;
      // Optical paths to the sky and the surrounding hot parcels were
      // integrated through this same frame, before sub-voxel erosion.
      float sky=cell.b*cell.b;
      float scatter=cell.a*cell.a;
      float cover=clamp(.84-.64*swirl-.23*d,.14,1.29);
      vec3 ash=vec3(.0032,.0041,.0058)+vec3(.143,.149,.171)*sky*cover;
      ash*=.91+.28*p.y+.21*eddy.y;
      ash+=vec3(.19,.031,.003)*scatter*fuel*(.64+.42*pulse);
      vec3 radiance=ash+emission;
      sum+=w*vec4(radiance,1.);
      lightDepth+=w*(1.+t/travel)*viewZ;
      refraction+=w*(eddy.xy-.5)*fuel;
      if(sum.a>.985)break;
    }
    if(sum.a<.00045)discard;
    #ifdef DIRECT
      float z=lightDepth/sum.a;
      gl_FragDepth=planes.y*(z-planes.x)/(z*(planes.y-planes.x));
      gl_FragColor=vec4(sum.rgb/sum.a,sum.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    #else
      gl_FragColor=sum;
      optical=vec4(refraction,lightDepth,sum.a);
    #endif
  }
`;

export const composeVertex=/* glsl */`
  uniform mat4 inverseLens;
  varying vec2 tex;
  varying vec3 sight;
  void main(){
    tex=uv;
    sight=(inverseLens*vec4(position.xy,1.,1.)).xyz;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;

export const composeFragment=/* glsl */`
  uniform sampler2D source,depthMap,colour,paths;
  uniform highp sampler3D flow;
  uniform vec2 planes;
  uniform vec3 focus;
  uniform float elapsed;
  varying vec2 tex;
  varying vec3 sight;
  float surface(vec2 uv){
    float z=texture2D(depthMap,uv).r;
    return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
  }
  // Resolve only paths visible up to the foreground surface. Preserve
  // narrow gear teeth even when they miss the entire lower resolution grid.
  void resolve(vec2 uv,float wall,out vec4 sum,out vec3 optical){
    vec2 size=vec2(textureSize(colour,0));
    vec2 grid=uv*size-.5,lo=floor(grid),f=fract(grid);
    float total=0.;
    sum=vec4(0.);optical=vec3(0.);
    for(int i=0;i<4;i++){
      vec2 bit=vec2(i%2,i/2);
      vec2 site=(lo+bit+.5)/size;
      vec2 u=mix(1.-f,f,bit);
      vec4 path=texture2D(paths,site);
      float d=surface(site),delta=abs(wall-d);
      float behind=wall*path.a-path.b;
      float visible=smoothstep(-.062*path.a-.001,.07*path.a+.001,behind);
      float edge=smoothstep(.023+.015*wall,.14+.075*wall,delta);
      float w=u.x*u.y*mix(1.,.014+.64*visible,edge);
      total+=w;
      w*=1.-edge*(1.-visible);
      sum+=w*texture2D(colour,site);
      optical+=w*path.rgb;
    }
    float norm=1./max(.004,total);
    sum*=norm;optical*=norm;
  }
  void main(){
    float wall=surface(tex);
    vec4 gas;
    vec3 optical;
    // A zero bilinear opacity means all four neighbouring rays were
    // empty. Only the visible cloud needs the depth-aware reconstruction.
    vec4 path=texture2D(paths,tex);
    if(path.a>.0001)resolve(tex,wall,gas,optical);
    else{gas=vec4(0.);optical=vec3(0.);}
    vec2 pixel=1./vec2(textureSize(source,0));
    vec2 shift=vec2(0.);
    vec3 flash=vec3(0.);
    if(elapsed<2.8){
      vec3 dir=normalize(sight);
      float along=dot(dir,focus),reach=wall/-dir.z;
      vec3 closest=dir*clamp(along,0.,reach)-focus;
      float radius=length(closest);
      if(elapsed<.42&&along>0.){
        float opening=exp(-elapsed*22.)+.187*exp(-abs(elapsed-.086)*24.);
        float nearSource=smoothstep(-2.16,-.11,reach-along);
        float flare=opening*(.21*exp(-.062*radius*radius)+1.63*exp(-2.34*radius*radius));
        flash=vec3(1.,.55,.184)*flare*nearSource;
      }
      // The signed pair of offsets displaces detail only in a narrow,
      // expanding compression front. No tinted dome or added rim light.
      if(elapsed<.53 && along>0.){
        float wave=(radius-24.*elapsed)/(.24+.98*elapsed);
        float ripple=wave*exp(-1.19*wave*wave)*(1.-smoothstep(.084,.53,elapsed));
        vec2 normal=closest.xy/max(.29,radius);
        shift+=normal*ripple*.0087*smoothstep(-.72,.03,reach-along);
      }
      // Follow the distorted plume in screen space, then break the
      // mirage into small, independent, upward-moving convection cells.
      vec4 heat=texture2D(paths,tex-vec2(0.,.029));
      float mask=min(.55,6.*length(heat.xy)+.46*length(optical.xy));
      if(mask>.005&&heat.b<wall*heat.a+.06){
        vec3 advect=vec3((tex-.5)/vec2(pixel.x/pixel.y,1.)*3.6,elapsed*.11);
        advect.y-=elapsed*.83;
        vec2 billow=texture(flow,advect).xy-.5;
        vec2 shimmer=texture(flow,advect.zxy*3.82).xy-.5;
        shift+=(billow+.59*shimmer+optical.xy)*mask*.021;
      }
    }
    shift.x*=pixel.x/pixel.y;
    vec2 border=min(tex,1.-tex);
    vec2 uv=tex+shift*smoothstep(.001,.018,min(border.x,border.y));
    vec4 room=texture2D(source,uv);
    gl_FragColor=vec4(gas.rgb+flash+room.rgb*(1.-gas.a),room.a*(1.-gas.a)-gas.a);
  }
`;
