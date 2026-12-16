import { fabric } from './textiles';
import { CanvasTexture, MathUtils, Quaternion, Sphere, SRGBColorSpace, Vector3, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { updateNormals } from './dynamic-normals';
import { cutBib } from './garment-fit';

// Verlet integration in the moving garment frame. The cut of the panel is also
// a collision envelope for the torso. The upper seam stays sewn to the harness.
export function drapePanel(worker:Object3D,panel:Mesh,columns:number,rows:number,seed:number) {
  panel.name='Suspended apron panel';
  panel.geometry.boundingSphere=new Sphere(new Vector3(0,-.045,.16),.52);
  const fitted=cutBib(worker,panel,columns,rows);
  const geometry=panel.geometry, pos=geometry.attributes.position;
  const rest=Float32Array.from(pos.array), next=rest.slice(), old=rest.slice();
  const stride=columns+1, pin=stride*2;
  const edges:number[]=[];
  function join(i:number,j:number,k:number){
    const a=i*3,b=j*3;
    if(j<pin)return;
    const length=Math.hypot(rest[a]-rest[b],rest[a+1]-rest[b+1],rest[a+2]-rest[b+2]);
    edges.push(a,b,length,k*(i<pin?1:.5));
  }
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const n=j*stride+i;
    if(i)join(n-1,n,.91);
    if(j)join(n-stride,n,.96);
    if(j&&i){join(n-stride-1,n,.48);join(n-stride,n-1,.48);}
    if(j>1)join(n-2*stride,n,.19);
  }
  const links=new Uint16Array(edges.length/2),springs=new Float64Array(edges.length/2);
  for(let k=0;k<edges.length;k+=4){
    links[k/2]=edges[k];links[k/2+1]=edges[k+1];
    springs[k/2]=edges[k+2];springs[k/2+1]=edges[k+3];
  }
  const down=new Vector3(), rotation=new Quaternion(), last=new Quaternion(),delta=new Quaternion();
  const dt=1/90;
  let previous=-1, carry=0, velocity=0;
  return (time:number)=>{
    if(time===previous)return;
    rotation.identity();
    for(let n:Object3D|null=panel;n;n=n.parent)rotation.premultiply(n.quaternion);
    const body=fitted?.()??rest;
    const elapsed=time-previous;
    const reset=previous<0||elapsed<0||elapsed>.16;
    if(reset){
      old.set(body);next.set(body);carry=dt*10;velocity=0;
    } else {
      carry+=elapsed;
      delta.copy(last).invert().multiply(rotation);
      velocity=MathUtils.clamp(Math.sign(delta.w)*delta.y/elapsed,-1,1);
    }
    previous=time;
    last.copy(rotation);
    down.set(0,-9.81,0).applyQuaternion(rotation.invert());
    if(carry<dt)return;
    while(carry>=dt){
      carry-=dt;
      const tick=time-carry;
      for(let i=pin;i<pos.count;i++){
        const n=i*3, free=(Math.floor(i/stride)-1)/(rows-1);
        const wind=Math.sin(tick*3.1+rest[n]*13+seed)+.41*Math.sin(tick*6.8+free*4);
        const x=next[n],y=next[n+1],z=next[n+2];
        const spring=225+165*(1-free);
        next[n]+=(x-old[n])*.927+(down.x-velocity*6.8-spring*(x-body[n]))*dt*dt;
        next[n+1]+=(y-old[n+1])*.917+(down.y-spring*(y-body[n+1]))*dt*dt;
        next[n+2]+=(z-old[n+2])*.925+(down.z+wind*1.3*free-spring*(z-body[n+2]))*dt*dt;
        old[n]=x;old[n+1]=y;old[n+2]=z;
      }
      for(let pass=0;pass<3;pass++){
        for(let k=0;k<links.length;k+=2){
          const a=links[k],b=links[k+1];
          const x=next[b]-next[a],y=next[b+1]-next[a+1],z=next[b+2]-next[a+2];
          const f=springs[k+1]*(1-springs[k]/Math.sqrt(x*x+y*y+z*z+1e-14));
          if(a>=pin*3){next[a]+=x*f;next[a+1]+=y*f;next[a+2]+=z*f;}
          next[b]-=x*f;next[b+1]-=y*f;next[b+2]-=z*f;
        }
        for(let i=pin;i<pos.count;i++){
          const n=i*3,looseness=(Math.floor(i/stride)-1)/(rows-1);
          // Thick hide resists short buckles below the pouch. Limit the
          // change in curvature, not the swing of the free lower edge.
          if(i<pos.count-stride){
            const a=n+2-stride*3,b=n+2+stride*3;
            const bend=.5*((next[a]-body[a])+(next[b]-body[b]));
            next[n+2]+=.64*(body[n+2]+bend-next[n+2]);
          }
          const travel=.004+.009*looseness;
          next[n]=MathUtils.clamp(next[n],body[n]-travel,body[n]+travel);
          next[n+1]=MathUtils.clamp(next[n+1],body[n+1]-travel,body[n+1]+travel);
          const inward=Math.max(0,(body[n]-next[n])*Math.sign(body[n]));
          next[n+2]=MathUtils.clamp(next[n+2],body[n+2]-.002+inward*.69,body[n+2]+.006+.012*looseness);
        }
      }
    }
    pos.array.set(next);
    pos.needsUpdate=true;
    updateNormals(geometry);
  };
}

