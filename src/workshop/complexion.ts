import { DataTexture, TextureLoader, Vector2, type Texture, CanvasTexture, RepeatWrapping, Float32BufferAttribute, MathUtils, ShaderChunk, type Mesh, type MeshStandardMaterial } from 'three';

const neutral=new DataTexture(new Uint8Array([128,128,128,255]),1,1);
neutral.needsUpdate=true;
let regional:Texture=neutral;
export async function loadComplexions(){
  try{
    regional=await new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}media/complexions.webp`);
    regional.flipY=false;
    regional.anisotropy=4;
  }catch{
    // Keep all six full rigs if an optional colour plate is unavailable.
    regional=neutral;
  }
}

// A 3 cm patch of microrelief. Mip filtering integrates distant pores into the skin tone.
let grain:CanvasTexture;
function poreMap(){
  if(grain)return grain;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  let seed=842;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  ctx.fillStyle='#989898';ctx.fillRect(0,0,256,256);
  for(let i=0;i<2300;i++){
    const x=rand()*256,y=rand()*256,r=.6+rand()**2*2.55;
    const shade=ctx.createRadialGradient(x,y,0,x,y,r);
    shade.addColorStop(0,'#171717');shade.addColorStop(.34,'#555555');
    shade.addColorStop(.67,'#bbbbbb');shade.addColorStop(1,'#99999900');
    ctx.fillStyle=shade;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  grain=new CanvasTexture(canvas);
  grain.wrapS=grain.wrapT=RepeatWrapping;
  grain.anisotropy=4;
  return grain;
}

// Masks are evaluated on the neutral mesh so they follow expression and skinning.
export function complexion(mesh:Mesh,role:number){
  const material=mesh.material as MeshStandardMaterial;
  const {landmark:p,skinCoords}=mesh.geometry.attributes, mask=new Float32Array(p.count*4);
  // Paint the skin directly on the neutral anatomical landmarks. The
  // source atlas has an injured eye and cheek in both albedo and normal.
  // Never sample it, including distant mips, closed lids and side views.
  material.map=null;
  material.normalMap=null;
  material.vertexColors=true;
  const tint=new Float32Array(p.count*3);
  const smooth=MathUtils.smoothstep;
  const bell=(n:number)=>Math.exp(-n*n);
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)), y=p.getY(i), z=p.getZ(i);
    const front=MathUtils.smoothstep(z,.07,.13);
    const ear=MathUtils.smoothstep(x,.069,.083)*bell((y-1.646)/.042)*bell((z-.04)/.054);
    const nose=bell(x/.017)*bell((y-1.609)/.024)*front;
    const cheek=bell((x-.047)/.028)*bell((y-1.623)/.024)*front;
    const lid=bell((x-.032)/.022)*bell((y-1.658)/.013)*front;
    const u=x*1000,v=(y-1.659)*1000;
    // Narrow vermilion border, paired peaks, shadow below the lower lip.
    const mouth=smooth(z,.122,.151)*(1-smooth(u,20,28));
    const mid=v+96.6-.0026*u*u;
    const fullness=(1-.8*(u/30)**2)*(role===2?1.14:role===1?.79:.97);
    const line=mid-.52*bell((u-8)/5.5)+.22*bell(u/5);
    const lip=mouth*smooth(line,-11*fullness-2.8,-8*fullness)*(1-smooth(line,7*fullness,10*fullness+1.6));
    const split=bell(line/1.22)*mouth;
    const top=lip*smooth(line,-.6,4.2);
    const nostril=bell((u-9.85)/4.3)*bell((v+(role===2?53:56.2))/3.42)
      *smooth(z,.139,.152)*(1-smooth(z,role===2?.165:.160,role===2?.171:.167));
    const temple=bell((u-68)/21)*bell((v-8)/39)*smooth(z,.042,.1);
    const jaw=smooth(z,.043,.115)*(1-smooth(v,-151+.66*u,-106+.51*u));
    const stubble=jaw*(role===2||role===7?0:role===4?.18:.12);
    const pad=bell((u-34)/21)*bell((v+12)/12)*front;
    const cavity=skinCoords.getZ(i);
    const shade=(1-.68*cavity)*(1-.095*temple-.035*lid+.052*pad)*(1-.55*split-.74*nostril)*(1-.14*top);
    const warmth=.061*cheek+.17*ear+.046*nose+.048*lid;
    tint.set([shade*(1+.58*warmth-.081*lip-stubble),
      shade*(1-.82*warmth-(role===2?.385:.306)*lip-.71*stubble),shade*(1-.79*warmth-(role===2?.166:.131)*lip-.35*stubble)],3*i);
    mask.set([ear+.55*nose+.21*lid,.51*nose+.7*cheek+.38*lid+.64*ear,front*bell((y-1.636)/.127),bell((x-.032)/.032)*bell((y-1.657)/.023)*front],i*4);
  }
  mesh.geometry.setAttribute('dermalMask',new Float32BufferAttribute(mask,4));
  material.roughness=.62;
  mesh.geometry.setAttribute('color',new Float32BufferAttribute(tint,3));
  const age=role===1?1:role===9?.72:role===2?.24:.47;
  material.customProgramCacheKey=()=> 'workshop-skin-11';
  material.onBeforeCompile=shader=>{
    shader.uniforms.pores={value:poreMap()};
    const slot=[1,2,4,5,7,9].indexOf(role);
    shader.uniforms.skinRegions={value:regional};
    shader.uniforms.region={value:new Vector2(slot%3,Math.floor(slot/3))};
    shader.uniforms.silver={value:role===1?1:0};
    shader.uniforms.bearded={value:role===1||role===9?1:0};
    shader.uniforms.age={value:age};
    shader.uniforms.clean={value:role===2?1:0};
    shader.vertexShader='attribute vec3 landmark, skinCoords; attribute vec4 dermalMask; varying vec3 vRegion; varying vec4 vSkin; varying vec3 vBind; varying vec2 vLid;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vSkin=dermalMask; vBind=landmark; vRegion=skinCoords;')
      .replace('#include <morphtarget_vertex>',`#include <morphtarget_vertex>
        vLid=vec2(1000.*(transformed.y-1.659),morphTargetInfluences[0]);`);
    // Warm diffuse wrap at the terminator and backlighting through thin features.
    const lights=ShaderChunk.lights_fragment_begin.replace(/RE_Direct\( directLight,.*?;/g,call=>call+`
      {
        float nl=dot(geometryNormal,directLight.direction);
        vec3 width=vec3(.48,.29,.17);
        vec3 soft=max(vec3(0.),(nl+width)/(1.+width))-max(0.,nl);
        float back=pow(max(0.,dot(-directLight.direction,geometryViewDir)),2.)*max(0.,.23-nl);
        float thin=clamp(vSkin.x,0.,1.);
        vec3 scatter=vec3(1.,.61,.39)*soft*(.13+.25*vSkin.y+.17*vSkin.z)
          +vec3(1.,.28,.09)*back*thin*exp(-2.6*(1.-thin));
        reflectedLight.directDiffuse+=RECIPROCAL_PI*directLight.color*material.diffuseColor*scatter;
      }`);
    shader.fragmentShader=`
      uniform sampler2D pores, skinRegions;
      uniform vec2 region;
      varying vec3 vRegion;
      uniform float age, silver, bearded, clean;
      float furrow(float d,float w){return exp(-d*d/(w*w));}
      varying vec4 vSkin; varying vec3 vBind; varying vec2 vLid;\n`+shader.fragmentShader
      .replace('#include <lights_fragment_begin>',lights)
      // Values above one in the linear half-float target identify skin for
      // short-range diffusion. Opaque output to an 8-bit target clamps to one.
      .replace('#include <opaque_fragment>',`#include <opaque_fragment>
        // Light cannot reach the interior of a closed mouth. Suppress
        // reflected light too, including a bright grazing specular line.
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.014,.0038,.0029),occluded);
        gl_FragColor.a=1.+vSkin.z*(1.-.85*roots)*(1.-.72*beard)*(1.-.95*lash);
      `)
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 patchUV=vec2(vBind.x+sign(vBind.x)*.42*max(.0,.14-vBind.z),vBind.y)/.031;
        float pits=(texture2D(pores,patchUV).r-.596)*vSkin.z;
        float x=abs(vBind.x)*1000., y=(vBind.y-1.659)*1000.;
        vec2 tile=(2048.*vRegion.xy-vec2(1472.,674.))/vec2(576.,768.);
        vec2 texel=clamp(tile,.006,.994);
        float edge=min(min(tile.x,tile.y),min(1.-tile.x,1.-tile.y));
        vec3 pigmentDelta=texture2D(skinRegions,(texel+region)/vec2(3.,2.)).rgb-vec3(128./255.);
        float lipMargin=furrow(y+96.66-.0024*x*x,1.56)*(1.-smoothstep(20.,27.,x))*smoothstep(.132,.156,vBind.z);
        float interior=smoothstep(.55,.89,vRegion.z)*(1.-smoothstep(-33.,-10.,y));
        float insideNose=furrow(x-9.6,4.2)*furrow(y+55.1,4.6)*(1.-smoothstep(.162,.168,vBind.z))
          *smoothstep(.145,.156,vBind.z);
        interior=max(interior,.78*insideNose);
        float occluded=max(interior,lipMargin*(.12+.78*smoothstep(.3,.57,vRegion.z)));
        float eyeSocket=furrow(x-32.,24.)*furrow(y,14.);
        float rim=furrow(x,27.)*furrow(y+97.,16.);
        float coverage=smoothstep(.008,.066,edge)*(1.-.91*eyeSocket)*(1.-.56*rim)
          *(1.-smoothstep(38.,78.,y))*(1.-interior);
        float relief=dot(pigmentDelta,vec3(.35,.52,.13))*coverage;
        diffuseColor.rgb*=max(vec3(.48),1.+pigmentDelta*coverage*vec3(1.76,1.94,2.08));
        float grainDrift=.31*sin(x*1.13+y*.57)+.43*sin(x*.48+vBind.x*37.);
        float d=x-44., line=y+.14*d+grainDrift;
        float crow=(furrow(line-3.-.24*d,.58)+furrow(line+1.,.68)+furrow(line+4.+.28*d,.51))
          *smoothstep(0.,8.,d)*(1.-smoothstep(12.,23.,d));
        float pouch=y+11.-.018*(x-32.)*(x-32.)+grainDrift;
        float bags=(furrow(pouch,.95)+.55*furrow(pouch+3.,.67))*furrow(x-33.,14.);
        float brow=y-36.+.0038*x*x+grainDrift+.68*sin(x*.19);
        float forehead=(furrow(brow,.82)+.61*furrow(brow-5.,.57)+.38*furrow(brow+5.,.63))*furrow(x,35.);
        float smile=furrow(x-17.+.32*(y+60.)+.002*(y+70.)*(y+70.)+.44*grainDrift,1.23)*furrow(y+78.,22.);
        float detail=1.-smoothstep(.8,3.6,fwidth(y));
        float plane=smoothstep(.091,.137,vBind.z);
        float cheekbone=furrow(x-47.,19.)*furrow(y+26.+.22*(x-42.),13.)*plane;
        float hollow=furrow(x-48.,18.)*furrow(y+59.,21.)*plane;
        float glabella=furrow(x-4.+.09*(y-22.),1.15)*furrow(y-20.,10.)*plane;
        float lowerLip=furrow(x,20.)*furrow(y+105.,4.5)*plane;
        float whiskerShadow=furrow(y+104.,32.)*plane*(1.-furrow(x,22.));
        diffuseColor.rgb*=1.+.097*cheekbone-.116*hollow-.174*lowerLip;
        diffuseColor.rgb*=vec3(1.)-vec3(.21,.14,.095)*whiskerShadow*age;
        diffuseColor.rgb*=1.-.066*glabella*detail;
        float crease=(.49*crow+.19*bags+.63*forehead+.75*smile)*age*vSkin.z*detail;
        diffuseColor.rgb*=clamp(1.+pits*.49-crease*.32,.53,1.14);
        diffuseColor.rgb*=vec3(1.+.04*vSkin.y,1.-.057*vSkin.y,1.-.044*vSkin.y);
        diffuseColor.rgb+=vec3(.026,.011,.007)*vSkin.w*(1.-smoothstep(.06,.35,diffuseColor.r));
        // A rim on the moving skin. Using the undeformed UV alone would
        // collapse the lashes to a subpixel sliver at the blink apex.
        float dxLid=x-32.;
        float corner=1.-smoothstep(10.,16.,abs(dxLid));
        float sweep=5.08-.029*dxLid*dxLid+.035*dxLid;
        float lineY=-1.92+.014*dxLid*dxLid+.045*dxLid;
        float upper=mix(sweep,lineY,vLid.y);
        float lower=mix(-4.7+.019*dxLid*dxLid,lineY,vLid.y);
        float fringe=plane*corner*(1.-smoothstep(1.47,6.1,fwidth(vLid.x)));
        float lash=furrow(vLid.x-upper-.42,1.12)*fringe;
        float fold=furrow(vLid.x-upper-3.92-.092*dxLid,1.02)*fringe;
        float tear=furrow(vLid.x-lower+.12,.62)*fringe*(1.-vLid.y);
        float archPad=furrow(vLid.x-upper-2.19,1.45)*fringe;
        diffuseColor.rgb*=1.-.26*fold+.057*archPad;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.033,.014,.009),.64*lash);
        diffuseColor.rgb+=vec3(.076,.036,.027)*tear;
        // Small sun spots and irregular capillaries break up broad highlights.
        float flush=texture2D(pores,patchUV*.43+vec2(.21,.68)).r-.58;
        float freckles=smoothstep(.18,.39,-flush)*vSkin.y;
        diffuseColor.rgb*=vec3(1.,.985,.968)+vec3(.054,-.13,-.18)*flush*vSkin.y;
        diffuseColor.rgb*=1.-.24*freckles;
        float lipMask=furrow(x,25.)*furrow(y+96.,10.)*smoothstep(.135,.159,vBind.z);
        float stubbleArea=smoothstep(.064,.142,vBind.z)*(1.-smoothstep(-133.,-97.,y-.54*x))*(1.-lipMask);
        float follicles=smoothstep(.23,.372,.58-texture2D(pores,patchUV*1.21+vec2(.31,.09)).r);
        diffuseColor.rgb*=1.-(1.-clean)*stubbleArea*follicles*(.34+.23*age)*detail;
        diffuseColor.rgb*=vec3(1.+.032*lipMask,1.-.116*lipMask,1.-.056*lipMask);
        diffuseColor.rgb+=vec3(.042,.017,.009)*vSkin.z*(1.-smoothstep(.015,.11,diffuseColor.r));
        // Pigment below the combed fibres, fading through short growth into bare skin.
        float z=vBind.z*1000.;
        float follicle=texture2D(pores,vec2(vBind.x+.32*vBind.z,vBind.y)*19.).r;
        float nape=smoothstep(-72.,-21.,y+8.*sin(x*.38)+17.*follicle)
          *(1.-smoothstep(-2.,45.,z-.42*max(y,0.)));
        float temple=smoothstep(58.,74.,x)*smoothstep(-35.,14.,y)
          *(1.-smoothstep(70.,101.,z))*smoothstep(49.,73.,z);
        float arch=17.8+.06*(x-21.)-.0074*(x-33.)*(x-33.)+.52*sign(vBind.x);
        float eyebrow=furrow(y-arch,4.15-.04*x)*smoothstep(8.,16.,x)*(1.-smoothstep(41.,55.,x))*plane;
        float coverageSide=smoothstep(-4.,52.,y-.36*(z-60.))*(1.-smoothstep(41.,98.,z));
        float roots=max(.86*nape,max(.33*temple,.75*coverageSide));
        vec3 pigment=mix(vec3(.021,.011,.009),vec3(.14,.121,.108),silver);
        diffuseColor.rgb=mix(diffuseColor.rgb,pigment*(.55+.77*follicle),roots*.987);
        diffuseColor.rgb=mix(diffuseColor.rgb,pigment*(.84+.73*follicle),.59*eyebrow);
        float boundary=-119.+.91*x+.37*max(0.,120.-z)+3.*sin(.27*x)+2.*sin(.53*z);
        float beard=bearded*smoothstep(58.,84.,z)*smoothstep(-155.,-131.,y)
          *(1.-smoothstep(-11.,22.,y-boundary+16.*(follicle-.5)));
        diffuseColor.rgb=mix(diffuseColor.rgb,pigment*(.47+follicle),beard*(.82-.24*follicle));`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.048*vSkin.z-.11*vSkin.x+.008*vSkin.y-.23*pits+.1*crease-.078*lipMask-.26*tear-.43*relief+.31*lipMargin,.24,.85);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        float striae=furrow(x,23.)*furrow(y+99.,8.)*plane
          *sin(3.13*x+.31*y+1.53*sin(x*1.63))*detail;
        float heightMM=.19*pits-.175*crease+.63*relief-.045*striae;
        vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
        vec3 u=cross(dy,normal), v=cross(normal,dx);
        float det=dot(dx,u);
        normal=normalize(normal-sign(det)*.001*(dFdx(heightMM)*u+dFdy(heightMM)*v)/max(abs(det),1.e-10));`);
  };
}
