import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, RepeatWrapping, SRGBColorSpace, type Object3D } from 'three';
import { darkWood, finish, highDetail, wood } from './parts';

// Each cut has its own species, plank count, grain direction and wear pattern.
const timber=[
  [0x81553b,5,19],[0x733e2a,4,32],[0xb68757,6,21],[0x9c623c,3,34],
  [0x563930,5,42],[0x905330,4,37],[0x624736,6,29],[0xba8b59,4,27],
  [0x845238,3,20],[0x684333,5,39],[0x653924,4,31],
];

function timberMap(id:number,full:boolean,veneer=false){
  const [,boards,frequency]=timber[id];
  const scale=veneer?.75:full?(id===5||id===0?2:1.5):1;
  const width=1024*scale,height=384*scale;
  const cut=document.createElement('canvas');
  cut.width=width;cut.height=height;
  const c=cut.getContext('2d')!;
  let state=19037+id*117;
  const rnd=()=>((state=(state*1664525+1013904223)>>>0)/4294967296);
  const knots=Array.from({length:boards},()=>[rnd()*width,(.28+.44*rnd())*height/boards,scale*(7+rnd()*14),.69+rnd()*.27]);
  const pixels=c.createImageData(width,height);
  // Along-grain wavelengths repeat on every row. Separate the sine
  // of the cross grain into column and row terms, keeping double precision.
  const along=new Float64Array(width),base=new Float64Array(width);
  const drift=new Float64Array(width),fine=new Float64Array(width),sin=new Float64Array(width),cos=new Float64Array(width);
  let prior=-1;
  for(let i=0;i<width;i++){
    const u=i/scale;
    drift[i]=.4*Math.sin(u*.062);fine[i]=Math.sin(u*.029);
    sin[i]=Math.sin(u*.027);cos[i]=Math.cos(u*.027);
  }
  for(let j=0;j<height;j++){
    const row=Math.floor(j*boards/height),v=j-row*height/boards;
    const [x,y,r,light]=knots[row],across=v-y;
    if(prior!==row){
      prior=row;
      for(let i=0;i<width;i++){
        along[i]=((i-x)/2.93)**2;
        base[i]=2.3*Math.sin(i/scale*.012+row*3);
      }
    }
    const slope=v*.17/scale,phase=1.2*Math.cos(slope),sway=1.2*Math.sin(slope);
    const edge=Math.min(v,height/boards-v)/scale;
    for(let i=0;i<width;i++){
      const d2=(along[i]+across*across)/(r*r);
      const wave=(v+across*1.57/(1+d2))/scale+base[i]+sin[i]*phase+cos[i]*sway;
      const ring=Math.sin(wave*frequency*.014+Math.sin(wave*.134)*3);
      const pore=Math.sin(wave*2.7+drift[i])+.45*Math.sin(wave*5.31+fine[i]);
      let tone=light*245+15*ring+7*pore+17*(rnd()-.5);
      if(d2<14)tone*=1-.41*Math.exp(-d2*3);
      if(!veneer){
        if(edge<1.1)tone*=.38;
        else if(edge<2.4)tone*=1.15;
      }
      const k=(j*width+i)*4;
      pixels.data[k]=tone;pixels.data[k+1]=tone*(.935+light*.07);pixels.data[k+2]=tone*.946;pixels.data[k+3]=255;
    }
  }
  c.putImageData(pixels,0,0);
  const pigments=['#3d2415','#ae7329','#983e13','#736248','#171719','#5e3619','#192b39','#13132a','#4d331e','#1b1815','#34211c'];
  // Stains gather against the fixings, not in a uniform noise layer.
  for(let i=0;i<(veneer?0:18);i++){
    const x=rnd()*width,y=i%2?height*(.63+.26*rnd()):height*(.09+.17*rnd());
    const r=scale*(16+rnd()*62);
    const stain=c.createRadialGradient(x,y,0,x,y,r);
    stain.addColorStop(0,pigments[id]+'86');stain.addColorStop(.65,pigments[id]+'45');stain.addColorStop(1,pigments[id]+'00');
    c.fillStyle=stain;c.fillRect(x-r,y-r,r*2,r*2);
  }
  for(let i=0;i<(veneer?61:420);i++){
    const x=rnd()*width,y=i%3?rnd()*height:height-rnd()*41;
    c.strokeStyle=i%5?'#331f1266':'#ffe7b695';
    c.lineWidth=.3+rnd()**3*1.8;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+scale*(6+rnd()**4*83),y+(rnd()-.5)*(id===7?6:39));c.stroke();
  }
  for(let i=0;i<(veneer?0:3);i++){
    c.strokeStyle='#2f190f66';c.lineWidth=2.8;
    c.beginPath();c.arc((i%2?.84:.15)*width+32*rnd(),height*(.42+.23*rnd()),scale*(21+19*rnd()),rnd(),5.2+rnd());c.stroke();
  }
  const map=new CanvasTexture(cut);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=8;
  return map;
}

