import { type MeshStandardMaterial, type Object3D } from 'three';
import { batchRigid, box, brass, cylinder, dark, finish, group, ring, steel } from './parts';
import { radial, terraces } from './views';
import type { floorWater } from '../render/water';

const surface=/* glsl */`
  uniform sampler2D waterMap;
  uniform vec4 waterHeight,waterActive,waterWaves[4];
  uniform mat4 waterView[4];
  uniform vec2 waterExtent[4];
  uniform float waterTime;
  uniform vec3 waterDrains[6];
  // An eight-layer height search on the nearest horizontal flags. The
  // actual bevels and broken edges are geometry. The height field describes
  // only mineral flaking and the fine recesses inside the stone.
  vec2 relief(vec2 uv,vec3 toEye,vec2 dx,vec2 dy,sampler2D stone){
    float distance2=dot(toEye,toEye);
    if(distance2>19.36)return uv;
    vec2 slope=vec2(toEye.x,-toEye.z)/max(toEye.y,.21*sqrt(distance2));
    vec2 ray=.0032*slope*(1.-smoothstep(5.8,19.36,distance2));
    float gap=.86-textureGrad(stone,uv+ray*.215,dx,dy).a;
    vec2 current=uv+ray*.215;
    for(int i=1;i<=8;i++){
      current-=ray*.082;
      float d=.86-.082*float(i)-textureGrad(stone,current,dx,dy).a;
      if(d<=0.)return current+.082*ray*clamp(-d/max(gap-d,.0001),0.,1.);
      gap=d;
    }
    return current;
  }
  vec2 raindrop(vec2 delta,float time){
    float distance=length(delta);
    float front=distance-.47*time;
    float envelope=smoothstep(0.,.082,time)*exp(-2.3*time-front*front*215.);
    return delta/max(.0001,distance)*sin(front*161.)*.012*envelope;
  }
  vec2 disturbance(vec3 p){
    vec2 delta=vec2(0.);
    for(int j=0;j<4;j++){
      vec4 wave=waterWaves[j];
      float t=waterTime-wave.w;
      if(t<0.||t>1.92||abs(wave.y-p.y)>.26)continue;
      vec2 offset=p.xz-wave.xz;
      float radius=length(offset);
      float x=radius-t*.82;
      float width=.072+.071*t;
      float envelope=exp(-x*x/(width*width)-1.84*t)*smoothstep(.0,.046,t);
      delta+=.029*offset/max(radius,.001)*cos(x*79.)*envelope;
    }
    return delta;
  }
  vec3 waterColour(vec2 coord,vec2 blur){
    vec3 col=.44*texture2D(waterMap,coord).rgb;
    col+=.14*(texture2D(waterMap,coord+blur).rgb+texture2D(waterMap,coord-blur).rgb);
    blur.x=-blur.x;
    return col+.14*(texture2D(waterMap,coord+blur).rgb+texture2D(waterMap,coord-blur).rgb);
  }
`;

