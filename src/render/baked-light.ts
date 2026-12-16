import {
  Data3DTexture, DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Object3D,
} from 'three';
export { loadTransport } from './transport-file';

const radiance=/* glsl */`
  uniform float bakedWeight;
  #ifdef TERRACE
    uniform sampler2D floorLight;
  #else
    uniform highp sampler3D roomLight;
    vec4 probeLobe(vec3 pos,float side) {
      pos.y=(pos.y+side)/6.;
      vec4 s=texture(roomLight,pos);
      return vec4(.8*s.rgb*s.rgb,s.a);
    }
  #endif
  vec4 diffuseProbe(vec3 p,vec3 n) {
    #ifdef TERRACE
      vec4 s=texture(floorLight,p.xz/25.2+.5);
      return vec4(.8*s.rgb*s.rgb,s.a);
    #else
      vec3 halfCell=.5/vec3(textureSize(roomLight,0))*vec3(1.,6.,1.);
      vec3 uvw=(p+n*.137)/vec3(25.2,8.4,25.2)+vec3(.5,0.,.5);
      uvw=clamp(uvw,halfCell,1.-halfCell);
      vec3 side=step(n,vec3(0.))+vec3(0.,2.,4.);
      vec3 w=n*n;
      return w.x*probeLobe(uvw,side.x)+w.y*probeLobe(uvw,side.y)+w.z*probeLobe(uvw,side.z);
    #endif
  }
`;

// The outer ring sits between the benches, the second ring looks back at
// the tower from the service aisle. Both use the bake's cylinder coordinates.
// A hit point shared by the two cameras is continuous across azimuth zero.
export const reflectionShader=/* glsl */`
  uniform highp sampler2DArray roomReflection;
  uniform float squarePanorama;
  vec3 panorama(vec3 hit, float index, float count, float first, float mip) {
    bool inner=first>0.;
    float a=PI2*(index+(inner?.5:0.))/count;
    float r=inner?3.08:6.78;
    vec3 dir=hit-vec3(r*sin(a),inner?3.19:3.76,r*cos(a));
    float y=dir.y*inversesqrt(max(dot(dir,dir),1.e-7));
    vec2 uv=vec2(atan(dir.x,dir.z+.00001)/PI2,asin(clamp(y,-1.,1.))/PI+.5);
    vec3 light=textureLod(roomReflection,vec3(uv,first+mod(index,count)),mip).rgb;
    return mix(light,light*light,squarePanorama)*4.;
  }
  vec3 ringLight(vec3 hit,float azimuth,float count,float first,float mip) {
    float sector=azimuth*count-(first>0.?.5:0.);
    float slot=floor(sector);
    return mix(panorama(hit,slot,count,first,mip),panorama(hit,slot+1.,count,first,mip),
               smoothstep(0.,1.,fract(sector)));
  }
  vec3 reflectedRoom(vec3 p,vec3 r,float roughness){
    float a=max(.00001,dot(r.xz,r.xz));
    float b=dot(p.xz,r.xz);
    float radial2=dot(p.xz,p.xz);
    float wall=(sqrt(max(0.,b*b-a*(radial2-12.36*12.36)))-b)/a;
    float cap=r.y>=0.?(8.14-p.y)/max(.0001,r.y):-p.y/min(-.0001,r.y);
    float t=min(wall,cap);
    // The central engine is the principal occluder of the window belt.
    // Intersect its body before the far wall, with a feathered silhouette.
    float disc=b*b-a*(radial2-1.93*1.93);
    float nearHit=(-b-sqrt(max(0.,disc)))/a;
    float h=p.y+r.y*nearHit;
    float body=smoothstep(0.,.86,disc)*smoothstep(.03,.39,nearHit)
              *smoothstep(.0,.7,h)*(1.-smoothstep(4.6,5.8,h));
    vec3 hit=p+r*max(.001,mix(t,min(t,nearHit),body));
    float layers=float(textureSize(roomReflection,0).z);
    float azimuth=atan(p.x,p.z+.00001)/PI2;
    float mip=clamp(log2(1.+95.*roughness*roughness),.35,6.8);
    float inner=layers==18.?1.-smoothstep(3.28,5.72,sqrt(radial2)):0.;
    vec3 broad=vec3(0.);
    if(inner<1.)broad=ringLight(hit,azimuth,min(12.,layers),0.,mip);
    if(inner>0.)broad=mix(broad,ringLight(hit,azimuth,6.,12.,mip),inner);
    return broad;
  }
`;

