import { combustionFor } from './combustion';
import { daylight } from '../workshop/daylight';
import { sunlight, solarUniforms, projectSun } from './sunlight';
import { opaqueDepth } from './opaque-depth';
import { makeTemporal } from './temporal';
import { makeTransmission } from './transmission';
import { compileRoom, renderRoom } from './effect-programs';
import { ambientVolume } from './baked-light';
import { makeHazeField, hazeShader } from './haze';
import { horizonShader } from './horizon';
import {
  Matrix4, SpotLight, DepthTexture, HalfFloatType, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  Vector2, Vector3, Vector4, type Object3D, type Data3DTexture, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer,
} from 'three';

const vertexShader = /* glsl */`
  varying vec2 tex;
  void main() {
    tex = uv;
    gl_Position = vec4(position.xy,0.,1.);
  }
`;

// Work in linear light until the final display transform. In the workshop the
// whole field stays in focus. The separate archive keeps its authored aperture.
// All three air passes must agree on which full-resolution sample lies
// under a low-resolution pixel, even at an exact half-pixel boundary.
const depthSample = /* glsl */`
  float readDepth(vec2 uv) {
    ivec2 size=textureSize(depthMap,0);
    ivec2 cell=clamp(ivec2(uv*vec2(size)+.001),ivec2(0),size-1);
    return texelFetch(depthMap,cell,0).r;
  }
`;

