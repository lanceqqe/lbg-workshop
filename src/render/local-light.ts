import { Mesh, MeshStandardMaterial, ShaderChunk, SpotLight, type Scene, type Texture } from 'three';

const prepared=new WeakSet<MeshStandardMaterial>();

// Recover the project's common inputs from the smooth view-space
// position and normal, already interpolated by the physical shader.
// Apply each projector only on a surface that can receive its light.
const pixelInputs=ShaderChunk.shadowmap_pars_fragment.replace(
  'varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];',
  'uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];')
  .replace(/vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;[\s\S]*?\) \* 0\.2;/,`
    // Estimate separation with depth comparisons on either side of the
    // receiver. Contact stays narrow. The stained glass and lamp shades
    // have a broader penumbra on a distant receiver. All taps are filtered
    // by hardware PCF and anchored in the shadow map, not to a screen hash.
    vec2 stepUV=1./shadowMapSize;
    vec3 q=shadowCoord.xyz;
    float offset=shadowCoord.w>11.? .0038:.0026;
    float depthTest=q.z-offset/max(1.,shadowCoord.w*.095);
    float farBlock=1.-.5*(texture(shadowMap,vec3(q.xy+stepUV*.72,depthTest))
                          +texture(shadowMap,vec3(q.xy-stepUV*.72,depthTest)));
    vec2 r=shadowRadius*stepUV*mix(.58,1.23,farBlock);
    vec2 a=r*vec2(.89,.37),b=r*vec2(-.37,.89);
    shadow=.28*texture(shadowMap,q)+.18*(
      texture(shadowMap,vec3(q.xy+a,q.z))+texture(shadowMap,vec3(q.xy-a,q.z))+
      texture(shadowMap,vec3(q.xy+b,q.z))+texture(shadowMap,vec3(q.xy-b,q.z)));
  `);

// Machined alloys and relief tiles have one immutable UV transform.
// Use that same interpolant for all three samples, including the normal
// derivatives. Animated paper and separately aligned layers keep theirs.
const commonUV=ShaderChunk.uv_vertex
  .replace('vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;', '')
  .replace('vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;', '');
const reliefUV=ShaderChunk.uv_pars_fragment
  .replace('varying vec2 vNormalMapUv;','#define vNormalMapUv vMapUv')
  .replace('varying vec2 vRoughnessMapUv;','#define vRoughnessMapUv vMapUv');
function sharedUV(material:MeshStandardMaterial){
  const {map,normalMap,roughnessMap}=material;
  return !!map&&!!normalMap&&!!roughnessMap&&[normalMap,roughnessMap].every(layer=>
    layer.channel===map.channel&&layer.repeat.equals(map.repeat)&&layer.offset.equals(map.offset)&&
    layer.rotation===map.rotation&&layer.center.equals(map.center)&&layer.matrixAutoUpdate&&map.matrixAutoUpdate);
}

// All workshop point sources have finite reach and inverse-square falloff.
// One shared BRDF loop avoids a separate copy of the GGX, coat and anisotropy
// code for every bench. Squared distance also serves as the cutoff test.
// Preserve Three's implementation for any point-shadow variant.
function localBulbs(source:string) {
  const first=source.indexOf('PointLight pointLight;');
  const last=source.indexOf('#pragma unroll_loop_end',first);
  if(first===-1||last===-1)return source;
  const end=last+'#pragma unroll_loop_end'.length;
  return source.slice(0,first)+`
    #if NUM_POINT_LIGHT_SHADOWS == 0
      for(int index=0;index<NUM_POINT_LIGHTS;index++){
        PointLight bulb=pointLights[index];
        vec3 l=bulb.position-geometryPosition;
        float r2=dot(l,l),limit=bulb.distance*bulb.distance;
        if(r2>=limit||dot(geometryNormal,l)<=0.)continue;
        float cutoff=1.-pow2(r2/limit);
        directLight.direction=l*inversesqrt(max(r2,1.e-10));
        directLight.color=bulb.color*(cutoff*cutoff/max(.01,r2));
        directLight.visible=true;
        RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
      }
    #else
      ${source.slice(first,end)}
    #endif
  `+source.slice(end);
}

