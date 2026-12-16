import {
  DataTexture, Vector4, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping,
  type Data3DTexture, type Scene,
} from 'three';
import { towerCenter } from './views';
import type { Strike } from './wreckage';
import { isMachine } from './line-shaft';

// Pack the local scorch, the rising plume and two grades of dirt in one
// sampler. Each source leaves a narrow footprint, a broader ceiling stain
// and a streak on the wall in the direction the blast travelled.
function depositionMap(strikes:Strike[],field:Data3DTexture,outlet:typeof towerCenter){
  const size=128,span=28,scale=size/span;
  const texels=new Uint8Array(size*size*4);
  const {width:n,data}=field.image;
  const layer=Math.floor(Math.random()*n);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=4*(y*size+x);
    texels[i+2]=data![4*((layer*n+y%n)*n+x%n)];
    texels[i+3]=Math.random()*255;
  }
  function stain(x:number,z:number,r:number,intensity:number,channel:number){
    const cx=size*.5+x*scale-.5,cy=size*.5+z*scale-.5,radius=r*scale;
    const left=Math.max(0,Math.floor(cx-radius)),right=Math.min(size-1,cx+radius);
    const bottom=Math.max(0,Math.floor(cy-radius)),top=Math.min(size-1,cy+radius);
    for(let y=bottom;y<=top;y++)for(let x=left;x<=right;x++){
      const d=((x-cx)**2+(y-cy)**2)/(radius*radius);
      if(d>=1)continue;
      const k=4*(y*size+x)+channel;
      texels[k]+=Math.min(1,intensity*(1-d)**2)*(255-texels[k]);
    }
  }
  for(const {root,point,power,damage} of strikes){
    const x=point.x-towerCenter.x,z=point.z-towerCenter.z;
    const main=root.name==='central-engine',density=damage==='ash'?1.26:damage==='stripped'?.76:1;
    const reach=Math.hypot(x,z),wind=(Math.random()-.5)*.16;
    stain(x,z,main?4.7:1.25+.88*power,.73*density*power,0);
    stain(x+.48+wind,z-.32,main?9:2.21+.93*power,.56*density*power,1);
    if(main){
      // The selected outlet leaves a narrow streak on the ceiling.
      for(let i=1;i<=4;i++)stain(x+i*outlet.x*.47,z+i*(outlet.z-towerCenter.z)*.47,
        1.06+i*.34,.61/i,1);
      continue;
    }
    if(reach<.1)continue;
    const a=Math.atan2(x,z)+wind;
    const r=2.12+1.17*power;
    stain(12.25*Math.sin(a),12.25*Math.cos(a),r,(.27+.054*reach)*density*power,1);
  }
  const map=new DataTexture(texels,size,size);
  map.name='Residue · exposure and grain';
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