// Box and rounded-box blanks keep independent vertices for each of
// the six cuts. Encode the two end faces in a separate UV strip before
// batchRigid. No object-space projection can slide when a shelf is lifted.
export function cutBoard<T extends Mesh>(board:T,seed:number,top=false) {
  if(!highDetail())return board;
  const g=board.geometry=board.geometry.clone();
  const {position:p,uv}=g.attributes;
  g.computeBoundingBox();
  const bounds=g.boundingBox!.max;
  const xLong=bounds.x>bounds.y;
  const shift=.5+.077*Math.sin(seed*313),row=.5+.071*Math.cos(seed*71);
  const scale=Math.min(.391,.404/Math.max(bounds.x,bounds.y));
  for(const group of g.groups){
    const side=Math.floor((group.materialIndex??0)/2);
    const end=side===(xLong?0:1);
    for(let i=group.start;i<group.start+group.count;i++){
      const k=g.index?.getX(i)??i;
      const x=p.getX(k),y=p.getY(k),z=p.getZ(k);
      if(end){
        uv.setXY(k,3+shift+z,.2+row+(xLong?y:x));
      }else if(!top){
        const s=side===2?(xLong?y:x):z;
        uv.setXY(k,shift+(xLong?x:y)*scale,row+1.38*s);
      }else if(side===2){
        // Edge of the outermost plank. Never stretch the whole worktop
        // or all of its seams across a 145 mm front rail.
        uv.setXY(k,.5+.497*x/bounds.x,(z>0?.083:.91)+y*.77);
      }
    }
  }
  return board;
}

// A second scale of pores in the fibres. RG is the tangent slope, B the
// open grain, A a cut through the wax. One shared tile for all eleven cuts.
let fibres:DataTexture|undefined;
function woodPores(){
  if(fibres)return fibres;
  const w=768,h=384,field=new Float32Array(w*h),data=new Uint8ClampedArray(w*h*4);
  let seed=379;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<4700;i++){
    const x=rand()*w,y=rand()*h;
    const score=i>4676,depth=(score?.49:.103)+.27*rand();
    const dx=score?54+148*rand():4+49*rand()**3;
    const dy=score?(rand()-.5)*69:(rand()-.5)*2.2;
    const steps=Math.ceil(Math.hypot(dx,dy));
    for(let t=0;t<steps;t++){
      const f=t/steps;
      const k=Math.floor((y+f*dy+h)%h)*w+Math.floor((x+f*dx)%w);
      const weight=depth*Math.sin(f*Math.PI);
      field[k]+=weight;
      if(score)data[4*k+3]=Math.round(255*weight);
    }
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=y*w+x;
    const u=field[y*w+(x+1)%w]-field[y*w+(x+w-1)%w];
    const v=field[((y+1)%h)*w+x]-field[((y+h-1)%h)*w+x];
    data[4*k]=128+94*u+9*(rand()-.5);
    data[4*k+1]=128+145*v+16*(rand()-.5);
    data[4*k+2]=249-183*field[k]-16*rand();
  }
  const map=new DataTexture(new Uint8Array(data.buffer),w,h);
  map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;
  map.wrapS=map.wrapT=RepeatWrapping;
  map.anisotropy=8;map.repeat.set(8,5);
  map.generateMipmaps=map.needsUpdate=true;
  fibres=map;
  return map;
}

