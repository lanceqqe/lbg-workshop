import type { MeshPhysicalMaterial } from 'three';

// Gear coordinates are in pitch radii. Decode the sign before interpolation
// so a fresh edge cannot change the number of holes across a triangle.
export function burnish(material:MeshPhysicalMaterial){
  material.metalness=.976;
  material.roughness=.414;
  material.anisotropy=.457;
  material.clearcoat=.51;
  material.clearcoatRoughness=.204;
  material.envMapIntensity=2.24;
  material.normalScale.setScalar(.239);
  material.customProgramCacheKey=()=> 'worn-involute-9';
  material.onBeforeCompile=shader=>{
    const profile='varying vec4 vGear; varying float vBevel; varying float vFracture;\n';
    shader.vertexShader='attribute vec4 gearSite; '+profile+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vGear=vec4(gearSite.xyz,abs(gearSite.w));
        vFracture=gearSite.w<0.?1.:0.;
        vBevel=abs(normal.z);`);
    shader.fragmentShader=profile+shader.fragmentShader
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 xy=vGear.xy;
        float radius=length(xy),angle=atan(xy.y,xy.x);
        float atTeeth=smoothstep(.72,.93,radius);
        float flank=1.-smoothstep(.15,.915,vBevel);
        float land=smoothstep(.83,1.008,radius);
        float shoulder=smoothstep(.04,.48,vBevel)*(1.-smoothstep(.68,.999,vBevel));
        float stepAngle=6.28318531/max(1.,vGear.w);
        float a=mod(angle+(vGear.w>5.5?0.:stepAngle*.5),stepAngle)-stepAngle*.5;
        float hole=length(radius*vec2(cos(a),sin(a))-vec2(.53,0.));
        vec3 wear=texture2D(roughnessMap,xy*.93+vec2(.18,.37)).rgb;
        float coat=texture2D(roughnessMap,xy*2.35).g;
        float pits=smoothstep(.686,.929,.69*wear.g+.31*coat);
        float chatter=texture2D(roughnessMap,vec2(angle*1.9098593,radius*3.1)).g;
        float scuff=smoothstep(.31,.77,.57*coat+.43*chatter);
        float oil=(1.-smoothstep(.148,.198,hole))+.62*(1.-smoothstep(.238,.355,radius))
          +.72*atTeeth*(1.-smoothstep(.843,.976,radius));
        oil=clamp(oil*(.41+.67*scuff),0.,1.);
        float contact=flank*atTeeth*(.21+.79*land)*(.46+.54*sin(3.141593*clamp(vGear.z,0.,1.)));
        float runout=1.-smoothstep(.011,.05,abs(radius-.80)+.021*(coat-.55));
        float ringedge=1.-smoothstep(.0,.016,abs(hole-.153));
        float rubbed=clamp(.91*contact+.74*shoulder+.32*land+.22*runout+.47*ringedge,0.,1.);
        rubbed*=1.-.33*clamp(pits+oil,0.,1.);
        float steel=1.-smoothstep(.01,.19,diffuse.r-diffuse.b);
        vec3 clean=mix(vec3(.845,.561,.252),vec3(.553,.608,.619),steel);
        vec3 oxidised=mix(vec3(.029,.151,.114),vec3(.117,.051,.029),steel);
        float patina=smoothstep(.693,.839,.49*wear.g+.37*coat+.14*wear.b+.065*oil)*(1.-rubbed);
        vec3 scale=mix(vec3(.054,.031,.013),vec3(.033,.048,.042),steel);
        diffuseColor.rgb=mix(diffuseColor.rgb,clean,min(1.,.335+.171*scuff+.541*rubbed));
        diffuseColor.rgb=mix(diffuseColor.rgb,scale,.65*pits*(1.-rubbed));
        diffuseColor.rgb=mix(diffuseColor.rgb,oxidised,.76*patina);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.372,.335,.301),oil);
        float fresh=smoothstep(.45,.7,vFracture);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.34,.198,.096),vec3(.34,.32,.29),steel)
          *(.58+.74*wear.g),fresh);
        oil*=1.-fresh;
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float toothScale=length(fwidth(vGear.xy));
        float radialCut=sin(radius*1380.+scuff*3.)*(1.-smoothstep(.0008,.0038,toothScale));
        roughnessFactor=clamp(roughnessFactor+.21*patina+.12*pits+.085*(chatter-.604)+.027*radialCut
          -.145*rubbed-.052*oil,.148,.62);`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=mix(.932,.994,rubbed)-.38*pits*(1.-rubbed)-.187*oil;
        metalnessFactor=mix(metalnessFactor,.137,patina);
        roughnessFactor=mix(roughnessFactor,.49+.23*pits,fresh);
        metalnessFactor=mix(metalnessFactor,.77,fresh);`)
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        // Face turning leaves concentric grooves. The tooth flanks are
        // milled axially. Change the GGX tangent field with the cut.
        vec2 across=normalize(mix(vec2(1.,0.),xy,smoothstep(.28,.94,vBevel))+vec2(1.e-5));
        material.anisotropyT=tbn[0]*across.x+tbn[1]*across.y;
        material.anisotropyB=tbn[1]*across.x-tbn[0]*across.y;
        material.clearcoat*=clamp(oil+.14*contact,.0,1.);
        material.clearcoatRoughness+=.148*pits;`)
      .replace('#include <aomap_fragment>',`#include <aomap_fragment>
        reflectedLight.indirectSpecular*=1.075+.28*rubbed-.21*oil;`)
      .replace('#include <opaque_fragment>',`#include <opaque_fragment>
        gl_FragColor.a=1.-metalnessFactor*(1.-smoothstep(.2,.62,roughnessFactor));`);
  };
}