const fragmentShader = /* glsl */`
  varying vec2 tex;
  uniform sampler2D source, depthMap, halation, indirect, atmosphere;
  uniform bool workshop;
  uniform vec2 pixel, planes;
  uniform float closeUp,burning,meter;
  ${depthSample}
  float distanceAt(vec2 uv) {
    float z = readDepth(uv);
    return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
  }
  // Depth-aware upsampling prevents a dark fringe around moving silhouettes.
  vec4 resolveDepth(sampler2D buffer,float depth,float width,vec4 fallback) {
    vec2 size=vec2(textureSize(buffer,0));
    vec2 grid=tex*size-.5,base=floor(grid),f=fract(grid);
    vec4 sum=vec4(0.),column=vec4(0.);
    float total=0.;
    for(int i=0;i<4;i++){
      vec2 cell=vec2(i%2,i/2);
      vec2 uv=(base+cell+.5)/size;
      vec2 w=mix(1.-f,f,cell);
      float other=distanceAt(uv);
      float diff=abs(other-depth);
      float e=diff/(.003+width*depth);
      float influence=w.x*w.y*(1.-smoothstep(2.,5.,e))/(1.+e*e);
      vec4 value=texture2D(buffer,uv);
      sum+=value*influence;
      if(width>.03){
        // A shelf lip or a single wire can be narrower than every air
        // sample. Estimate only the shared length of the four nearby
        // light paths. Substituting unlit fog here punched black pinholes
        // into the middle of continuous shafts as the camera moved.
        float sharedPath=clamp(depth/max(other,.01),0.,1.);
        column+=value*vec4(vec3(sharedPath*sharedPath),sharedPath)*w.x*w.y;
      }
      total+=influence;
    }
    if(width>.03)fallback=mix(fallback,column,smoothstep(1.7,5.1,depth));
    return mix(fallback,sum/max(.00001,total),smoothstep(.00001,.028,total));
  }
  void main() {
    float d = distanceAt(tex);
    vec4 inputPixel=texture2D(source,tex);
    vec3 c=inputPixel.rgb;
    float occlusion=0.;
    if(!workshop){
      float coc = smoothstep(mix(4.1,2.05,closeUp),mix(17.,7.,closeUp),d);
      float aperture = mix(2.6,4.8,closeUp);
      vec2 dir = vec2(1.,0.);
      mat2 rotate = mat2(-.73737,.67549,-.67549,-.73737);
      float weight = 1.;
      for(int i=0;i<12;i++) {
        dir = rotate*dir;
        float radius = sqrt((float(i)+.6)/12.);
        vec2 offset = vec2(pixel.x/pixel.y,1.)*dir*radius/820.;
        float dz = (d-distanceAt(tex+offset*(3.+12.*radius)))/max(.45,d);
        occlusion += smoothstep(.003,.033,dz)*(1.-smoothstep(.045,.18,dz));
        if (coc>.02) {
          vec2 tap = tex+offset*aperture*coc;
          float accept = smoothstep(.58,.91,distanceAt(tap)/d);
          c += texture2D(source,tap).rgb*accept;
          weight += accept;
        }
      }
      c /= weight;
    }
    float soot=0.;
    if(workshop){
      vec4 indirectLight=resolveDepth(indirect,d,.008,vec4(0.,0.,0.,1.));
      float material=inputPixel.a;
      soot=smoothstep(.0,.97,-material);
      float polish=material<0.?0.:max(0.,1.-material);
      float protect=smoothstep(.38,1.6,max(max(c.r,c.g),c.b));
      c*=mix(pow(max(indirectLight.a,.01),.90),1.,max(soot,.72*protect));
      c+=indirectLight.rgb*mix(.49,1.,smoothstep(.01,.23,polish))*(1.-soot);
    }else c *= 1.-min(.40,occlusion*.074);
    vec4 light = texture2D(halation,tex);
    vec2 q = tex-.5;
    float vig = 1.-(workshop?.135:.50)*smoothstep(.08,.53,dot(q,q));
    if(workshop) {
      // Keep the near enamel faces and the eyepiece outside the room fog.
      float path=smoothstep(.68,2.6,d)*(1.-.91*soot);
      float tau=.013*min(21.,d);
      vec4 thin=vec4(vec3(.034,.057,.079)*(1.-exp(-tau)),tau);
      vec4 vapour=resolveDepth(atmosphere,d,.042,thin);
      c*=exp(-vapour.a*path);
      c+=vapour.rgb*path+light.rgb*vec3(.104,.09,.077)*mix(.13,1.,path);
      float key=smoothstep(.014,.24,luminance(c));
      c*=mix(vec3(.923,.968,1.036),vec3(1.025,1.,.968),key);
      // A small linear-light toe keeps the iron readable below the ACES
      // inflection. No black offset or contrast boost in encoded sRGB.
      c*=1.+.34*(1.-smoothstep(.004,.075,luminance(c)));
      float hot=burning*smoothstep(.22,.87,c.r-max(.74*c.g,1.72*c.b));
      c=mix(vec3(luminance(c)),c,.76+.086*key+.226*hot)*meter;
    }else{
      c+=light.rgb*vec3(.23,.18,.14);
      float luma = dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(luma),c,1.04);
      c*=mix(vec3(.84,.93,1.03),vec3(1.13,1.01,.88),smoothstep(.038,.48,luma));
    }
    // A signed depth carries local UV motion to the temporal resolver
    // without another sampler or a full-resolution motion attachment.
    gl_FragColor = vec4(max(c*vig,vec3(0.)),workshop?(inputPixel.a>2.?-d:d):1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    if(!workshop){
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      gl_FragColor.rgb+=(grain-.5)*.018;
    }
  }
`;

