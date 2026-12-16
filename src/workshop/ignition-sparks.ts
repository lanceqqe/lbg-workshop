import {
  BufferAttribute, BufferGeometry, CustomBlending, OneFactor, Points, ShaderMaterial,
  SrcAlphaFactor, Vector4, ZeroFactor, type Object3D, type Scene, type Vector3,
} from 'three';

// A single immutable point stream for the short filings escaping the axle
// and the much slower glowing flecks carried up in the oil plume.
export function ignitionSparks(rack:Object3D,room:Scene){
  const perSite=43,sites=24;
  const emitters=Array.from({length:sites},()=>new Vector4());
  const clocks=Array.from({length:sites},()=>new Vector4());
  const values=new Float32Array(sites*perSite*3);
  let state=0xfa13a;
  // Stream slots compact as vents close. Keep local particle identities
  // stable and phase them by source, independent of their current slot.
  for(let i=0;i<perSite*3;i++)values[i]=((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
  for(let i=1;i<sites;i++)values.copyWithin(i*perSite*3,0,perSite*3);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(values,3));
  geometry.setDrawRange(0,1);
  const material=new ShaderMaterial({
    uniforms:{emitters:{value:emitters},clocks:{value:clocks},height:{value:1}},
    transparent:true,depthWrite:false,blending:CustomBlending,blendSrc:SrcAlphaFactor,blendDst:OneFactor,
    blendSrcAlpha:ZeroFactor,blendDstAlpha:OneFactor,
    vertexShader:/* glsl */`
      uniform vec4 emitters[${sites}],clocks[${sites}];
      uniform float height;
      varying vec4 tint;
      varying vec2 tilt;
      void main(){
        int site=gl_VertexID/${perSite};
        vec4 source=emitters[site],data=clocks[site];
        bool updraft=data.w>0.;
        float cycle=(updraft?1.19: .57)+position.y*(updraft?1.13:.49);
        float age=data.x+fract(position.z+data.y*.712)*cycle;
        float k=floor(age/cycle);
        float t=age-k*cycle;
        float angle=data.y+position.x*63.+k*3.461;
        float duration=updraft?.46+position.x*.89:.11+.36*position.y;
        if(t>=duration||data.x<t||source.w<=.002){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        float f=t/duration;
        vec2 dir=vec2(sin(angle),cos(angle));
        vec3 p=source.xyz;
        float hot=sin(angle*17.6)*.5+.5;
        if(updraft){
          p.xz+=dir*(.065+.15*position.y+.138*t)+vec2(sin(angle+5.3*t),cos(2.*angle+3.6*t))*.077*t;
          p.y+=t*(.71+1.04*hot)+.09*sin(4.7*t);
        }else{
          p.xz+=dir*data.z*(.037+(.25+hot*.39)*(1.-exp(-t*3.7)));
          p.y+=(.42+position.z*2.06)*t-4.86*t*t;
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        float spin=angle+t*(7.+29.*position.z);
        tilt=vec2(sin(spin),cos(spin));
        float fade=smoothstep(.0,.08,f)*(1.-smoothstep(.16,.97,f));
        float size=(updraft?.0042:.0061)*height*projectionMatrix[1].y*(.42+.88*hot)/max(.14,gl_Position.w);
        gl_PointSize=clamp(2.31*size,1.7,updraft?6.:9.);
        float q=(1.-f)*(.45+.47*hot);
        tint=vec4(vec3(1.,.05+.52*q*q,.002+.086*q*q)*(updraft?3.46:7.28),
          fade*source.w*min(1.,size*1.36)*(.68+.32*tilt.x));
      }`,
    fragmentShader:/* glsl */`
      varying vec4 tint;
      varying vec2 tilt;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float r=length(vec2(dot(q,tilt)*1.73,dot(q,vec2(tilt.y,-tilt.x))));
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.047,.49,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points=new Points(geometry,material);
  points.name='Oil fire · filings and entrained embers';
  points.frustumCulled=false;points.renderOrder=8;
  points.onBeforeRender=renderer=>{material.uniforms.height.value=renderer.domElement.height;};
  rack.add(points);
  let n=0;
  return {
    begin(){n=0;},
    emit(p:Vector3,age:number,seed:number,power:number,scale:number,updraft:boolean){
      if(power<.002||n>=sites)return;
      emitters[n].set(p.x,p.y,p.z,power);
      clocks[n++].set(age,seed,scale,Number(updraft));
    },
    end(){
      if(n&&points.parent!==room)room.add(points);
      if(!n&&points.parent===room)rack.add(points);
      points.visible=n>0;
      geometry.setDrawRange(0,n?n*perSite:1);
    },
    dispose(){points.removeFromParent();geometry.dispose();material.dispose();},
  };
}