// Permanent oil blooms, rubbed edges and stitch holes in pattern space.
export function workwear(source:MeshStandardMaterial,kind:'bib'|'sleeve'|'glove',seed:number,trade=kind==='bib'?seed:5,working=false){
  const material=source.clone();
  const canvas=document.createElement('canvas');
  const sleeve=kind==='sleeve',bib=kind==='bib',size=512;
  const textile=sleeve?(trade===2||trade===7?'linen':'worsted'):'hide';
  const repeats=sleeve?2:bib?1.6:1;
  fabric(material,textile,1,repeats,sleeve?1.14:.96);
  // One pattern per side, but common nap, grain and gloss. Paint broad
  // wear on the cut, then composite the measured fibres at full density.
  canvas.width=sleeve?768:640;
  canvas.height=sleeve?1280:bib?960:640;
  const c=canvas.getContext('2d')!;
  c.scale(canvas.width/size,canvas.height/size);
  let state=seed+519;
  function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
  const cloth=material.map?.image;
  if(cloth instanceof HTMLImageElement){
    for(let i=0;i<repeats;i++)c.drawImage(cloth,0,i*size/repeats,size,size/repeats);
  }else{
    c.fillStyle=sleeve?'#c9c9c9':'#c3c3c3';c.fillRect(0,0,size,size);
  }
  for(let i=0;i<(working?10:4);i++){
    const x=38+random()*436,y=sleeve?235+random()*230:145+random()*344;
    const r=6+random()*32;
    const stain=c.createRadialGradient(x,y,0,x,y,r);
    stain.addColorStop(0,'#35271e50');stain.addColorStop(.62,'#48322130');stain.addColorStop(1,'#43261300');
    c.fillStyle=stain;c.fillRect(x-r,y-r,r*2,r*2);
    for(let j=0;j<17;j++){
      c.fillStyle=j%6?'#2e221d5a':'#ffe2a65b';
      c.beginPath();c.arc(x+(random()-.5)*r*2,y+(random()-.5)*r*2,.45+random()**3*3.6,0,Math.PI*2);c.fill();
    }
  }
  for(let i=0;i<260;i++){
    const x=random()*size,y=random()*size;
    c.strokeStyle=i%4?'#fff0ce60':'#4a301954';
    c.lineWidth=.4+random()*1.45;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+random()*19-4,y+random()*10-2);c.stroke();
  }
  if(kind==='bib'){
    c.strokeStyle='#936e48'; c.lineWidth=12;c.strokeRect(6,6,500,500);
    c.setLineDash([5,4]); c.strokeStyle='#fff3c2';c.lineWidth=2.4;c.strokeRect(14,14,484,484);
  }
  // Chalk, swarf and wool pilling catch the light along ridges and cuffs.
  c.setLineDash([]);
  for(let i=0;i<(sleeve?1650:520);i++){
    const x=random()*size,y=sleeve&&i%2?455+random()*45:random()*size;
    const len=.6+random()**4*4.4;
    c.strokeStyle=i%5?'rgba(255,237,193,.38)':'rgba(46,27,13,.7)';
    c.lineWidth=.45+random()*1.1;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+len*.5,y-.9,x+len,y+random()*2-1);c.stroke();
  }
  // Broad broken scuffs survive mip filtering in the normal workshop view.
  if(kind!=='glove'){
    // (centre, radii, direction, pigment) in pattern pixels.
    type Mark=[number,number,number,number,number,string];
    const brass='#ffc669',ink='#15142a',oil='#231910',chalk='#fff4d6',copper='#cb6630';
    const cuts:Record<number,Mark[]> = {
      1:[[146,364,126,49,-.35,brass],[352,277,92,24,.18,chalk]],
      2:[[302,407,171,59,-.42,copper],[148,173,91,64,.8,chalk]],
      4:[[210,332,181,57,.65,oil],[388,112,97,28,.26,brass]],
      5:[[138,98,86,28,.71,chalk],[349,377,110,40,-.49,oil]],
      7:[[158,358,89,49,-.57,ink],[337,410,97,29,-.2,ink],[412,195,61,25,.4,chalk]],
      9:[[251,273,183,41,-.19,chalk],[173,447,152,57,.32,oil],[394,472,103,36,-.18,oil]],
    };
    const marks:Mark[]=!sleeve ? (trade===4?[[264,362,255,63,-.58,oil],[102,469,97,26,.1,chalk]]:
      trade===1?[[170,286,111,59,.4,brass],[260,487,210,17,0,brass]]:[[328,371,137,45,.34,oil]])
      : working || trade===5 ? cuts[trade] : [[110+trade*19,278,116,42,-.29,chalk]];
    for(const [x,y,rx,ry,angle,color] of marks){
      c.save();c.translate(x,y);c.rotate(angle);
      for(let j=0;j<146;j++){
        const a=random()*Math.PI*2,d=Math.sqrt(random()),r=(1-d*.67)*(7+random()*22);
        c.fillStyle=color+(sleeve?'14':'17');
        c.beginPath();c.ellipse(rx*d*Math.cos(a),ry*d*Math.sin(a),r,r*(.14+.37*random()),.17*random(),0,Math.PI*2);c.fill();
      }
      c.restore();
    }
    if(trade===2 && working){
      c.strokeStyle='#f5d39b';c.lineWidth=3;
      for(let i=0;i<9;i++){c.beginPath();c.moveTo(255+i*5,311);c.lineTo(268+i*5,340+random()*7);c.stroke();}
    }
  }
  // Burnish exposed edges, where contact both removes dye and
  // flattens the fibres. Use a broken, directional abrasion pattern.
  const dry=sleeve?[.595,.859,.944]:bib?[.029,.471,.758,.972]:[.255,.475,.68];
  const worn=sleeve?(working?1:.63):.86;
  c.lineCap='round';
  for(const band of dry){
    for(let i=0;i<(sleeve?278:393);i++){
      const centre=band===.595?.484:band===.859?.431:.55;
      const x=512*(centre+(random()-.5+random()-.5)*.49);
      const y=512*band+(random()+random()-1)*(band===.595?49:20);
      const spin=(random()-.5)*.74+.11*Math.sin(.11*x+seed);
      const r=2+18*random()**3;
      c.strokeStyle=random()<.22?'#341a1030':sleeve?'#fff5d81f':'#ffdba93b';
      c.lineWidth=(.27+1.6*random()**2)*worn;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+r*Math.cos(spin),y+r*Math.sin(spin));c.stroke();
    }
  }
  material.map=new CanvasTexture(canvas);
  material.map.colorSpace=SRGBColorSpace;
  material.map.anisotropy=8;
  return material;
}

