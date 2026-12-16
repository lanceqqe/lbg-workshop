import { DepthTexture, Matrix4, SpotLight, type Object3D } from 'three';
import { daylight } from '../workshop/daylight';

// One column of air, one visibility test. q is the same orthographic
// shadow coordinate used by local-light for the opaque receiver.
export const sunlightShader=/* glsl */`
  uniform mat4 windowFromView;
  uniform float windowPower;
  uniform vec3 toSun;
  uniform sampler2D panes;
  #ifdef WINDOW_SHADOW
    uniform highp sampler2DShadow windowDepth;
  #endif
  vec3 throughGlass(vec3 q,vec3 here) {
    vec2 site=here.xz-vec2(0.,-4.);
    float r2=dot(site,site);
    if(r2>153.27||here.y>8.14||here.y<0.||any(greaterThan(abs(q.xy-.5),vec2(.498))))return vec3(0.);
    vec3 cell=textureLod(panes,q.xy,glassLod).rgb;
    if(dot(cell,vec3(1.))<.001)return vec3(0.);
    float b=dot(site,toSun.xz),a=dot(toSun.xz,toSun.xz);
    float side=(sqrt(max(0.,b*b+a*(153.27-r2)))-b)/a;
    float roof=(8.14-here.y)/toSun.y;
    float path=min(side,roof);
    float light=windowPower*(1.-smoothstep(2.3,16.8,path)*.884);
    // Clean outdoor air over the open well carries very little mist.
    // The denser window boundary layer belongs to the side galleries.
    if(roof<side)light*=.048+.044*smoothstep(3.,8.,path);
    #ifdef WINDOW_SHADOW
      light*=texture(windowDepth,vec3(q.xy,q.z-.00018));
    #endif
    return cell*light;
  }
`;

export function sunlight(scene:Object3D){
  const light=scene.getObjectByName('Window · arched panes');
  if(light instanceof SpotLight&&light.map)return light;
}
export function solarUniforms(){
  return {
    windowFromView:{value:new Matrix4()},windowDepth:{value:null as DepthTexture|null},
    windowPower:{value:0},panes:{value:null as SpotLight['map']},toSun:{value:daylight.sun},
  };
}
export function projectSun(u:ReturnType<typeof solarUniforms>,light:SpotLight,world?:Matrix4){
  u.windowDepth.value=light.shadow.map?.depthTexture??null;
  u.windowFromView.value.copy(light.shadow.matrix);
  if(world)u.windowFromView.value.multiply(world);
  u.panes.value=light.map;
  u.windowPower.value=light.intensity/daylight.irradiance;
}
