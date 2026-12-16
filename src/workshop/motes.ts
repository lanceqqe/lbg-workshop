import { sunlight, solarUniforms, sunlightShader, projectSun } from '../render/sunlight';
import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial,
  type Object3D,
} from 'three';

// A single draw call for dust suspended in the window light. Drift is continuous
// in world space, so the sweep of the camera also moves through the particles.
export function makeMotes(parent: Object3D, lite: boolean) {
  const light=sunlight(parent);
  const points: number[] = [];
  let seed = 2791;
  const random = () => (seed = Math.imul(seed,16807) >>> 0) / 4294967296;
  for (let i=0;i<(lite ? 700 : 3600);i++) {
    const angle = random()*Math.PI*2;
    const radius = 2+random()*9;
    points.push(Math.sin(angle)*radius,random()*5+.35,Math.cos(angle)*radius-4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(points,3));
  const material = new ShaderMaterial({
    transparent:true,depthWrite:false,blending:AdditiveBlending,
    defines:light?.castShadow?{WINDOW_DUST:1,WINDOW_SHADOW:1}:light?{WINDOW_DUST:1}:{},
    uniforms:{seconds:{value:0},pixelScale:{value:1},...solarUniforms()},
    vertexShader: /* glsl */`
      uniform float seconds,pixelScale;
      #ifdef WINDOW_DUST
      const float glassLod=1.49;
      ${sunlightShader}
      #endif
      varying vec3 glow;
      void main() {
        float phase = dot(position,vec3(13.1,29.7,41.3));
        float size = fract(sin(phase)*369.6);
        float t = seconds*(.32+size*.35);
        vec3 p = position + vec3(.14*sin(phase+t),.24*sin(phase*.76+t),.1*cos(phase-t));
        vec4 v = modelViewMatrix*vec4(p,1.);
        #ifdef WINDOW_DUST
          vec4 site=modelMatrix*vec4(p,1.);
          vec3 shaft=throughGlass((windowFromView*site).xyz,site.xyz);
          glow=(vec3(.016,.014,.011)+shaft*vec3(2.46,2.08,1.61))
             *(.23+.77*size)*smoothstep(.53,1.9,-v.z)*(1.-smoothstep(8.,18.,-v.z));
        #else
          // The archive uses this particle system without the workshop windows.
          float shaft=pow(max(0.,cos(p.x*1.65+p.z*.93-p.y*.65)),3.);
          glow=vec3(1.,.69,.34)*(.11+.79*shaft)*(.44+.56*size)*smoothstep(.45,1.8,-v.z)*(1.-smoothstep(5.,12.,-v.z));
        #endif
        gl_Position = projectionMatrix*v;
        gl_PointSize = clamp((3.+size*10.)/max(1.,-v.z),1.,6.)*pixelScale;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 glow;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float falloff = max(0.,1.-dot(p,p));
        gl_FragColor=vec4(glow,falloff*falloff);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dust = new Points(geometry,material);
  dust.name = 'Window dust';
  dust.onBeforeRender=(renderer)=>{
    material.uniforms.pixelScale.value=renderer.getPixelRatio();
    if(light)projectSun(material.uniforms as ReturnType<typeof solarUniforms>,light);
  };
  parent.add(dust);
  return (time:number) => { material.uniforms.seconds.value=time; };
}
