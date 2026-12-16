import { burnish } from './gear-finish';
import { Color, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, Vector3, CanvasTexture, DataTexture, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Object3D } from 'three';

// One tile for the whole room. The same machining marks drive colour,
// reflection width and normal displacement, including in the GLB snapshot.
function millFinish(lite:boolean,turned=false){
  const size=lite?512:turned?1536:1024,scale=size/512;
  let seed=60357;
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  function layer(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    return canvas.getContext('2d')!;
  }
  const grain=layer();
  grain.fillStyle='#999';
  grain.fillRect(0,0,size,size);
  // Periodic oxidation fields, from finger-wide blooms to pinholes.
  for(const [count,radius] of [[63,97],[380,24],[2100,6]]){
    for(let i=0;i<count;i++){
      const x=random()*size,y=random()*size,r=scale*radius*(.21+.79*random());
      const tone=random()>.41?'#08080865':'#ffffff74';
      for(const dx of [-size,0,size])for(const dy of [-size,0,size]){
        const a=x+dx,b=y+dy;
        if(a+r<0||a-r>size||b+r<0||b-r>size)continue;
        const spot=grain.createRadialGradient(a,b,0,a,b,r);
        spot.addColorStop(0,tone);spot.addColorStop(1,'#88888800');
        grain.fillStyle=spot;
        grain.fillRect(a-r,b-r,r*2,r*2);
      }
    }
  }
  for(let i=0;i<1820*scale;i++){
    const x=random()*size,y=random()*size;
    const reach=scale*(2+random()**4*85);
    const slope=(random()-.5)*(i%6?.08:1.8);
    grain.lineWidth=.38+random()**4*1.24;
    grain.strokeStyle=i%3?'#ffffff55':'#00000077';
    for(const dx of [0,-size])for(const dy of [0,slope<0?size:-size]){
      grain.beginPath();grain.moveTo(x+dx,y+dy);
      grain.quadraticCurveTo(x+dx+.53*reach,y+dy+slope*reach*.3,x+dx+reach,y+dy+slope*reach);
      grain.stroke();
    }
  }
  if(turned){
    // The grooves are in the texture rather than decal planes. They
    // filter down with the normal map instead of sparkling in motion.
    grain.translate(size*.5,size*.5);
    const pitch=size/2.35;
    for(let i=0;i<162;i++){
      const r=pitch*(.172+i*.0057);
      const start=random()*Math.PI*2;
      grain.strokeStyle=i%3?'#3e2e2687':'#f3efe0ad';
      grain.lineWidth=.54+random()*.72;
      grain.beginPath();
      grain.arc(0,0,r,start,start+Math.PI*(.73+1.24*random()));
      grain.stroke();
    }
    for(const radius of [.345,.357,.716,.737,.793]){
      for(const [d,weight,ink] of [[0,2.4,'#1c1c1ce8'],[1.65,.91,'#ffffffed']] as const){
        grain.strokeStyle=ink;
        grain.lineWidth=weight;
        grain.beginPath();
        grain.arc(0,0,pitch*radius+d,0,Math.PI*2);
        grain.stroke();
      }
    }
    for(let i=0;i<120;i++){
      grain.fillStyle=i%5?'#302e2e9b':'#161414de';
      grain.fillRect(-.85,pitch*.798,i%5?1.17:2.4,i%5?4.8:9.6);
      grain.rotate(Math.PI/60);
    }
  }
  const field=grain.getImageData(0,0,size,size).data;
  const colour=layer(),normal=layer();
  const c=colour.createImageData(size,size),g=colour.createImageData(size,size),n=normal.createImageData(size,size);
  const row=4*size;
  const linear=Uint8Array.from({length:256},(_,x)=>Math.round(255*new Color().setRGB(x/255,0,0,SRGBColorSpace).r));
  const rgb=c.data,glosses=g.data,normals=n.data;
  for(let y=0;y<size;y++){
    const brush=7*(random()-.5);
    const up=(y?y-1:size-1)*row,down=(y+1===size?0:y+1)*row;
    for(let x=0;x<size;x++){
      const k=y*row+4*x,f=field[k]/255,pore=Math.max(0,.39-f);
      const v=(turned?180+108*f-195*pore:201+83*f-130*pore)+brush+12*(random()-.5);
      rgb[k]=v-47*pore;rgb[k+1]=v;rgb[k+2]=v+24*pore;rgb[k+3]=255;
      const gloss=249-128*f+116*pore+brush;
      const q=(size-y-1)*row+4*x;
      glosses[q]=field[k];glosses[q+1]=gloss;
      glosses[q+2]=field[4*((x+91)%size)*size+4*((y+71)%size)];glosses[q+3]=linear[rgb[k+1]];
      const dx=(field[x?k-4:k+row-4]/255-field[x+1<size?k+4:k+4-row]/255)*.78;
      const dy=(field[up+4*x]/255-field[down+4*x]/255)*.78;
      const r=127.5/Math.sqrt(1+dx*dx+dy*dy);
      normals[k]=127.5+r*dx;normals[k+1]=127.5+r*dy;normals[k+2]=127.5+r;normals[k+3]=255;
    }
  }
  function tile(ctx:CanvasRenderingContext2D,pixels:ImageData){
    ctx.putImageData(pixels,0,0);
    const map=new CanvasTexture(ctx.canvas);
    map.wrapS=map.wrapT=RepeatWrapping;map.anisotropy=8;
    return map;
  }
  const map=tile(colour,c);
  map.colorSpace=SRGBColorSpace;
  // Linear colour in A shares the roughness sample on WebGL. Keep the
  // regular albedo alongside it for the offline baker and glTF exports.
  const roughnessMap=new DataTexture(new Uint8Array(g.data.buffer),size,size);
  roughnessMap.magFilter=LinearFilter;
  roughnessMap.minFilter=LinearMipmapLinearFilter;
  roughnessMap.wrapS=roughnessMap.wrapT=RepeatWrapping;
  roughnessMap.anisotropy=8;
  roughnessMap.generateMipmaps=roughnessMap.needsUpdate=true;
  roughnessMap.userData.packedAlbedo='mill';
  return {map,roughnessMap,normalMap:tile(normal,n)};
}

