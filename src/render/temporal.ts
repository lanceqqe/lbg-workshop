import {
  HalfFloatType, Matrix4, Quaternion, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget,
  type Mesh, type OrthographicCamera, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';

// A zero-mean, rotated eight-position pattern. Only the light-gathering
// projection moves. Picking, DOM labels, shadow maps and the four mirrors
// all use the original unshifted camera.
const offsets=[
  [.0625,-.1875],[-.0625,.1875],[.3125,.0625],[-.1875,-.3125],
  [-.3125,.3125],[-.4375,-.0625],[.1875,.4375],[.4375,-.4375],
];

const resolveShader=/* glsl */`
  varying vec2 tex;
  uniform mat4 lastFromCurrent;
  uniform sampler2D source, history;
  uniform vec2 pixel, clipZ, jitter;
  uniform float retention;
  uniform bool upscale;

  // Compress high-energy highlights for neighbourhood clipping. Luma and
  // chroma use the same scale so a moving brass edge cannot tint the sky.
  vec3 encode(vec3 c){
    float y=dot(c,vec3(.25,.5,.25));
    return vec3(y,c.r-c.b,c.g-y)/(1.+y);
  }
  vec3 decode(vec3 c){
    float b=c.x-c.z-.5*c.y;
    return max(vec3(0.),vec3(b+c.y,c.x+c.z,b)/max(.0001,1.-c.x));
  }
  void main(){
    vec2 sampleUV=tex,phase=jitter;
    if(upscale){
      // Use the closest jittered sample's signed depth. Interpolating
      // depth across a moving tooth would reproject the wrong surface.
      vec2 grid=tex/pixel-jitter;
      sampleUV=(floor(grid)+.5)*pixel;
      phase=.5-fract(grid);
    }
    vec4 now=texture2D(source,sampleUV);
    bool sliding=now.a<0.;
    float z=abs(now.a);
    now.a=z;
    vec4 old=lastFromCurrent*vec4((2.*tex-1.)*z,clipZ.x*z+clipZ.y,z);
    vec2 uv=.5+.5*old.xy/max(.001,old.w);
    bool fresh=retention==0. || old.w<=0. || any(greaterThan(abs(uv-.5),vec2(.5)));
    if(fresh&&!upscale){
      gl_FragColor=now;
      return;
    }
    vec4 prior=texture2D(history,uv);
    vec2 u=vec2(pixel.x,0.),v=vec2(0.,pixel.y);
    vec3 centre=encode(now.rgb);
    vec3 a=encode(texture2D(source,sampleUV-u).rgb);
    vec3 b=encode(texture2D(source,sampleUV+u).rgb);
    vec3 c=encode(texture2D(source,sampleUV-v).rgb);
    vec3 d=encode(texture2D(source,sampleUV+v).rgb);
    vec3 mean=.2*(a+b+c+d+centre);
    vec3 range=sqrt(max(vec3(0.),.2*(a*a+b*b+c*c+d*d+centre*centre)-mean*mean));
    vec3 previous=encode(prior.rgb);
    // Reject uncovered surfaces after a dolly. For a stationary camera
    // tolerate alternating foreground/background samples of a subpixel wire.
    float speed=length((uv-tex)/pixel);
    float mismatch=abs(prior.a-old.w)/(.003+.012*old.w);
    float moved=sliding?1.:smoothstep(.02,1.35,speed);
    float reject=smoothstep(.36,2.5,mismatch);
    // Match the current filter footprint to the jitter. Preserve detail in
    // broad flats, integrate subpixel glints even when the exact peak falls
    // between two samples. In moving regions stay close to this exposure.
    vec2 side=abs(phase);
    vec3 along=phase.x>0.?a:b, across=phase.y>0.?c:d;
    float impulse=smoothstep(.56,2.,abs(centre.x-mean.x)/(.026+mean.x));
    vec3 sampleNow;
    if(upscale){
      vec3 corner=encode(texture2D(source,sampleUV-sign(phase)*pixel).rgb);
      vec3 value=mix(mix(centre,along,side.x),mix(across,corner,side.x),side.y);
      vec3 local=max(centre,max(along,max(across,corner)));
      vec3 low=min(centre,min(along,min(across,corner)));
      float motion=fresh?1.:max(moved,reject);
      vec3 focus=clamp(value+(.23-.20*motion)*(centre-mean),low,local);
      sampleNow=mix(centre,focus,mix(.36,1.,motion));
      if(fresh){gl_FragColor=vec4(decode(sampleNow),z);return;}
    }else{
      vec3 extra=along*side.x+across*side.y;
      sampleNow=centre+(extra-(side.x+side.y)*centre)*mix(.18,.61,moved);
    }
    sampleNow=mix(sampleNow,mean,.48*impulse);
    // Clip the history as a ray in YCoCg, not three independent clamps.
    // A coloured inlay crossing unpainted metal must vacate all components
    // at the same rate, including at zero camera velocity.
    vec3 extent=max(abs(centre-mean),range*mix(1.84,1.32,moved))+vec3(.00085,.0011,.00082);
    vec3 gap=abs(previous-mean)/extent;
    float span=max(gap.x,max(gap.y,gap.z));
    vec3 historyClipped=mean+(previous-mean)/max(1.,span);
    float evidence=smoothstep(1.24,3.37,span);
    float weight=retention*(1.-.28*moved)*(1.-reject*mix(.072,.85,moved))*(1.-.68*evidence);
    if(upscale)weight*=mix(.82,1.,smoothstep(0.,.22,dot(phase,phase)));
    if(sliding)weight*=.06;
    vec3 result=mix(sampleNow,historyClipped,weight);
    gl_FragColor=vec4(decode(result),z);
  }
`;

export function makeTemporal(vertexShader:string){
  const buffer=()=>new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  const current=buffer();
  let read=buffer(),write=buffer();
  const lens=new Matrix4(),inverse=new Matrix4(),prior=new Matrix4(),now=new Matrix4();
  const position=new Vector3(),orientation=new Quaternion();
  const uniforms={
    lastFromCurrent:{value:new Matrix4()}, source:{value:current.texture},history:{value:read.texture},
    jitter:{value:new Vector2()},pixel:{value:new Vector2()},clipZ:{value:new Vector2()},retention:{value:0},upscale:{value:false},
  };
  const resolve=new ShaderMaterial({vertexShader,fragmentShader:resolveShader,uniforms,
    depthTest:false,depthWrite:false,toneMapped:false});
  const display=new ShaderMaterial({
    vertexShader, depthTest:false,depthWrite:false,
    uniforms:{source:{value:write.texture},upscale:uniforms.upscale},
    fragmentShader:/* glsl */`
      varying vec2 tex;
      uniform sampler2D source;
      uniform bool upscale;
      void main(){
        vec3 colour=texture2D(source,tex).rgb;
        if(upscale){
          // Restore fine relief without outlining white-hot highlights.
          vec2 px=1./vec2(textureSize(source,0));
          vec2 dx=vec2(px.x,0.),dy=vec2(0.,px.y);
          vec3 neighbours=.25*(texture2D(source,tex-dx).rgb+texture2D(source,tex+dx).rgb+
            texture2D(source,tex-dy).rgb+texture2D(source,tex+dy).rgb);
          vec3 detail=colour-neighbours;
          const vec3 grey=vec3(.25,.5,.25);
          float contrast=abs(dot(detail,grey))/(.006+dot(colour+neighbours,grey));
          float gain=.43*(1.-smoothstep(.16,.55,contrast));
          colour+=clamp(gain*detail,-.18*colour,.18*colour);
        }
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        gl_FragColor.rgb+=(dither-.5)/255.;
      }
    `,
  });
  let lastRoom:Scene|undefined;
  let index=0,lastTime=-1,lastWeight=-1,ruin=false;
  return {
    current,
    invalidate(){index=0;},
    resize(w:number,h:number,displayWidth:number,displayHeight:number){
      current.setSize(w,h);
      read.setSize(displayWidth,displayHeight);
      write.setSize(displayWidth,displayHeight);
      uniforms.upscale.value=w!==displayWidth||h!==displayHeight;
      uniforms.pixel.value.set(1/w,1/h);
      index=0;
    },
    begin(scene:Scene,view:PerspectiveCamera,weight:number){
      const time=scene.userData.airTime??0;
      if(scene!==lastRoom||weight!==lastWeight||ruin!==!!scene.userData.ruined||time<lastTime||time-lastTime>.18||
        view.position.distanceToSquared(position)>.49||Math.abs(orientation.dot(view.quaternion))<.991||
        Math.abs(view.projectionMatrix.elements[5]-lens.elements[5])>.11) index=0;
      lastRoom=scene;lastTime=time;lastWeight=weight;ruin=!!scene.userData.ruined;
      position.copy(view.position);orientation.copy(view.quaternion);
      lens.copy(view.projectionMatrix);
      inverse.copy(view.projectionMatrixInverse);
      now.multiplyMatrices(lens,view.matrixWorldInverse);
      uniforms.lastFromCurrent.value.copy(prior).multiply(view.matrixWorld).multiply(inverse);
      uniforms.clipZ.value.set(-lens.elements[10],lens.elements[14]);
      uniforms.retention.value=index?Math.min(.936,index/(index+1)):0;
      if(index){
        const jitter=offsets[(index-1)%offsets.length];
        uniforms.jitter.value.fromArray(jitter);
        const m=view.projectionMatrix.elements;
        m[8]+=2*jitter[0]/current.width;
        m[9]+=2*jitter[1]/current.height;
        view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
      }else uniforms.jitter.value.set(0,0);
      return index?uniforms.jitter.value.y*.25:0;
    },
    restore(view:PerspectiveCamera){
      view.projectionMatrix.copy(lens);
      view.projectionMatrixInverse.copy(inverse);
    },
    present(renderer:WebGLRenderer,screen:Scene,camera:OrthographicCamera,quad:Mesh){
      uniforms.history.value=read.texture;
      quad.material=resolve;
      renderer.setRenderTarget(write);
      renderer.render(screen,camera);
      display.uniforms.source.value=write.texture;
      quad.material=display;
      renderer.setRenderTarget(null);
      renderer.render(screen,camera);
      const swap=read;read=write;write=swap;
      prior.copy(now);index++;
    },
    dispose(){
      read.dispose();write.dispose();current.dispose();resolve.dispose();display.dispose();
    },
  };
}
