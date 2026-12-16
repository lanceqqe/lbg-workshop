import { sunlight, solarUniforms, projectSun } from './sunlight';
import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh,
  ShaderMaterial, type Scene,
} from 'three';
import { makeHazeField, mediumShader } from './haze';

// The direct renderer has no HDR or readable depth buffer. Six camera-space
// layers use the normal hardware depth test. Integrate the part of the ray
// around each layer instead of blending flat sprites into the background.
// No intermediate framebuffer or additional draw per window is needed.
export function makeMist(scene:Scene) {
  const source=sunlight(scene);
  if(!source)return;
  const geometry=new BufferGeometry();
  const positions:number[]=[];
  // Oversized triangles avoid interior diagonal edges on the sheet.
  for(let i=0;i<6;i++)for(const [x,y] of [[-1,-1],[3,-1],[-1,3]])positions.push(x,y,2.6+3.46*i);
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  const field=makeHazeField();
  const uniforms={
    airField:{value:field},airTime:{value:0},...solarUniforms(),
    worldFromView:{value:new Matrix4()},inverseLens:{value:new Matrix4()},
  };
  const shader=new ShaderMaterial({
    uniforms,transparent:true,blending:AdditiveBlending,depthWrite:false,toneMapped:false,
    vertexShader:/* glsl */`
      uniform mat4 inverseLens;
      varying vec3 centre;
      void main(){
        vec4 ray=inverseLens*vec4(position.xy,1.,1.);
        centre=ray.xyz*(-position.z/ray.z);
        gl_Position=projectionMatrix*vec4(centre,1.);
      }
    `,
    fragmentShader:/* glsl */`
      varying vec3 centre;
      uniform mat4 worldFromView;
      const float glassLod=3.63;
      ${mediumShader}
      void main(){
        vec3 stepView=centre*(-.4325/centre.z);
        vec3 room=worldFromView[3].xyz+mat3(worldFromView)*centre;
        if(room.y>8.9||room.y<-.93)discard;
        float mist=.18+.69*density(room);
        float offset=-3.5;
        vec4 delta=vec4(stepView,0.);
        vec4 p=vec4(centre,1.)+delta*offset;
        vec3 q=(windowFromView*p).xyz,dq=(windowFromView*delta).xyz;
        vec3 site=(worldFromView*p).xyz,ds=(worldFromView*delta).xyz;
        vec3 light=vec3(0.);
        for(int i=0;i<8;i++){
          light+=throughGlass(q,site);
          q+=dq;site+=ds;
        }
        // The default framebuffer blends in display space.
        gl_FragColor=vec4((light*vec3(.093,.088,.08)+vec3(.009,.014,.021))*mist,1.);
      }
    `,
  });
  const sheets=new Mesh(geometry,shader);
  sheets.name='Condensate · direct light';
  sheets.frustumCulled=false;
  sheets.renderOrder=1;
  sheets.onBeforeRender=(_renderer,_scene,camera)=>{
    uniforms.inverseLens.value.copy(camera.projectionMatrixInverse);
    uniforms.worldFromView.value.copy(camera.matrixWorld);
    uniforms.airTime.value=scene.userData.airTime??0;
    projectSun(uniforms,source,camera.matrixWorld);
  };
  scene.add(sheets);
  return ()=>{
    sheets.removeFromParent();
    geometry.dispose();shader.dispose();field.dispose();
  };
}