// Oil fills the pores of the working surface. An old saw cut or a seam
// breaks the varnish instead of turning black pigment into a perfect mirror.
// Drive both lobes from the same grain without sampling another 2K map.
function waxed(colour:number,map:CanvasTexture,coat:number) {
  const stock=new MeshPhysicalMaterial({color:colour,metalness:0,roughness:.59,
    map,normalMap:woodPores(),clearcoat:coat,clearcoatRoughness:.294});
  stock.customProgramCacheKey=()=> 'waxed-board-cut';
  stock.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>',`vec4 sampledDiffuseColor=texture2D(map,vMapUv);
        vec4 grainMap=texture2D(normalMap,vNormalMapUv);
        bool endCut=vMapUv.x>2.;
        if(endCut){
          // Growth rings 3-6 mm apart on a quarter-sawn end. Leave the
          // average colour in the distance instead of sparkling ridges.
          vec2 cut=vMapUv-vec2(3.46,.58);
          float radius=length(cut*vec2(.76,1.));
          float phase=radius*1330.+sin(187.*radius)+.61*sin(116.*cut.x);
          float resolved=1.-smoothstep(1.,4.1,fwidth(phase));
          float bands=.073*sin(phase)-.124*pow(.5+.5*cos(phase),6.);
          sampledDiffuseColor.rgb=vec3(.611,.538,.482)*(.91+bands*resolved-.12*grainMap.a);
          grainMap.rg=mix(vec2(.5),grainMap.rg,.41);
        }
        diffuseColor*=sampledDiffuseColor;
        float groove=1.-grainMap.b;
        float fibre=sampledDiffuseColor.r;
        float split=1.-smoothstep(.056,.28,fibre);
        float stain=smoothstep(.044,.218,sampledDiffuseColor.r-sampledDiffuseColor.b);
        vec2 distanceToEdge=min(vMapUv,1.-vMapUv);
        float rubbed=endCut?.13:1.-smoothstep(.0,.092,min(distanceToEdge.x,distanceToEdge.y));
        float raised=smoothstep(.62,.938,fibre);
        float oil=clamp(.36*stain+.49*rubbed+.19*raised,0.,1.)*(1.-split);
        diffuseColor.rgb*=(1.09-.119*oil-.27*split)*(1.-.49*groove);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.152,.075),raised*rubbed*.245+.51*grainMap.a);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.132*(.54-fibre)+.27*split-.186*oil+.19*groove,.328,.932);`)
      .replace('#include <normal_fragment_maps>',`
        vec2 slope=(grainMap.rg*2.-1.)*vec2(.34,.28);
        float ridges=dFdy(fibre)*.13;
        normal=normalize(tbn*vec3(slope+vec2(dFdx(fibre)*.088,ridges),1.));`)
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        clearcoatNormal=normalize(mix(clearcoatNormal,normal,.41));
        material.clearcoat*=clamp(.73+.33*oil-.77*split-.25*raised-.78*grainMap.a,.0,1.);
        material.clearcoatRoughness+=.105*(.8-fibre)+.136*split-.071*oil;`)
      .replace('#include <opaque_fragment>',`#include <opaque_fragment>
        gl_FragColor.a=1.-.23*material.clearcoat*(1.-material.clearcoatRoughness);`);
  };
  return stock;
}

export function benchTimber(id:number,full=highDetail()){
  const map=timberMap(id,full);
  const colour=timber[id][0];
  const board=full?waxed(colour,map,id===5?.43:.34):finish(colour,.015,.84);
  if(!full){
    board.map=board.bumpMap=board.roughnessMap=map;
    board.bumpScale=.0029;
  }
  board.name='Quarter-sawn stock '+id;
  return board;
}

// Drawer fronts, cases and shelves are single pieces, with no broad
// worktop seams or cup marks. Share the veneer for the whole visit.
export function dressJoinery(room:Object3D){
  const veneer=timberMap(10,true,true);
  const walnut=waxed(darkWood.color.getHex(),veneer,.26);
  const oak=waxed(wood.color.getHex(),veneer,.198);
  walnut.name='Oiled walnut';oak.name='Waxed oak';
  room.traverse(node=>{
    if(!(node instanceof Mesh)||!node.geometry.attributes.uv)return;
    if(node.material===darkWood)node.material=walnut;
    if(node.material===wood)node.material=oak;
  });
}
