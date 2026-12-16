import { eye } from './face-pattern';
import { groom } from './groom';
import {
  CanvasTexture, RepeatWrapping, Float32BufferAttribute, MathUtils, Mesh,
  SphereGeometry, Vector3, type Bone, type Object3D,
} from 'three';
import { finish, group, place } from './parts';
import { headwear } from './millinery';

const smooth = MathUtils.smoothstep;

// The lid rim slides over the cornea. Preserve the upper tarsal fold
// above the lash margin, and carry the lower rim only a short distance.
export function closedLid(x:number,y:number,z:number){
  const dx=x*1000-eye.x,h=y*1000-eye.y,depth=z*1000-eye.z;
  if(Math.abs(dx)>19||h< -15||h>19||depth< -7)return [y,z];
  const corner=1-smooth(Math.abs(dx),9.2,17.4);
  const gate=corner*smooth(depth,-6,-.6);
  const seam=-2.08+.012*dx*dx+.045*dx;
  const upper=h>-.37;
  const rim=upper?5.43-.02*dx*dx:-5.22+.013*dx*dx;
  // The epidermis above the lash margin has to unroll. The lower
  // tarsal plate only rises a few millimetres and stays convex.
  const beyond=(upper?1:-1)*(h-rim);
  const roll=upper?1-smooth(h,5.4,17.8):1-smooth(-h,5.4,14);
  const fan=(upper?.76:.82)*Math.min(0,beyond);
  const opening=upper?-.46:.36;
  const travel=seam-rim+opening-(upper?1:-1)*fan;
  const shut=h+travel*gate*roll;
  const r=eye.r+(upper?1.27:.88);
  const sphere=Math.sqrt(Math.max(0,r*r-dx*dx-shut*shut));
  const convex=Math.min(5.36,sphere-depth);
  const over=upper?1-smooth(h,7.6,15.2):1-smooth(-h,5.3,11.3);
  const ridge=(upper?.58:.19)*roll;
  const lift=MathUtils.lerp(ridge,Math.max(-.55,convex),over);
  return [(eye.y+shut)*.001,z+.001*gate*lift];
}

export function shadeFace(face:Mesh,fitter:boolean){
  const {position:p,landmark}=face.geometry.attributes;
  const closed=p.clone(), exertion=fitter?p.clone():undefined;
  const bell=(n:number)=>Math.exp(-n*n);
  for(let i=0;i<p.count;i++){
    const px=p.getX(i),py=p.getY(i),pz=p.getZ(i);
    const [shutY,shutZ]=closedLid(Math.abs(px),py,pz);
    closed.setXYZ(i,px,shutY,shutZ);
    if(!exertion)continue;
    const x=Math.abs(landmark.getX(i)), y=landmark.getY(i), z=landmark.getZ(i);
    const sx=Math.sign(px), front=smooth(z,.062,.135);
    const brow=bell((y-1.677-.13*x)/.011)*bell((x-.027)/.029)*front;
    const high=bell((y-1.636)/.014)*bell((x-.048)/.019)*front;
    const lip=bell((y-1.564)/.012)*bell(x/.024)*front;
    const lowerLid=bell((y-1.649)/.008)*bell((x-.032)/.016)*front;
    exertion.setXYZ(i,px+sx*(.0007*lip-.001*brow),py+.0013*high+.0016*lowerLid
      -.0015*brow+(1.564-y)*.18*lip,pz+.0007*high-.0006*lip);
  }
  closed.name='Blink';
  face.geometry.morphAttributes.position=[closed];
  if(exertion){
    exertion.name='Concentration';
    face.geometry.morphAttributes.position.push(exertion);
  }
  face.updateMorphTargets();
}

export function portrait(head:Bone,face:Mesh){
  groom(head,5,0x45291b,face);
  headwear(head,5,0x65523b);
  return makeEyes(head);
}

let stroma:CanvasTexture;
function irisFibres(){
  if(stroma)return stroma;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=128;
  const ctx=canvas.getContext('2d')!;
  const under=ctx.createLinearGradient(0,0,0,128);
  under.addColorStop(0,'#614a36');under.addColorStop(.26,'#d7c6a9');
  under.addColorStop(.45,'#afa496');under.addColorStop(.72,'#e1e4e6');under.addColorStop(1,'#595765');
  ctx.fillStyle=under;ctx.fillRect(0,0,1024,128);
  let seed=5018;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<1230;i++){
    const x=rand()*1024,angle=x*Math.PI/512;
    const r=31+9*Math.sin(angle*15)+7*Math.cos(angle*26)+11*rand();
    const offset=(rand()-.5)*16;
    ctx.lineWidth=.47+5*rand()**3;
    ctx.strokeStyle=rand()<.37?'#2d272171':rand()<.66?'#fff5cd59':'#d7edff5a';
    ctx.beginPath();ctx.moveTo(x,rand()*28);
    ctx.bezierCurveTo(x-offset,r,x+offset,r+16,x+offset*.9,52+76*rand());
    ctx.stroke();
  }
  stroma=new CanvasTexture(canvas);stroma.wrapS=RepeatWrapping;
  return stroma;
}