// Pattern coordinates are captured before bone transforms, preventing the
// weave from sliding. Fade subpixel yarns before they alias on distant suits.
export function wovenSuit(material:MeshStandardMaterial){
  material.customProgramCacheKey=()=> 'worn-worsted-1';
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vCut;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n vCut=position;');
    shader.fragmentShader='varying vec3 vCut;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`#include <map_fragment>
      vec2 pattern=vec2(vCut.x+.61*vCut.z,vCut.y-.33*vCut.z)*210.;
      float weight=1.-smoothstep(.27,1.1,length(fwidth(pattern)));
      float twill=cos(6.283*(pattern.y+abs(mod(pattern.x,7.)-3.5)));
      float lint=fract(52.982*fract(dot(floor(pattern*2.65),vec2(.06711,.005837))));
      vec3 cut=vCut*vec3(19.,29.,23.);
      float cloud=.47+.27*sin(cut.x+sin(cut.y))*cos(cut.z+cut.y)+.17*sin(cut.z*2.3-cut.y*2.)+.09*sin(5.*cut.x+cut.y*7.);
      float cuff=1.-smoothstep(.17,.33,vCut.y);
      float knee=exp(-pow(abs(vCut.y-.47)*12.,2.))*smoothstep(.05,.13,vCut.z);
      float chalk=smoothstep(.32,.88,cloud)*(.22*knee+.095*cuff);
      float oil=smoothstep(.46,.78,1.-cloud)*(.125+.24*cuff);
      diffuseColor.rgb*=1.-.56*oil;
      diffuseColor.rgb+=vec3(.039,.030,.023)*chalk;
      diffuseColor.rgb*=1.+weight*(.19*twill+.09*sin(pattern.x*6.28));
      diffuseColor.rgb+=vec3(.062,.052,.041)*weight*smoothstep(.973,1.,lint);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor-.24*oil+.08*chalk+weight*(.075*twill-.18*lint),.53,.99);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 napX=normalize(dFdx(-vViewPosition)+vec3(1.e-9));
        vec3 napY=normalize(dFdy(-vViewPosition)+vec3(1.e-9));
        normal=normalize(normal-.078*weight*(napX*dFdx(twill)+napY*dFdy(twill)));`);
  };
}
