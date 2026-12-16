import { type MeshStandardMaterial } from 'three';
import { builds } from './build';

// Work on the unposed pattern in millimetres. The welts, centre overlap,
// darts and waxed thread follow the actual cloth, including on a bent back.
export function finishCoat(material:MeshStandardMaterial,id:keyof typeof builds){
  const fit=builds[id];
  material.customProgramCacheKey=()=> 'tailored-wool-2';
  material.onBeforeCompile=s=>{
    s.uniforms.cutSize={value:[fit.waist,fit.yoke,id]};
    s.vertexShader='varying vec3 vPanel; varying float vWarp;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vPanel=position*1000.; vWarp=uv.x;');
    s.fragmentShader=`
      varying vec3 vPanel;
      varying float vWarp;
      uniform vec3 cutSize;
      float ridge(float x,float width){return exp(-x*x/(width*width));}
    `+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float h=vPanel.y-1100.;
      float width=mix(cutSize.x,cutSize.y,smoothstep(-17.,286.,h));
      float x=vPanel.x/width, a=abs(x), z=vPanel.z;
      float id=cutSize.z;
      float front=smoothstep(19.,92.,z);
      float back=1.-smoothstep(-83.,-23.,z);
      float span=max(fwidth(h),fwidth(x));
      float medium=1.-smoothstep(4.,17.,span);
      float fine=1.-smoothstep(.9,3.6,span);
      float overlap=x-9.-3.1*sin(vPanel.y*.018+id);
      float dart=a-80.-.0012*(h-70.)*(h-70.);
      float yoke=h-318.+.23*a;
      float placket=front*ridge(overlap,2.4);
      float seam=placket+back*(ridge(x,2.)+ridge(yoke,2.5))
        +ridge(dart,2.6)*smoothstep(-12.,55.,h)*(1.-smoothstep(170.,225.,h));
      float stitch=front*ridge(overlap-5.,.97)+back*ridge(yoke-4.1,.94);
      float thread=stitch*(.55+.45*cos(h*1.26+.93*x));
      float grime=smoothstep(99.,185.,a)*(1.-smoothstep(66.,154.,h));
      float nap=.5+.29*sin(.102*x+.035*h)*sin(.062*z-.057*h)+.21*cos(.18*h-.12*z);
      float rub=ridge(h-328.+.19*a,26.)*smoothstep(68.,148.,a)+
        .56*ridge(a-127.,27.)*ridge(h+48.,61.)+.67*ridge(h-8.,26.);
      float shade=.29*seam+.24*grime*nap;
      diffuseColor.rgb*=1.-clamp(shade,0.,.61);
      diffuseColor.rgb+=vec3(.024,.017,.011)*rub*(.19+smoothstep(.24,.83,nap));
      diffuseColor.rgb+=vec3(.143,.094,.05)*fine*thread;
      if(id==2. || id==7.){
        // The warp wraps the whole waistcoat. Equal spacing in world X
        // would open into broad arcs over the ribs and under each arm.
        float run=vWarp*(id==7.?49.:40.);
        float detail=1.-smoothstep(.24,.77,fwidth(run));
        float stripe=1.-smoothstep(.037,.155,abs(fract(run)-.5));
        float hairline=1.-smoothstep(.008,.066,abs(fract(run)-.27));
        diffuseColor.rgb+=vec3(.017,.0105,.005)*detail*(stripe+.44*hairline);
        diffuseColor.rgb*=1.-.26*placket;
      }
      float relief=-1.24*medium*seam+fine*.52*thread;
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec3 du=cross(dy,normal),dv=cross(normal,dx);
        float det=dot(dx,du);
        normal=normalize(normal-sign(det)*.001*(dFdx(relief)*du+dFdy(relief)*dv)/max(abs(det),1.e-10));
      `).replace('#include <opaque_fragment>',`
        float fuzz=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight+=.24*fuzz*sqrt(max(outgoingLight,vec3(0.)))*diffuseColor.rgb;
        #include <opaque_fragment>`);
  };
}