const coating=/* glsl */`
  uniform float depositAge,depositType,breakPattern;
  uniform sampler2D deposits;
  uniform vec3 depositOrigin;
  uniform vec4 journals[8];
  uniform int ignitions;
  // A narrow, irregular ring of hot metal at the oil seal. World space
  // keeps the contact under the flame as the shaft strains in its mount.
  void glowAtBearing(inout vec3 emission,vec3 p){
    for(int i=0;i<8;i++){
      if(i>=ignitions)break;
      vec3 q=p-journals[i].xyz;
      float r2=dot(q,q);
      if(r2>.093)continue;
      float heat=journals[i].w;
      float scale=.66+.46*heat;
      float edge=sqrt(r2)/scale+.013*sin(dot(q,vec3(142.,53.,97.)));
      float glow=heat*(1.-smoothstep(.035,.133,edge));
      emission+=vec3(.74,.015,.0007)*glow*glow;
      emission+=vec3(.94,.117,.004)*smoothstep(.81,.99,glow);
    }
  }
  varying vec3 vDepositSite;
  void settleDust(inout vec3 colour,inout float rough,inout float metal,inout vec3 emission,
                  vec3 p,vec3 n){
    float radius=length(p.xz);
    float roof=smoothstep(6.48,7.92,p.y);
    float wall=smoothstep(9.78,11.86,radius)*(1.-roof);
    bool mechanism=depositType==1.;
    bool windowPane=depositType==2.;
    // Patterns on castings turn with the parts. On the masonry they flow
    // up the wall across the separate frames, panes and overhead girders.
    vec2 site=mechanism?vDepositSite.xy+vDepositSite.z*vec2(.42,-.78):
      p.xz+p.y*vec2(.23,-.47);
    if(!mechanism&&wall>.01)site=vec2(atan(p.x,p.z)*12.732395+.14*p.y,p.y*.41);
    const mat2 coarse=mat2(.836,.548,-.548,.836);
    const mat2 turn=mat2(.421,-.907,.907,.421);
    vec2 uv=coarse*site*(mechanism?.67:.219);
    vec2 warp=vec2(texture2D(deposits,uv*.203).b,texture2D(deposits,turn*uv*.307+.39).b)-.5;
    vec2 plume=uv+.119*warp;
    float billow=texture2D(deposits,plume*.54+.23).b;
    vec2 finer=turn*plume*1.39+.09*billow;
    float grain=texture2D(deposits,finer).b;
    float grit=texture2D(deposits,coarse*finer*2.89+.19*warp.yx).b;
    float fleck=texture2D(deposits,finer*2.14+.07*warp).a;
    vec2 spot=texture2D(deposits,clamp(.5+(p.xz+warp*mix(.45,1.93,wall))/28.,.01,.99)).rg;
    float up=smoothstep(.32,.95,n.y);
    float face=max(0.,dot(n,normalize(vec3(.001,2.5,0.)-p)));
    float exposure=mechanism?.32+.54*spot.r+.12*face:
      .076+.36*spot.r+.19*spot.g+.38*wall*spot.g+.09*wall+
      roof*(.18+.45*spot.g)+.11*face;
    float sootTime=smoothstep(.21,1.65,depositAge-.05*radius-.42*roof);
    float ashTime=smoothstep(1.36,11.6,depositAge);
    float dirt=exposure+.41*warp.x+.47*(billow-.5)+.24*(grain-.5)+.12*(grit-.5);
    float burnt=smoothstep(.33,.85,dirt)*sootTime;
    float carbon=smoothstep(.53,.84,dirt);
    float drift=.42*(warp.y+.5)+.139*spot.r+.28*billow+.14*grain+.16*grit+.089*fleck;
    float ash=ashTime*up*(.039+.85*smoothstep(.51,.89,drift));
    vec3 scaleColour=mix(vec3(.101,.043,.017),vec3(.007,.005,.004),carbon);
    vec3 powder=mix(vec3(.046,.039,.032),vec3(.253,.228,.204),.37*grain+.28*grit+.35*fleck);
    float cover=burnt*(windowPane?.62:mechanism?.79:.89);
    colour=mix(colour,scaleColour,cover);
    colour=mix(colour,powder,.74*ash);
    emission*=mix(vec3(1.),vec3(.24,.16,.10),burnt);
    if(windowPane&&depositAge>.6){
      float panel=atan(p.x,p.z)*4.4563384;
      float seed=fract(sin(floor(panel)+breakPattern)*142.89);
      vec2 site=vec2((fract(panel)-.5)*2.761,p.y-5.57);
      site-=vec2(.84*sin(174.1*seed),.84*cos(49.68*seed));
      float spread=smoothstep(.59+.16*seed,.69+.16*seed,depositAge);
      float range=length(site);
      float a=atan(site.y,site.x)+.048*grain+.023*grit;
      float seam=abs(sin(4.5*a+seed*29.+.49*sin(2.*a+seed*6.)))*range;
      float lengthLimit=spread*(.44+.33*billow+.23*sin(3.*a))+.001;
      float split=(1.-smoothstep(.001,.023,seam))*(1.-smoothstep(.32*lengthLimit,lengthLimit,range));
      float broken=1.-smoothstep(.018,.068+grain*.16,range/max(.001,spread));
      float lit=smoothstep(.016,.096,dot(emission,vec3(.23,.57,.2)));
      float crack=lit*step(.39,seed)*max(split,broken);
      emission=mix(emission,vec3(.72,.91,1.12)*(.51+.57*fleck),crack);
      colour*=1.-.62*crack;
    }
    float matte=max(cover,ash);
    rough=mix(rough,.96,matte);
    metal*=1.-.98*matte;
  }
`;