const apply=/* glsl */`
  if(bakedWeight>0.){
    vec3 eyeRay=(-vViewPosition)*mat3(viewMatrix);
    vec3 roomPos=eyeRay+cameraPosition-vec3(0.,0.,-4.);
    vec3 roomNormal=normalize(normal*mat3(viewMatrix));
    vec4 bounce=diffuseProbe(roomPos,roomNormal);
    float sky=clamp(.16+.84*bounce.a,.16,1.);
    // Feed radiance and hemispherical irradiance to the same integrated
    // BRDF as the live lamps. Both lobes then share Fresnel, visibility,
    // multiple scattering and the split between metal and dielectric.
    irradiance*=mix(1.,.75*sky,bakedWeight);
    vec3 diffuseSky=iblIrradiance*.59*sky+PI*bounce.rgb*3.76;
    iblIrradiance=mix(iblIrradiance,diffuseSky,bakedWeight);
    vec3 spec=radiance*sky*.79;
    #ifndef TERRACE
      float rough=material.roughness;
      vec3 incoming=normalize(eyeRay);
      vec3 ray=reflect(incoming,roomNormal);
      #ifdef USE_ANISOTROPY
        vec3 axis=material.anisotropyB*mat3(viewMatrix);
        vec3 bent=cross(cross(axis,-incoming),axis);
        vec3 anisoNormal=normalize(mix(roomNormal,bent,.53*material.anisotropy*(1.-rough)));
        ray=reflect(incoming,anisoNormal);
      #endif
      float clarity=1.-smoothstep(.36,.85,rough);
      vec3 local=bounce.rgb;
      if(clarity>0.)local=mix(local,reflectedRoom(roomPos,ray,rough),clarity);
      spec+=local*(.46+.54*sky)*2.71;
      #ifdef USE_CLEARCOAT
        clearcoatRadiance=mix(clearcoatRadiance,.62*clearcoatRadiance+local*sky*2.34,bakedWeight);
      #endif
    #endif
    radiance=mix(radiance,spec,bakedWeight);
  }else{
    // The tower is gone. Retain broad light from the open galleries,
    // without projecting the intact machines back onto the rubble.
    vec3 site=cameraPosition-vViewPosition*mat3(viewMatrix)-vec3(0.,0.,-4.);
    vec3 facing=normalize(normal*mat3(viewMatrix));
    float sky=smoothstep(-.56,.98,facing.y);
    vec3 sampleSite=site+vec3(0.,.76,0.)+.56*facing;
    vec3 indirect=diffuseProbe(sampleSite,facing).rgb;
    indirect=min(indirect,vec3(.14))*(.78+.54*sky);
    float grey=dot(indirect,vec3(.2126,.7152,.0722));
    indirect=mix(vec3(.88,.96,1.)*grey,indirect,.51);
    iblIrradiance+=PI*indirect*2.34;
    radiance+=indirect*(.71+.53*material.roughness);
  }
`;

// A phase-independent mean of the six lobes is sufficient for the
// multiply scattered component in the room air. No additional rays are
// traced in the browser. The weak association keeps exports serializable.
const air=new WeakMap<Object3D,{map:Data3DTexture,reflection:DataArrayTexture,weight:{value:number}}>();
export function ambientVolume(room:Object3D){return air.get(room);}

export function attachTransport(root:Object3D,data:ArrayBuffer) {
  const [,nx,ny,nz,views,width,floor,flags]=new Uint32Array(data,0,8);
  const bytes=6*nx*ny*nz*4;
  // Pack lobes vertically so even WebGL2's minimum 256³ limit suffices.
  const cells=new Uint8Array(bytes),slice=nx*ny*4;
  for(let z=0;z<nz;z++)for(let lane=0;lane<6;lane++){
    cells.set(new Uint8Array(data,32+(lane*nz+z)*slice,slice),(6*z+lane)*slice);
  }
  const roomLight=new Data3DTexture(cells,nx,ny*6,nz);
  const average=new Uint8Array(slice*nz);
  for(let i=0;i<average.length;i++){
    const z=Math.floor(i/slice),local=i-z*slice;
    let power=0;
    for(let k=0;k<6;k++){
      const n=cells[(z*6+k)*slice+local];
      power+=n*n;
    }
    average[i]=Math.round(Math.sqrt(power/6));
  }
  const airLight=new Data3DTexture(average,nx,ny,nz);
  const floorLight=new DataTexture(new Uint8Array(data,32+bytes,4*floor*floor),floor,floor);
  const roomReflection=new DataArrayTexture(new Uint8Array(data,32+bytes+4*floor*floor),width,width/2,views);
  for(const map of [roomLight,airLight,floorLight,roomReflection]){
    map.minFilter=map.magFilter=LinearFilter;
    map.needsUpdate=true;
  }
  if(flags&0x10000)roomReflection.colorSpace=SRGBColorSpace;
  roomReflection.wrapS=RepeatWrapping;
  roomReflection.generateMipmaps=true;
  roomReflection.minFilter=LinearMipmapLinearFilter;
  const weight={value:1};
  air.set(root,{map:airLight,reflection:roomReflection,weight});
  const uniforms={roomLight:{value:roomLight},floorLight:{value:floorLight},
    roomReflection:{value:roomReflection},squarePanorama:{value:flags&0x10000?0:1},bakedWeight:weight};
  // Clone the room's non-emissive finishes once. This preserves the original
  // materials of the optics and the archive, including after context recovery.
  const table=new Map<MeshStandardMaterial,MeshStandardMaterial>();
  function patch(source:MeshStandardMaterial) {
    if(!(source instanceof MeshStandardMaterial)||source.transparent||source.userData.liveFinish||source.emissive.getHex()!==0)return source;
    const cached=table.get(source);
    if(cached)return cached;
    const material=source.clone();
    const terrace=!!source.userData.terrace;
    const key=source.customProgramCacheKey()+'-transport-'+Number(terrace);
    material.customProgramCacheKey=()=>key;
    material.onBeforeCompile=function(shader,renderer){
      source.onBeforeCompile.call(this,shader,renderer);
      Object.assign(shader.uniforms,uniforms);
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>','#include <common>\n'+(terrace?'#define TERRACE\n':'')+radiance+reflectionShader)
        .replace('#include <lights_fragment_maps>','#include <lights_fragment_maps>\n'+apply);
    };
    table.set(source,material);
    return material;
  }
  root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    node.material=Array.isArray(node.material)?node.material.map(patch):patch(node.material);
  });
  return {
    weight,
    dispose(){
      air.delete(root);
      airLight.dispose();roomLight.dispose();floorLight.dispose();roomReflection.dispose();
    },
  };
}