// The edge metal is the reflective substrate under oxide or paint. Values
// below are linear RGB, not display colours. Keep the colour of the original
// stock in the tarnish; expose the substrate on convex, rubbed surfaces.
const metals={
  brass:  {bare:[.86,.624,.289],oxide:[.033,.096,.072],clean:.47,film:.52},
  bronze: {bare:[.76,.449,.204],oxide:[.024,.088,.079],clean:.36,film:.72},
  copper: {bare:[.914,.408,.234],oxide:[.026,.184,.146],clean:.38,film:1.1},
  steel:  {bare:[.531,.562,.59],oxide:[.112,.039,.012],clean:.41,film:.47},
  iron:   {bare:[.283,.308,.311],oxide:[.080,.034,.015],clean:.12,film:.72},
  enamel: {bare:[.412,.444,.452],oxide:[.108,.053,.022],clean:0,film:.48},
};
type Alloy=keyof typeof metals;
function alloyOf(m:MeshStandardMaterial):Alloy {
  if(m.userData.alloy in metals)return m.userData.alloy;
  const {r,g,b}=m.color;
  if(Math.max(r,g,b)<.039)return 'iron';
  if(g>r*1.12||b>r*1.25||r>4*g&&b>g)return 'enamel';
  if(r>g*2.68&&b<g*.79)return 'copper';
  if(r>b*1.4&&r>g*1.14)return m.roughness>.49?'bronze':'brass';
  return 'steel';
}

function layered(source:MeshStandardMaterial) {
  const material=new MeshPhysicalMaterial();
  const defines=material.defines;
  // Copy only the common standard fields. Physical-only properties such
  // as the coat's normal scale don't exist on a MeshStandardMaterial.
  MeshStandardMaterial.prototype.copy.call(material,source);
  material.defines=defines;
  return material;
}