export function prepareResidue(room:Scene){
  const journals={value:Array.from({length:8},()=>new Vector4())},ignitions={value:0};
  const age={value:-1},breakPattern={value:Math.random()*9.},map={value:null as DataTexture|null};
  const originals=new Map<Mesh,MeshStandardMaterial>();
  const finishes=[0,1,2,3].map(()=>new Map<MeshStandardMaterial,MeshStandardMaterial>());
  for(const root of room.children){
    const hardware=isMachine(root)||root.name==='Optics stand';
    const ground=root.name.startsWith('Dressed slate · landing');
    const glass=root.name==='Leaded clerestory';
    if(!hardware&&!glass&&!ground&&!/^(Hall · |Clerestory · |Gallery brass|Lancet windows|Pattern stores and steam manifold|Gallery · master trip)/.test(root.name))continue;
    const type=ground?3:glass?2:hardware?1:0;
    const cache=finishes[type];
    root.traverse(node=>{
      if(!(node instanceof Mesh))return;
      const source=node.material;
      if(!(source instanceof MeshStandardMaterial)||source.transparent||
        (!glass&&source.emissive.getHex()!==0))return;
      let finish=cache.get(source);
      if(!finish){
        finish=source.clone();
        finish.userData.residue=['hall','iron','glass','ground'][type];
        const key=source.customProgramCacheKey()+'-residue-2';
        finish.customProgramCacheKey=()=>key;
        finish.onBeforeCompile=function(shader,renderer){
          source.onBeforeCompile.call(this,shader,renderer);
          Object.assign(shader.uniforms,{depositAge:age,deposits:map,journals,ignitions,breakPattern,depositType:{value:type},
            depositOrigin:{value:towerCenter}});
          shader.vertexShader='varying vec3 vDepositSite;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\n vDepositSite=position;');
          shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+coating)
            .replace('#include <lights_physical_fragment>',`
              if(ignitions>0&&depositType==1.&&depositAge<0.)
                glowAtBearing(totalEmissiveRadiance,cameraPosition-vViewPosition*mat3(viewMatrix));
              if(depositAge>0.&&depositType!=3.)settleDust(diffuseColor.rgb,roughnessFactor,metalnessFactor,totalEmissiveRadiance,
                cameraPosition-depositOrigin-vViewPosition*mat3(viewMatrix),normal*mat3(viewMatrix));
              #include <lights_physical_fragment>`)
            .replace('#include <lights_fragment_maps>',`
              #if defined(RE_Direct)
                if(depositAge>0.&&ignitions>0){
                  for(int i=0;i<8;i++){
                    if(i>=ignitions)break;
                    vec3 d=(viewMatrix*vec4(journals[i].xyz,1.)).xyz-geometryPosition;
                    float d2=dot(d,d);
                    if(d2>5.76||dot(geometryNormal,d)<=0.)continue;
                    float reach=1.-d2/5.76;
                    directLight.direction=d*inversesqrt(max(.0001,d2));
                    directLight.color=vec3(1.,.249,.046)*journals[i].w*reach*reach/(.176+d2);
                    directLight.visible=true;
                    RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
                  }
                }
              #endif
              #include <lights_fragment_maps>`);
        };
        cache.set(source,finish);
      }
      originals.set(node,source);
      node.material=finish;
    });
  }
  return {
    clearHeat(){ignitions.value=0;},
    heat(p:typeof towerCenter,power:number){
      if(power<=0||ignitions.value>=journals.value.length)return;
      journals.value[ignitions.value++].set(p.x,p.y,p.z,power);
    },
    illuminate(p:typeof towerCenter,power:number){
      if(power<=.001||ignitions.value>=journals.value.length)return;
      journals.value[ignitions.value++].set(p.x,p.y+.17,p.z,2.43*power);
    },
    start(strikes:Strike[],field:Data3DTexture,outlet:typeof towerCenter){map.value=depositionMap(strikes,field,outlet);},
    tick(time:number){age.value=Math.min(time,12);},
    dispose(){
      for(const [node,material] of originals)node.material=material;
      for(const cache of finishes)for(const finish of cache.values())finish.dispose();
      map.value?.dispose();
    },
  };
}