export function makeEyes(head:Bone,id=5) {
  const tones=[0,0x667383,0x587366,0,0x704831,0x795b3b,0,0x624f42,0,0x526557];
  const white=finish(0xa4988d,0,.35),iris=finish(tones[id],0,.31),pupil=finish(0x160f0c,0,.247);
  const radius=eye.r*.001,irisAngle=id===2?.509:.493,pupilAngle=id===1?.172:id===2?.214:.189;
  const headUp=new Vector3();
  // Shade the sclera near the canthi and carry a soft occlusion from
  // the upper lid. The reflected window moves across all three patches.
  for(const surface of [white,iris,pupil]){
    surface.customProgramCacheKey=()=> 'cornea-4';
    surface.onBeforeCompile=shader=>{
      shader.uniforms.headUp={value:headUp};
      shader.uniforms.sclera={value:surface===white?1:0};
      shader.fragmentShader='uniform vec3 headUp; uniform float sclera;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        float height=dot(normal,mat3(viewMatrix)*headUp);
        outgoingLight*=1.-.56*smoothstep(-.147,.279,height);
        vec3 ray=reflect(-normalize(vViewPosition),normal);
        float fringe=sclera*(1.-smoothstep(.59,.98,normal.z));
        outgoingLight*=1.-vec3(.16,.29,.31)*fringe;
        vec2 pane=ray.xy-vec2(-.21,.255);
        float shine=exp(-dot(pane*vec2(16.,13.),pane*vec2(16.,13.)));
        vec2 window=abs(pane)-vec2(.108,.083);
        float reflection=1.-smoothstep(-.02,.024,max(window.x,window.y));
        reflection*=.33+.67*smoothstep(.0,.018,abs(pane.x+.021));
        float low=exp(-dot((ray.xy-vec2(.39,-.23))*10.,(ray.xy-vec2(.39,-.23))*10.));
        outgoingLight+=(vec3(.64,.81,1.)*reflection*.325+vec3(1.,.92,.76)*(shine*.82+low*.135))
          *smoothstep(.48,.85,ray.z);
        #include <opaque_fragment>`);
    };
  }
  function eyeSurface(top:number,bottom:number){
    return new SphereGeometry(radius,64,16,0,Math.PI*2,top,bottom-top).rotateX(Math.PI/2);
  }
  const irisPatch=eyeSurface(pupilAngle,irisAngle);
  const tint:number[]=[];
  for(let i=0;i<irisPatch.attributes.position.count;i++){
    const angle=(i%65)/64*Math.PI*2, r=Math.floor(i/65)/16;
    const arc=.032*Math.sin(13*angle)+.024*Math.sin(25*angle);
    const value=(1.03+.23*Math.sin(angle*17)+.18*Math.cos(angle*9))*(1-.83*smooth(r+arc,.718,.984));
    const amber=Math.exp(-(((r-.22+arc)/.124)**2));
    tint.push(value*(1+.62*amber),value*(1+.09*amber),value*(1-.28*amber));
  }
  irisPatch.setAttribute('color',new Float32BufferAttribute(tint,3));
  iris.vertexColors=true;iris.map=irisFibres();
  const eyes = [-1,1].map(side=>{
    const pivot = group(head,side*eye.x*.001,eye.y*.001-1.59085,eye.z*.001-.01688);
    pivot.name = side<0 ? 'Right eye' : 'Left eye';
    place(pivot,new Mesh(eyeSurface(irisAngle,Math.PI),white));
    place(pivot,new Mesh(irisPatch,iris));
    place(pivot,new Mesh(eyeSurface(0,pupilAngle),pupil));
    return pivot;
  });
  const point=new Vector3();
  const forward=new Vector3(0,0,1), direction=new Vector3();
  return (focus:Object3D) => {
    focus.getWorldPosition(point);
    // Convert to head space first because the artisans have different build and height.
    head.worldToLocal(point);
    headUp.set(0,1,0).transformDirection(head.matrixWorld);
    let pitch=0;
    for(const eye of eyes) {
      direction.subVectors(point,eye.position).normalize();
      pitch+=direction.y*.5;
      eye.quaternion.setFromUnitVectors(forward,direction);
    }
    return Math.tanh(pitch*3.1);
  };
}