function finishAlloy(material:MeshStandardMaterial,alloy:Alloy,cut:boolean){
  const recipe=metals[alloy];
  const painted=alloy==='enamel';
  const iron=alloy==='iron';
  const exposed=cut?.82:recipe.clean;
  material.color.lerp(new Color().fromArray(recipe.bare),exposed);
  material.metalness=painted?.035:iron?.73:cut?.963:.917;
  material.roughness=painted?.61:iron?.759:cut?.358:Math.min(.831,.14+material.roughness*.89);
  material.name=material.name||'Workshop · '+alloy;
  if(material instanceof MeshPhysicalMaterial){
    if(painted){material.clearcoat=.43;material.clearcoatRoughness=.29;}
    if(cut)material.anisotropy=.394;
  }
  material.customProgramCacheKey=()=> 'rolled-stock-5';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      undercoat:{value:new Color().fromArray(recipe.bare)},
      corrosion:{value:new Color().fromArray(recipe.oxide)},
      // Castings are pitted. A lathe face keeps fine parallel striations
      // even when touched, and paint flakes first around a shoulder.
      stockKind:{value:new Vector3(painted?1:0,cut?1:0,cut?.12:recipe.film)},
    });
    shader.vertexShader='varying vec3 vStock;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vStock=position;');
    shader.fragmentShader=`
      varying vec3 vStock;
      uniform vec3 undercoat,corrosion,stockKind;
    `+shader.fragmentShader
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 site=vec2(vStock.x+.614*vStock.z,vStock.y+.781*vStock.z);
        vec3 oxideField=texture2D(roughnessMap,site*.637+vec2(.39,.053)).rgb;
        vec3 pores=texture2D(roughnessMap,site*2.78+oxideField.r*.074).rgb;
        // Signed curvature from the smooth geometric normal. Measure it
        // before the detail normal so pitting never polishes itself.
        vec3 normalStock=normalize(vNormal);
        vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
        float footprint=max(dot(dx,dx)+dot(dy,dy),1.e-10);
        float curvature=(dot(dx,dFdx(normalStock))+dot(dy,dFdy(normalStock)))/footprint;
        float convex=smoothstep(7.,58.,curvature);
        float cavity=smoothstep(6.,42.,-curvature);
        float top=(normalStock*mat3(viewMatrix)).y;
        float painted=stockKind.x,tooling=stockKind.y;
        float detailWeight=1.-smoothstep(.003,.021,sqrt(footprint));
        float chip=smoothstep(.44,.755,.73*pores.r+.27*oxideField.b);
        float polish=convex*(.32+.68*chip);
        float stain=.59*oxideField.g+.27*pores.g+.14*oxideField.r;
        float patina=smoothstep(.684,.846,stain+.121*cavity)*stockKind.z*(1.-.84*polish);
        float dust=smoothstep(.34,.90,top)*smoothstep(.28,.74,oxideField.b)*(.14+.20*cavity)*(1.-tooling);
        float grease=smoothstep(.46,.87,pores.r)*(.25+.66*cavity+.074*tooling);
        // Exposed substrate needs a local chip in the enamel. A convex,
        // untouched painted edge still carries the coloured top coat.
        float nick=smoothstep(.42,.79,chip+.19*oxideField.r);
        float exposed=polish*mix(.58,.97*nick,painted);
        diffuseColor.rgb=mix(diffuseColor.rgb,undercoat,exposed);
        diffuseColor.rgb=mix(diffuseColor.rgb,corrosion,min(1.,.86*patina));
        diffuseColor.rgb*=1.-.31*cavity-.19*grease;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.19,.127),dust*.54);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float cut=sin(vMapUv.y*3421.+pores.r*1.71)*(1.-smoothstep(.00039,.00156,fwidth(vMapUv.y)));
        roughnessFactor=clamp(roughnessFactor+.284*patina+.33*dust+.096*cavity
          -.118*polish-.084*grease+.051*tooling*cut*detailWeight
          +.036*(1.-detailWeight),.192,.957);`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=mix(metalnessFactor,.986,exposed);
        metalnessFactor*=1.-min(.972,patina*.824+dust+.17*grease);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 detail=texture2D(normalMap,site*vec2(6.2,4.3)).rg*2.-1.;
        float grain=detailWeight*(.104+.195*patina+.061*tooling)*(1.-.46*polish);
        normal=normalize(normal+grain*(tbn[0]*detail.x+tbn[1]*detail.y));`)
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat*=max(.03,1.-exposed-.85*patina-.9*dust);
          material.clearcoatRoughness+=.104*oxideField.g;
        #endif`)
      .replace('#include <opaque_fragment>',`#include <opaque_fragment>
        gl_FragColor.a=1.-metalnessFactor*(1.-smoothstep(.175,.614,material.roughness));`);
  };
}

// Material clones are scoped to the workshop. Lens text and the alternative
// archive use the unmodified stock. A rigid assembly still takes one draw.
export function dressMetal(room:Object3D,lite:boolean){
  const tile=millFinish(lite);
  const turned=lite?tile:millFinish(false,true);
  const finishes=new Map<MeshStandardMaterial,MeshStandardMaterial>();
  const gears=new Map<MeshStandardMaterial,MeshStandardMaterial>();
  room.traverse(node=>{
    if(!(node instanceof Mesh))return;
    const source=node.material;
    if(!(source instanceof MeshStandardMaterial) || source.transparent || source.userData.liveFinish ||
       (source.metalness<.39&&!source.userData.alloy)||source.emissive.getHex()!==0 ||
       source.vertexColors||!node.geometry.attributes.uv||source.flatShading)return;
    if(source.map && !(source.map instanceof DataTexture))return;
    const gear=node.geometry.userData.gear&&!lite;
    const cache=gear?gears:finishes;
    let worn=cache.get(source);
    if(!worn){
      const alloy=alloyOf(source);
      const cut=!!source.userData.machined;
      worn=!lite&&(gear||alloy==='enamel'||cut)?layered(source):source.clone();
      cache.set(source,worn);
      if(gear){
        Object.assign(worn,turned);
        burnish(worn as MeshPhysicalMaterial);
      }else{
        if(!source.map)Object.assign(worn,tile);
        worn.normalMap??=tile.normalMap;
        worn.roughnessMap??=tile.roughnessMap;
        worn.normalScale.setScalar(cut?.236:alloy==='iron'?.74:alloy==='enamel'?.48:.39);
        if(!lite)finishAlloy(worn,alloy,cut);
      }
    }
    node.material=worn;
  });
}
