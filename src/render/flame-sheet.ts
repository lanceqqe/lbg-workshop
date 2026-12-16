// The sustained bearing fires and the fast pressure fronts sample the
// same advected three-dimensional fuel field. The carrier velocity and
// the amount of soot differ, the combustion and colour response do not.
export const oilTiles=/* glsl */`
  vec3 oilTile(float i){
    return vec3(mod(i,6.),mod(floor(i/6.),3.),floor(i/18.));
  }
`;

export const flameSheet=/* glsl */`
  vec2 sampleOil(vec3 q,vec3 tileA,vec3 tileB,float f){
    // Back- and forward-trace within the frame pair. A tip travelling
    // several cells per frame stays a single tip during slow playback.
    float speed=.009+.024*smoothstep(.025,.32,q.y);
    vec3 uv=clamp(q,vec3(.013,.007,.013),vec3(.987,.993,.987));
    vec3 up=vec3(0.,speed,0.);
    vec3 a=uv-f*up,b=uv+(1.-f)*up;
    a.y=max(.006,a.y);b.y=min(.994,b.y);
    const vec3 grid=vec3(6.,3.,4.);
    return mix(textureLod(oil,(tileA+a)/grid,0.).rg,textureLod(oil,(tileB+b)/grid,0.).rg,f);
  }
  vec2 flameFront(float incoming,float f){
    // Pre-integrate the reaction between the two 3D samples. A hot
    // sheet can be thinner than a voxel. Point evaluation of its narrow
    // peak made a comb pattern that shifted as the eye moved.
    vec4 samples=incoming+(f-incoming)*vec4(.125,.375,.625,.875);
    vec4 sheet=1.-smoothstep(.006,.121,abs(samples-.218));
    vec4 thin=smoothstep(.019,.135,samples)*(1.-.89*smoothstep(.18,.48,samples));
    vec4 burning=thin*(.17+1.73*sheet);
    float integral=dot(burning,vec4(.25));
    float surface=dot(burning,sheet)*.25/max(.0001,integral);
    return vec2(integral,surface);
  }
  vec3 flameLight(float hot,float surface){
    vec3 flame=vec3(.23,.004,.0001);
    flame+=vec3(1.81,.062,.0003)*smoothstep(.12,.53,hot);
    flame+=vec3(5.72,.91,.002)*smoothstep(.43,.79,hot);
    flame+=vec3(9.14,5.42,.48)*smoothstep(.76,1.17,hot);
    // Incandescent sheets wrap the unburned centre. Thin, high
    // temperature folds contribute more light than uniform rich fuel.
    float thread=smoothstep(.65,.97,surface)*smoothstep(.47,.96,hot);
    return flame+vec3(3.68,2.39,.31)*thread;
  }
`;