// The single parallel window map is sorted before the task lamps. Keep a single GGX / anisotropy / clearcoat evaluation in
// the loop body. Only the sampler indices must be constants in WebGL 2.
function localSpots(source:string,paving:boolean){
  const first=source.indexOf('SpotLight spotLight;');
  const end=source.indexOf('#pragma unroll_loop_end',first);
  if(first<0||end<0)throw Error('Missing spot light block');
  return source.slice(0,first)+`
    vec3 worldSite=cameraPosition-vViewPosition*mat3(viewMatrix);
    vec3 worldNormal=vNormal*mat3(viewMatrix);
    for(int slot=0;slot<NUM_SPOT_LIGHTS;slot++){
      SpotLight bulb=spotLights[slot];
      vec3 direction=bulb.direction,flux=bulb.color;
      if(!any(greaterThan(flux,vec3(0.))))continue;
      if(slot>=NUM_SPOT_LIGHT_MAPS){
        vec3 l=bulb.position-geometryPosition;
        float r2=dot(l,l),limit=bulb.distance*bulb.distance;
        if(r2>=limit||dot(geometryNormal,l)<=0.)continue;
        direction=l*inversesqrt(max(1.e-10,r2));
        float cosine=dot(direction,bulb.direction);
        if(cosine<=bulb.coneCos)continue;
        float cone=smoothstep(bulb.coneCos,bulb.penumbraCos,cosine);
        float cutoff=1.-pow2(r2/limit);
        flux*=cone*cutoff*cutoff/max(.01,r2);
      }else if(dot(geometryNormal,direction)<=0.)continue;
      #if NUM_SPOT_LIGHT_COORDS > 0
        if(slot<NUM_SPOT_LIGHT_COORDS){
          vec3 site=worldSite;
          #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0
            if(slot<NUM_SPOT_LIGHT_SHADOWS)site+=worldNormal*spotLightShadows[slot].shadowNormalBias;
          #endif
          vec4 projected=spotLightMatrix[slot]*vec4(site,1.);
          #if NUM_SPOT_LIGHT_MAPS > 0
            if(slot<NUM_SPOT_LIGHT_MAPS){
              vec3 q=projected.xyz/projected.w;
              if(any(greaterThanEqual(abs(q*2.-1.),vec3(1.))))continue;
              {
                flux*=${paving?'textureLod(windowPattern,q.xy,2.09)':'textureLod(windowPattern,q.xy,.86)'}.rgb;
              }
              if(!any(greaterThan(flux,vec3(0.))))continue;
            }
          #endif
          #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0
            if(receiveShadow&&slot<NUM_SPOT_LIGHT_SHADOWS){
              SpotLightShadow shade=spotLightShadows[slot];
              float lit=1.;
              #pragma unroll_loop_start
              for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
                if(slot==UNROLLED_LOOP_INDEX)
                  lit=getShadow(spotShadowMap[ i ],shade.shadowMapSize,shade.shadowIntensity,
                    shade.shadowBias,shade.shadowRadius,projected);
              }
              #pragma unroll_loop_end
              if(lit<=0.)continue;
              flux*=lit;
            }
          #endif
        }
      #endif
      directLight.color=flux;
      directLight.direction=direction;
      directLight.visible=true;
      RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
    }
  `+source.slice(end+'#pragma unroll_loop_end'.length);
}

export function limitLampRanges(room:Scene) {
  // Shared with mist and particles. The full map includes every lit bay.
  const patterns=new Set<Texture>();
  room.traverse(node=>{if(node instanceof SpotLight&&node.map)patterns.add(node.map);});
  const sharedPattern=patterns.size===1;
  room.traverse(node=>{
    if(!(node instanceof Mesh))return;
    for(const material of [node.material].flat()){
      if(!(material instanceof MeshStandardMaterial)||material.flatShading||prepared.has(material))continue;
      const prepare=material.onBeforeCompile,key=material.customProgramCacheKey();
      const paving=!!material.userData.terrace,tiled=sharedUV(material);
      const packed=tiled&&material.roughnessMap?.userData.packedAlbedo;
      material.customProgramCacheKey=()=>key+'-lamp-range-'+Number(paving)+'-'+Number(sharedPattern)+'-'+Number(tiled)+'-'+(packed||'rgb');
      material.onBeforeCompile=function(shader,renderer){
        prepare.call(this,shader,renderer);
        let source=shader.fragmentShader.replace('#include <lights_fragment_begin>',ShaderChunk.lights_fragment_begin);
        if(tiled){
          shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',commonUV);
          source=source.replace('#include <uv_pars_fragment>',reliefUV);
        }
        // Two vertex texture units fetch the transform and draw index in
        // a BatchedMesh. Reconstruct the neutral base tile from its packed
        // brightness, leaving 14 fragment samplers even during the rupture.
        if(packed)source=source
          .replace('#include <map_fragment>',`
            vec4 stockTexel=texture2D(roughnessMap,vMapUv);
            diffuseColor.rgb*=stockTexel.a;
            ${packed==='mill'?'diffuseColor.rgb*=1.+vec3(-.45,0.,.235)*max(0.,.39-stockTexel.r);':''}`)
          .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness*stockTexel.g;');
        if(sharedPattern){
          // The renderer assigns this live array after onBeforeCompile.
          const maps=shader.uniforms.spotLightMap;
          shader.uniforms.windowPattern={get value(){return maps.value[0];}};
          source='uniform sampler2D windowPattern;\n'+localSpots(source,paving);
          source=source.replace('#include <shadowmap_pars_fragment>',pixelInputs);
          shader.vertexShader=shader.vertexShader.replace('#include <shadowmap_vertex>',`
            #if NUM_SUN_LIGHT_SHADOWS > 0 || NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0
              #include <shadowmap_vertex>
            #endif`);
        }
        shader.fragmentShader=localBulbs(source);
      };
      prepared.add(material);
    }
  });
}
