// Half-resolution visibility and local reflections. Reconstruct positions with
// the off-centre lens matrix, including the horizontal shift on wide screens.
export const horizonShader = /* glsl */`
  varying vec2 tex;
  uniform sampler2D source, depthMap;
  uniform mat4 inverseLens, lens;
  uniform vec2 pixel;
  uniform vec3 lamps[9], sun;
  uniform float lampPower[9],ruptureTime;
  vec2 centre;
  vec3 positionAt(vec2 uv) {
    // Half-resolution fragments lie on full-resolution texel boundaries.
    // Reconstruct from the selected depth sample's own centre, even on odd sizes.
    ivec2 size=textureSize(depthMap,0);
    ivec2 cell=clamp(ivec2(uv*vec2(size)),ivec2(0),size-1);
    float depth=texelFetch(depthMap,cell,0).x;
    uv=(vec2(cell)+.5)*pixel;
    vec4 p=inverseLens*vec4(uv*2.-1.,depth*2.-1.,1.);
    return p.xyz/p.w;
  }
  vec2 projectPoint(vec3 p) {
    vec4 clip=lens*vec4(p,1.);
    return .5+.5*clip.xy/max(.001,clip.w);
  }
  float edgeFade(vec2 uv){
    vec2 m=min(uv,1.-uv);
    return smoothstep(0.,.055,min(m.x,m.y));
  }
  // Choose the neighbour on this side of a silhouette.
  vec3 stepAt(vec3 p,vec2 axis) {
    vec3 a=positionAt(centre+axis)-p,b=p-positionAt(centre-axis);
    return abs(a.z)<abs(b.z)?a:b;
  }
  float horizons(vec3 p,vec3 n,float stride) {
    float radius=clamp(-p.z*.063,.098,.344);
    float extent=clamp(radius/stride,4.,44.);
    float obscured=0.;
    // Six azimuths, three distances. Only new maxima of the elevation
    // above the local tangent plane cover additional solid angle.
    vec2 axis=vec2(.966,.259);
    for(int i=0;i<6;i++){
      float top=0.;
      for(int j=0;j<3;j++){
        float reach=j==0?1.7:(j==1?.39*extent:extent);
        vec2 uv=centre+round(axis*reach)*pixel;
        vec3 delta=positionAt(uv)-p;
        float r2=max(dot(delta,delta),1.e-8);
        float elevation=dot(n,delta)*inversesqrt(r2);
        // A step on the other side of a gap cannot hide a nearer
        // shoulder. Weight each horizon before taking the maximum.
        float falloff=max(0.,1.-r2/(radius*radius*1.53));
        float arc=max(0.,elevation-.074)*falloff*edgeFade(uv);
        top=max(top,arc);
      }
      obscured+=top;
      axis=mat2(.5,.8660254,-.8660254,.5)*axis;
    }
    return min(.514,obscured*.257);
  }
  float contact(vec3 p,vec3 n,float stride){
    // A dormant task lamp must never occlude an active one. Weight
    // projected incident energy, including distance and surface angle.
    float best=.193;
    vec3 light=sun;
    for(int i=0;i<9;i++){
      vec3 delta=lamps[i]-p;
      float d2=dot(delta,delta)+.015;
      float power=lampPower[i]*max(0.,dot(n,delta))*inversesqrt(d2)/d2;
      if(power>best){light=delta;best=power;}
    }
    light=normalize(light);
    float facing=dot(n,light);
    if(facing<.06)return 0.;
    float shadow=0.;
    float reach=clamp(stride*30.,.049,.21);
    vec3 origin=p+n*(.00081+stride*.82);
    for(int i=1;i<=7;i++){
      float t=float(i)/7.;
      t*=.4+.6*t;
      vec3 q=origin+light*(reach*t);
      vec2 uv=projectPoint(q);
      float gap=positionAt(uv).z-q.z;
      float hit=smoothstep(.0009,.0032+stride,gap)*(1.-smoothstep(.021+.012*t,.05+.017*t,gap));
      shadow=max(shadow,hit*(1.-.68*t)*edgeFade(uv));
    }
    return shadow*smoothstep(.06,.46,facing);
  }
  vec3 reflected(vec3 p,vec3 n,float polish,float stride){
    if(polish<.045)return vec3(0.);
    vec3 incoming=normalize(p);
    vec3 ray=reflect(incoming,n);
    vec3 origin=p+n*max(.004,stride*1.65);
    float travel=max(.022,stride*3.),prev=0.;
    for(int i=0;i<14;i++){
      vec3 q=origin+travel*ray;
      vec2 uv=projectPoint(q);
      float fade=edgeFade(uv);
      if(fade<=0. || q.z>-.22 || travel>3.)break;
      float gap=positionAt(uv).z-q.z;
      if(gap>0. && gap<.035+travel*.20){
        float lo=prev,hi=travel;
        for(int j=0;j<4;j++){
          float mid=.5*(lo+hi);
          vec3 test=origin+mid*ray;
          if(positionAt(projectPoint(test)).z>test.z)hi=mid;
          else lo=mid;
        }
        vec3 hit=origin+ray*hi;
        uv=projectPoint(hit);
        float error=abs(positionAt(uv).z-hit.z);
        float confidence=(1.-smoothstep(.004+.5*stride,.032+stride,error))*min(fade,edgeFade(uv))
          *(1.-smoothstep(.92,3.,hi))*smoothstep(.0,.025,hi);
        float fresnel=.245+.755*pow(1.-clamp(dot(-incoming,n),0.,1.),5.);
        float cone=hi*(1.-polish)*(1.-polish);
        vec2 blur=pixel*min(4.5,.52+cone*.017/stride);
        // Filter along and across the ray, with the roughest rays
        // handing off continuously to the projected local probes.
        vec3 light=texture2D(source,uv).rgb*.4;
        light+=.15*(texture2D(source,uv+blur).rgb+texture2D(source,uv-blur).rgb);
        blur.x=-blur.x;
        light+=.15*(texture2D(source,uv+blur).rgb+texture2D(source,uv-blur).rgb);
        return min(light,vec3(2.4))*polish*fresnel*confidence*smoothstep(.045,.29,polish);
      }
      prev=travel;
      travel=travel*1.32+.016;
    }
    return vec3(0.);
  }
  // Nearby diffuse bounce from visible surfaces. Reject depth breaks
  // and grazing emitters to keep the bench light off the far wall.
  vec3 bounce(vec3 p,vec3 n,float stride){
    vec2 axis=vec2(.924,.383);
    vec3 sum=vec3(0.);
    for(int i=0;i<8;i++){
      float stepSize=(i%2==0?.13:.31)/max(stride,.0001);
      vec2 uv=centre+pixel*axis*min(62.,stepSize);
      vec3 delta=positionAt(uv)-p;
      float d2=dot(delta,delta);
      float facing=max(0.,dot(n,delta)*inversesqrt(d2+.0001)-.09);
      sum+=min(texture2D(source,uv).rgb,vec3(1.6))*facing*(1.-smoothstep(.018,.29,d2))*edgeFade(uv);
      axis=mat2(.7071,.7071,-.7071,.7071)*axis;
    }
    return sum*.041;
  }
  void main(){
    centre=(floor(tex/pixel+.001)+.5)*pixel;
    vec3 p=positionAt(centre);
    // Skip the near optical assembly, distant skyline and clear background.
    float film=texture2D(source,centre).a;
    if(-p.z<.52 || -p.z>18. || film<-.88){gl_FragColor=vec4(0.,0.,0.,1.);return;}
    vec3 normal=cross(stepAt(p,vec2(pixel.x,0.)),stepAt(p,vec2(0.,pixel.y)));
    float scale=length(normal);
    if(scale<1.e-10){gl_FragColor=vec4(0.,0.,0.,1.);return;}
    normal/=scale;
    float stride=-2.*p.z*pixel.y/lens[1][1];
    float ao=horizons(p,normal,stride);
    float shade=contact(p,normal,stride);
    float rubble=smoothstep(.46,2.6,ruptureTime);
    ao=min(.72,ao*(1.+.52*rubble));
    shade*=1.+.31*rubble;
    float polish=film<0.?0.:max(0.,1.-film);
    gl_FragColor=vec4(reflected(p,normal,polish,stride)+bounce(p,normal,stride),(1.-ao)*(1.-.42*shade));
  }
`;