// The spare R and B channels of the slate's roughness texture carry two
// scales of mineral mottling. Recombine them in world space with the drains
// and tile joints. Only low spots on the terrace develop a coherent film.
export function dampStone(material:MeshStandardMaterial,water:ReturnType<typeof floorWater>){
  material.userData.terrace=true;
  material.customProgramCacheKey=()=> 'condensation-terrace-returns';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,water);
    shader.fragmentShader=surface+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec3 floorPoint=cameraPosition-vViewPosition*mat3(viewMatrix);
        vec2 mineralUV=relief(vMapUv,cameraPosition-floorPoint,dFdx(vMapUv),dFdy(vMapUv),roughnessMap);
        #define vMapUv mineralUV
        #include <map_fragment>
        vec2 floorSite=floorPoint.xz+vec2(0.,4.);
        float aisle=length(floorSite);
        vec2 seep=floorSite*vec2(.107,.124);
        vec3 minerals=texture2D(roughnessMap,seep).rgb;
        vec3 pores=texture2D(roughnessMap,seep.yx*3.71+minerals.b*.083).rgb;
        vec4 strata=texture2D(roughnessMap,vRoughnessMapUv);
        vec3 stone=strata.rgb;
        float hollow=1.-smoothstep(.34,.66,strata.a);
        vec3 chips=texture2D(roughnessMap,floorSite.yx*1.854+pores.b*.076).rgb;
        float pool=.407*minerals.r+.172*minerals.b+.192*pores.r+.103*pores.b+.069*stone.b+.057*chips.b;
        // Wet centres near the mains, comparatively dry wheel tracks.
        float runoff=min(min(abs(aisle-3.59),abs(aisle-5.73)),min(abs(aisle-7.92),abs(aisle-10.69)));
        pool+=.074*(1.-smoothstep(.0,.86,runoff));
        // Standing water collects along the inside edge of sloping
        // landings, especially under the return manifold.
        float inside=min(abs(aisle-4.47),min(abs(aisle-6.64),abs(aisle-8.96)));
        pool+=.087*(1.-smoothstep(.04,.62,inside));
        // Two depressed runs on the pump landing. The long axes follow
        // the channels between the lower stair and the pressure returns.
        vec2 basin=floorSite-vec2(4.05,-2.84);
        vec2 shoulder=floorSite-vec2(-2.01,4.27);
        float spill=min(length(vec2(dot(basin,vec2(.55,.53)),dot(basin,vec2(1.03,-1.05)))),
                        length(shoulder*vec2(.96,1.53)));
        float channel=1.-smoothstep(.14,1.09,spill+.19*(chips.b-.5)+.46*(pores.r-.5));
        pool=mix(pool,.722+(pores.r-.5)*.084,channel);
        // The small wet fans below the actual trap feet follow the stone
        // fall inwards. A dry crown can interrupt a thin outer film.
        float trap=2.;
        for(int k=0;k<6;k++){
          vec3 offset=floorPoint-waterDrains[k];
          offset.y*=2.;
          trap=min(trap,dot(offset,offset));
        }
        float margin=trap+.079*(pores.r-.5)+.048*(chips.b-.5);
        float fan=1.-smoothstep(.054,.365,margin);
        pool=mix(pool,.693+.072*(pores.r-.5)-.124*smoothstep(.68,.85,strata.a),fan);
        // Wheel paths smooth the crowns of the flags, rainwater leaves
        // sediment on the margins. The channels wet the recessed joints first.
        float route=abs(runoff-.349-.054*(minerals.b-.5));
        float track=(1.-smoothstep(.038,.131,route))*(.56+.44*pores.r);
        pool+=.079*hollow-.028*track+.029*(.54-chips.r);
        // Pin the meniscus to broken mineral edges. Preserve the pool
        // interiors and let the extra fragments fade into the far field.
        float fringe=1.-smoothstep(.013,.097,abs(pool-.603));
        float grit=(.029*(pores.b-.5)+.047*(chips.r-.5)+.021*(strata.r-.5))*fringe;
        float damp=smoothstep(.387,.614,pool+.43*grit);
        float sill=pool+grit-.603;
        float penumbra=clamp(fwidth(sill),.012,.052);
        float water=smoothstep(-penumbra,penumbra,sill);
        float mortar=smoothstep(.891,.986,stone.g);
        float puddle=water*(1.-.23*mortar);
        vec2 waves=disturbance(floorPoint);
        if(channel>0.&&water>0.){
          float clock=waterTime+.56*sin(.621*waterTime);
          waves+=raindrop(basin-vec2(.129,.07),mod(clock+.19,4.79));
          waves+=raindrop(shoulder-vec2(-.115,.06),mod(clock+1.18,6.41));
        }
        // Small counter-propagating capillary waves. Fade at subpixel
        // wavelengths and in shallow water to avoid sparkling at distance.
        vec2 phase=vec2(dot(floorSite,vec2(23.3,15.46)),dot(floorSite,vec2(-11.34,37.7)));
        vec2 crest=cos(phase+waterTime*vec2(3.21,-4.24)+pores.rb*2.6);
        waves+=.00074*crest*(1.-smoothstep(vec2(.82),vec2(3.1),fwidth(phase)))*smoothstep(-.012,.073,sill);
        float sediment=hollow*(.41+.51*pores.g)+.23*(1.-smoothstep(.0,.062,abs(sill+.035)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.041,.027,.017),.43*sediment);
        diffuseColor.rgb*=mix(vec3(1.23,1.23,1.19),vec3(.565,.623,.683),damp);
        diffuseColor.rgb*=(.78+.45*pores.r)*(1.-.18*puddle)*(1.-.145*track);
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor-.098*track,.32+.146*pores.b+.054*chips.r,damp);
        roughnessFactor=mix(roughnessFactor,.083+.061*minerals.b+.054*fringe,puddle);`)
      .replace('#include <normal_fragment_maps>',`
        vec3 flatStone=normal;
        #include <normal_fragment_maps>
        vec2 ripple=waves+.0027*(pores.rb-.5)+.0016*(minerals.br-.5)+.00042*(chips.br-.5);
        vec3 waterNormal=normalize(vec3(ripple.x,1.,ripple.y));
        vec3 wetNormal=mat3(viewMatrix)*waterNormal;
        normal=normalize(mix(mix(normal,flatStone,.142*track),wetNormal,puddle*.988));
      `)
      .replace('#include <aomap_fragment>',`#include <aomap_fragment>
        // The soft coloured footprint on slate is transmission. A second,
        // view-dependent image exists only in pooled water. Replace probe
        // reflections there, without adding them a second time via SSR.
        vec3 tint=reflectedLight.directDiffuse;
        float intensity=dot(tint,vec3(.213,.715,.072));
        reflectedLight.directDiffuse=mix(vec3(intensity),tint,.76)*mix(.758,.52,damp);
        reflectedLight.directSpecular*=mix(.62,.19,puddle);
        reflectedLight.indirectDiffuse*=1.27;
        float coverage=0.;
        if(puddle>.007){
          int level=int(dot(step(waterHeight.yzw-vec3(.28),vec3(floorPoint.y)),vec3(1.)));
          // Perturb the ray in metres, before projecting through this
          // landing's cropped lens. A screen-space offset swims on a pan
          // and gives a different wavelength on each of the four terraces.
          vec3 surfaceSite=vec3(floorPoint.x,waterHeight[level],floorPoint.z);
          vec3 ray=reflect(normalize(surfaceSite-cameraPosition),waterNormal);
          float travel=min(10.8,(7.86-surfaceSite.y)/max(.35,ray.y));
          vec4 coord=waterView[level]*vec4(surfaceSite+ray*travel,1.);
          vec2 uv=coord.xy/max(coord.w,.001)*.5+.5;
          vec2 edges=min(uv,1.-uv);
          coverage=puddle*waterActive[level]*smoothstep(.006,.057,min(edges.x,edges.y));
          if(coverage>.001){
            vec2 tile=vec2(mod(float(level),2.),float(level/2));
            vec2 texel=1./vec2(textureSize(waterMap,0));
            vec2 extent=waterExtent[level];
            vec2 blur=(.579+2.34*(1.-puddle)+.53*pores.r+.49*mortar+.77*fringe)*texel*extent;
            // Keep all five bilinear samples inside the last rendered crop.
            vec2 inset=min(extent*.25,blur+.5*texel);
            vec2 local=clamp(uv*extent*.5,inset,extent*.5-inset);
            vec3 reflected=waterColour(local+tile*.5,blur);
            float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
            float fresnel=.0204+.9796*pow(grazing,5.);
            vec3 film=reflected*vec3(.925,.975,1.)*min(.976,fresnel*1.52);
            reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,film,coverage);
            reflectedLight.indirectDiffuse*=1.-coverage*fresnel;
          }
        }
      `)
      .replace('#include <opaque_fragment>',`#include <opaque_fragment>
        gl_FragColor.a=1.-(.062*damp+.79*puddle)*(1.-coverage);`);
  };
}

// Flush cast strainers connect the wet landings to the return mains. Keep
// the centres clear of stair treads and equipment feet.
export function returnDrains(parent:Object3D) {
  const drainBank=group(parent);
  drainBank.name='Condensate · inspection covers';
  const rim=finish(0x9d7753,.69,.412);
  for(const [tier,radius,sites] of [
    [0,3.586,[47,86,137,199,271]],
    [1,5.73,[12,54,143,195,230,316]],
    [2,7.92,[6,63,112,162,211,280,318]],
    [3,10.69,[22,44,106,135,174,205,254,283,318]],
  ] as const){
    for(const angle of sites){
      const theta=angle*Math.PI/180;
      const p=radial(theta,radius,terraces[tier].floor+.002);
      const frame=group(drainBank,p.x,p.y,p.z);
      frame.rotation.y=theta;
      cylinder(frame,.197,.004,steel,0,0,0,48);
      cylinder(frame,.166,.005,dark,0,.001,0,48);
      ring(frame,.166,.006,rim,0,.005).rotation.x=Math.PI/2;
      for(let j=-5;j<=5;j++){
        const x=.0287*j;
        box(frame,.011,.007,2*Math.sqrt(.164**2-x*x),steel,x,.006);
      }
      for(let j=0;j<8;j++){
        const a=Math.PI*j/4;
        cylinder(frame,.007,.006,brass,.182*Math.sin(a),.004,.182*Math.cos(a),6);
      }
    }
  }
  batchRigid(drainBank);
  drainBank.traverse(mesh=>{mesh.receiveShadow=true;});
}