export function makeFilm(samples=4) {
  const hdr = new WebGLRenderTarget(1,1,{
    type: HalfFloatType, depthTexture:new DepthTexture(1,1), samples,
  });
  const temporal=makeTemporal(vertexShader);
  const visibility=opaqueDepth();
  const glass=makeTransmission(hdr);
  function target(renderer:WebGLRenderer,scene:Scene){
    const count=scene.userData.glazing?0:samples;
    if(hdr.samples!==count){
      hdr.dispose();
      hdr.samples=count;
      temporal.invalidate();
    }
    renderer.setRenderTarget(hdr);
  }
  const indirect = new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  const glow = new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  const rawAir = new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  const atmosphere = new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  const camera = new OrthographicCamera(-1,1,1,-1,0,1);
  const screen = new Scene();
  const uniforms = {
    atmosphere:{value:atmosphere.texture},indirect:{value:indirect.texture},workshop:{value:false},
    source:{ value:hdr.texture }, depthMap:{ value:hdr.depthTexture }, halation:{ value:glow.texture },
    pixel:{ value:new Vector2() }, planes:{ value:new Vector2() }, closeUp:{ value:0 }, burning:{value:0},meter:{value:1},
  };
  const film = new ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false});
  const field=makeHazeField();
  const shaft = {
    airField: { value:field }, airLight:{value:null as Data3DTexture|null},airBounce:{value:0},
    samplePhase:{value:0},ruptureTime:{value:-1},fireLight:{value:new Vector4(0,0,0,0)},
    worldFromView: { value:new Matrix4() },
    smoke:{value:Array.from({length:3},()=>new Vector4(0,0,0,0))},
    lanterns:{value:Array.from({length:3},()=>new Vector3())},
    lanternAxes:{value:Array.from({length:3},()=>new Vector3())},
    ...solarUniforms(),
    inverseLens: { value: new Matrix4() }, enabled: { value:false },
  };
  const lamps=Array.from({length:9},()=>new Vector3());
  const lampPower=new Float32Array(lamps.length);
  const lampColour=lamps.map(()=>new Vector3());
  const sun=new Vector3(), lens=new Matrix4();
  const sources:Object3D[]=[],lanterns:SpotLight[]=[];
  const horizon=new ShaderMaterial({
    vertexShader,fragmentShader:horizonShader,depthTest:false,depthWrite:false,toneMapped:false,
    uniforms:{
      source:uniforms.source,depthMap:uniforms.depthMap,pixel:uniforms.pixel,
      ruptureTime:shaft.ruptureTime,inverseLens:shaft.inverseLens,lens:{value:lens},lamps:{value:lamps},lampPower:{value:lampPower},sun:{value:sun},
    },
  });
  let room: Scene | undefined;
  let windowSource:SpotLight|undefined;
  // Halation is a lens effect. Integrate and filter participating media
  // separately so their resolution and silhouette tests do not depend on it.
  const bright = new ShaderMaterial({
    vertexShader, uniforms:{source:uniforms.source,pixel:uniforms.pixel,burning:uniforms.burning},
    depthTest:false,depthWrite:false,toneMapped:false,
    fragmentShader: /* glsl */`
      varying vec2 tex;
      uniform sampler2D source;
      uniform vec2 pixel;
      uniform float burning;
      void main(){
        vec3 glow=vec3(0.);
        for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++){
          vec2 delta=vec2(float(i),float(j));
          vec3 sampleColor=texture2D(source,tex+delta*pixel*3.).rgb;
          vec3 peak=max(vec3(0.),sampleColor-.52);
          float hot=smoothstep(.51,1.96,dot(sampleColor,vec3(.31,.59,.1)));
          glow+=min(vec3(4.),peak)*mix(1.,.21+.79*hot,burning)*exp(-.32*dot(delta,delta));
        }
        gl_FragColor=vec4(glow*.11,0.);
      }
    `,
  });
  const volume = new ShaderMaterial({
    vertexShader, uniforms:{ ...shaft,airTime:{value:0},
      lamps:{value:lamps},lampPower:{value:lampPower},lampColour:{value:lampColour},depthMap:uniforms.depthMap,planes:uniforms.planes },
    depthTest:false,depthWrite:false,toneMapped:false,
    fragmentShader: /* glsl */`
      varying vec2 tex;
      uniform vec2 planes;
      uniform sampler2D depthMap;
      uniform mat4 inverseLens;
      uniform bool enabled;
      ${depthSample}
      ${hazeShader}
      void main(){
        vec4 ray=inverseLens*vec4(tex*2.-1.,1.,1.);
        vec3 dir=normalize(ray.xyz);
        float z=readDepth(tex);
        float end=planes.x*planes.y/(planes.y-z*(planes.y-planes.x))/-dir.z;
        gl_FragColor=vec4(air(dir,end),0.)+scatter(dir,end);
      }
    `,
  });
  const filter = new ShaderMaterial({
    vertexShader,uniforms:{rawAir:{value:rawAir.texture},depthMap:uniforms.depthMap,planes:uniforms.planes},
    depthTest:false,depthWrite:false,toneMapped:false,
    fragmentShader: /* glsl */`
      varying vec2 tex;
      uniform sampler2D rawAir,depthMap;
      uniform vec2 planes;
      ${depthSample}
      float metres(vec2 uv) {
        float z=readDepth(uv);
        return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
      }
      void main(){
        vec2 stepUV=1./vec2(textureSize(rawAir,0));
        float z=metres(tex), total=0.;
        vec4 sum=vec4(0.);
        // Binomial filter integrates all four offsets of the sampling grid.
        // The range term stops glowing smoke from bleeding over foreground metal.
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 uv=tex+vec2(i,j)*stepUV;
          float d=(metres(uv)-z)/(.045+.068*z);
          float w=float((2-abs(i))*(2-abs(j)))/(1.+d*d);
          sum+=w*texture2D(rawAir,uv);
          total+=w;
        }
        gl_FragColor=sum/total;
      }
    `,
  });
  const quad = new Mesh(new PlaneGeometry(2,2),film);
  quad.frustumCulled = false;
  screen.add(quad);
  return {
    prepare(renderer:WebGLRenderer,scene:Scene,view:PerspectiveCamera){
      // Geometry is always shaded into the linear HDR target. Compiling
      // it for the default framebuffer first produced an unused, tone-
      // mapped copy of nearly every material in the room.
      const previous=renderer.getRenderTarget();
      temporal.invalidate();
      target(renderer,scene);
      try{combustionFor(scene)?.prepare(renderer,view,true);compileRoom(renderer,scene,view);}
      finally{renderer.setRenderTarget(previous);}
    },
    size:hdr,
    resize(width:number,height:number,displayWidth:number,displayHeight:number) {
      hdr.setSize(width,height);
      temporal.resize(width,height,displayWidth,displayHeight);
      indirect.setSize(Math.ceil(width/2),Math.ceil(height/2));
      glow.setSize(Math.ceil(width/4),Math.ceil(height/4));
      const scale=Math.min(.421,672/height);
      rawAir.setSize(Math.ceil(width*scale),Math.ceil(height*scale));
      atmosphere.setSize(rawAir.width,rawAir.height);
      uniforms.pixel.value.set(1/width,1/height);
    },
    draw(renderer:WebGLRenderer,scene:Scene, view:PerspectiveCamera, detail:number) {
      uniforms.planes.value.set(view.near,view.far);
      uniforms.closeUp.value = detail;
      const rupture=scene.userData.ruinTime??-1;
      // A short lag leaves the first white impulse intact before the
      // virtual iris closes. No feedback from frame rate or history.
      shaft.ruptureTime.value=rupture;
      if(scene.userData.blastLight)shaft.fireLight.value.copy(scene.userData.blastLight);
      else shaft.fireLight.value.w=0;
      uniforms.meter.value=rupture>=0?1-.435*(1-Math.exp(-rupture*24))*Math.exp(-rupture*2.15):1;
      uniforms.burning.value=Math.min(1,(scene.userData.firePower??0)*3+(scene.userData.ruinTime<2.5?1:0));
      target(renderer,scene);
      const live=!!scene.userData.glazing;
      if(live){
        glass.begin(renderer,scene);
        shaft.samplePhase.value=temporal.begin(scene,view,ambientVolume(scene)?.weight.value??0);
      }
      const clear=renderer.autoClear;
      try{
        if(live){
          visibility.draw(renderer,scene,view);
          renderer.autoClear=false;
        }
        renderRoom(renderer,scene,view);
        // The transmission copy is free once the last glass surface has
        // been resolved. Keep the original opaque depth for all air passes.
        const effects=live?combustionFor(scene):undefined;
        uniforms.source.value=effects?.draw(renderer,view,hdr,glass.copy)??hdr.texture;
        shaft.inverseLens.value.copy(view.projectionMatrixInverse);
        lens.copy(view.projectionMatrix);
      }finally{renderer.autoClear=clear;if(live)temporal.restore(view);}
      if (room !== scene) {
        room = scene;
        sources.length=lanterns.length=0;windowSource=sunlight(scene);
        scene.traverse(node=>{
          if(node instanceof SpotLight && node.name.startsWith('Crown lantern '))
            lanterns[Number(node.name.slice(-1))]=node;
          if(node.name.startsWith('Task light ') || node.name==='Work bench · warm key' || /^Bench light [368]$/.test(node.name))sources.push(node);
        });
        uniforms.workshop.value=sources.length===lamps.length;
        shaft.enabled.value=!!windowSource;
        volume.defines=windowSource?.shadow.map?.depthTexture?.compareFunction ? {WINDOW_SHADOW:1} : {};
        volume.needsUpdate=true;
      }
      if(uniforms.workshop.value){
        shaft.worldFromView.value.copy(view.matrixWorld);
        lanterns.forEach((node,i)=>{
          const origin=shaft.lanterns.value[i].setFromMatrixPosition(node.matrixWorld);
          shaft.lanternAxes.value[i].setFromMatrixPosition(node.target.matrixWorld).sub(origin).normalize();
        });
        for(let i=0;i<3;i++){
          const vent=scene.userData.smoke?.[i];
          if(vent)shaft.smoke.value[i].copy(vent);
          else shaft.smoke.value[i].w=0;
        }
        sun.copy(daylight.sun).transformDirection(view.matrixWorldInverse);
        sources.forEach((light,i)=>{
          light.getWorldPosition(lamps[i]).applyMatrix4(view.matrixWorldInverse);
          const c=(light as SpotLight).color;
          lampColour[i].set(c.r,c.g,c.b).multiplyScalar(.092).addScalar(.016);
          lampPower[i]=Math.min(1.34,(light as SpotLight).intensity*(light.name.startsWith('Bench')?2.42:.78));
        });
        quad.material=horizon;
        renderer.setRenderTarget(indirect);
        renderer.render(screen,camera);
      }
      if(windowSource)projectSun(shaft,windowSource,view.matrixWorld);
      if(uniforms.workshop.value){
        const ambient=ambientVolume(scene);
        shaft.airLight.value=ambient?.map??null;
        shaft.airBounce.value=ambient?.weight.value??0;
        volume.uniforms.airTime.value=scene.userData.airTime??0;
        quad.material=volume;
        renderer.setRenderTarget(rawAir);
        renderer.render(screen,camera);
        quad.material=filter;
        renderer.setRenderTarget(atmosphere);
        renderer.render(screen,camera);
      }
      quad.material = bright;
      renderer.setRenderTarget(glow);
      renderer.render(screen,camera);
      quad.material = film;
      renderer.setRenderTarget(live?temporal.current:null);
      renderer.render(screen,camera);
      if(live)temporal.present(renderer,screen,camera,quad);
    },
    dispose(){
      visibility.dispose(); temporal.dispose(); glass.dispose(); field.dispose(); horizon.dispose(); indirect.dispose();
      hdr.dispose(); glow.dispose(); rawAir.dispose(); atmosphere.dispose();
      volume.dispose(); filter.dispose();
      quad.geometry.dispose(); film.dispose(); bright.dispose();
    },
  };
}
