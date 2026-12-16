import {
  ConeGeometry, LatheGeometry, Vector2, QuadraticBezierCurve3, TubeGeometry, Vector3, AdditiveBlending, BoxGeometry, CanvasTexture, CylinderGeometry, Mesh, MeshBasicMaterial,
  Sprite, SpriteMaterial, TorusGeometry, type BufferGeometry, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish, group, place } from './parts';
import { towerCenter, towerRadius } from './views';

export function lampHalo() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const light = ctx.createRadialGradient(64,64,0,64,64,64);
  light.addColorStop(0,'#ffc373eb');
  light.addColorStop(.18,'#ffad5294');
  light.addColorStop(.48,'#ff8a2833');
  light.addColorStop(1,'#fa7e1300');
  ctx.fillStyle = light;
  ctx.fillRect(0,0,128,128);
  return new SpriteMaterial({map:new CanvasTexture(canvas), depthWrite:false, transparent:true,
    blending:AdditiveBlending, opacity:.58, toneMapped:false});
}

// Each crown is rigid below a pin in the roof. The castings, guard
// hoops and blown mantles are shared. Only the suspension length varies.
function gasCrown(lite:boolean) {
  const frame:BufferGeometry[]=[],brass:BufferGeometry[]=[],light:BufferGeometry[]=[];
  const hoop=(r:number,t:number,n:number)=>new TorusGeometry(r,t,lite?5:8,n).rotateX(Math.PI/2);
  frame.push(hoop(.44,.036,lite?24:56));
  brass.push(hoop(.44,.013,lite?24:56).translate(0,.052,0));
  brass.push(new ConeGeometry(.096,.38,lite?8:24).rotateX(Math.PI).translate(0,-.155,0));
  for(let arm=0;arm<6;arm++){
    const a=arm*Math.PI/3,x=.44*Math.sin(a),z=.44*Math.cos(a);
    brass.push(new CylinderGeometry(.074,.032,.083,lite?8:16).translate(x,.061,z));
    if(lite){
      light.push(new CylinderGeometry(.027,.03,.171,8).translate(x,.178,z));
      light.push(new ConeGeometry(.037,.136,7).translate(x,.323,z));
    }else{
      const vessel=new LatheGeometry([[.024,.102],[.025,.134],[.043,.17],[.046,.203],
        [.042,.243],[.027,.275],[.02,.307],[.02,.339]].map(p=>new Vector2(...p)),14);
      light.push(vessel.translate(x,0,z));
      brass.push(new CylinderGeometry(.033,.023,.028,12).translate(x,.333,z));
      brass.push(new CylinderGeometry(.035,.048,.014,12).translate(x,.125,z));
      frame.push(new CylinderGeometry(.025,.035,.041,12).translate(x,.363,z));
      for(const side of [-1,1]){
        const u=x+side*.047*Math.cos(a),v=z-side*.047*Math.sin(a);
        frame.push(new CylinderGeometry(.004,.005,.211,5).translate(u,.222,v));
        frame.push(new BoxGeometry(.102,.007,.008).rotateY(a).translate(x,side>0?.131:.326,z));
      }
    }
    if(arm%2)continue;
    frame.push(new CylinderGeometry(.01,.01,1.04,6).rotateX(-.437).rotateY(a).translate(x*.5,.47,z*.5));
    frame.push(new BoxGeometry(.026,.033,.44).rotateY(a).translate(x*.5,0,z*.5));
  }
  const clock={value:0};
  const flame=new MeshBasicMaterial({color:0xffcb77,toneMapped:false});
  flame.name='Opaline mantle';
  flame.customProgramCacheKey=()=> 'opal-burner';
  flame.onBeforeCompile=shader=>{
    shader.uniforms.flameTime=clock;
    shader.vertexShader='uniform float flameTime; varying vec3 mantle;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 at=(modelMatrix*vec4(position,1.)).xyz;
        float phase=dot(at.xz,vec2(1.65,3.35));
        float beat=.033*sin(phase+flameTime*7.039)+.024*sin(phase*2.1+flameTime*11.87)
          +.039*sin(phase*.37+flameTime*2.314);
        float heat=1.-smoothstep(.012,.15,abs(position.y-.206));
        mantle=mix(vec3(.87,.56,.34),vec3(1.91,1.64,1.48),heat)*(1.+beat);`);
    shader.fragmentShader='varying vec3 mantle;\n'+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb*=mantle;');
  };
  function merge(parts:BufferGeometry[]){
    const geo=mergeGeometries(parts);
    for(const part of parts)part.dispose();
    return geo;
  }
  return {frame:merge(frame),brass:merge(brass),light:merge(light),flame,clock};
}

export function gallery(parent: Object3D, count: number, lite: boolean) {
  // Keep the tracery of four adjacent bays together. A single ring would
  // intersect every camera, even when only one window is in the mirror.
  const sectors=Array.from({length:Math.ceil(count/4)},()=>({
    iron:[] as BufferGeometry[],gilt:[] as BufferGeometry[],
  }));
  const bulbs: BufferGeometry[] = [], masonry:BufferGeometry[]=[];
  const halo = lampHalo();
  const crown=gasCrown(lite);
  const bronze=finish(0xac8456,.69,.37),black=finish(0x25242a,.64,.61);
  const hanging:{arm:ReturnType<typeof group>;span:number}[]=[];
  const radius = towerRadius-.22;
  const halfBay = radius*Math.sin(Math.PI/count);
  const wall = radius*Math.cos(Math.PI/count);
  const turn = Math.PI*2/count;
  for (let i=0;i<count;i++) {
    const {iron,gilt}=sectors[Math.floor(i/4)];
    const angle = (i+.5)*turn;
    // Two lancets support a pierced rose. The springing line stays below the roof truss.
    function lancet(offset:number,span:number,spring:number,peak:number,r:number,depth:number){
      for(const sign of [-1,1]){
        const x=offset+sign*span;
        const curve=new QuadraticBezierCurve3(new Vector3(x,spring,depth),
          new Vector3(offset+sign*span*.94,spring+.64*(peak-spring),depth),new Vector3(offset,peak,depth));
        iron.push(new TubeGeometry(curve,lite?12:25,r,lite?5:10).rotateY(angle));
        if(!lite && !offset){
          // A second recess catches a slender glint on the inner archivolt.
          const inner=curve.clone();
          for(const pt of [inner.v0,inner.v1,inner.v2]){pt.x*=.923; pt.y-=(pt.y-spring)*.068;pt.z-=.107;}
          gilt.push(new TubeGeometry(inner,26,.016,8).rotateY(angle));
          for(let block=0;block<11;block++){
            const t=(block+.5)/11;
            const pivot=curve.getPointAt(t),n=curve.getTangentAt(t);
            const reach=curve.getLength()/11-.009;
            const voussoir=new BoxGeometry(block===10?.182:.146,reach,block===10?.235:.183);
            voussoir.rotateZ(-Math.atan2(n.x,n.y));
            voussoir.translate(pivot.x,pivot.y,pivot.z-.036);
            masonry.push(voussoir.rotateY(angle));
          }
          for(let block=0;block<4;block++){
            masonry.push(new BoxGeometry(.159,.258,.233).translate(x,4.218+block*.269,depth-.072).rotateY(angle));
          }
          for(const y of [4.177,5.08,5.19]){
            gilt.push(new BoxGeometry(.22,.038,.257).translate(x,y,depth-.08).rotateY(angle));
          }
        }
        iron.push(new BoxGeometry(2*r,spring-4.07,r*2.3).translate(x,(spring+4.07)/2,depth).rotateY(angle));
      }
    }
    lancet(0,halfBay-.042,5.16,7.38,.074,wall);
    for(const side of [-1,1]){
      lancet(side*halfBay*.463,halfBay*.462,5.13,6.22,.037,wall-.055);
      if(!lite)lancet(side*halfBay*.463,halfBay*.378,5.13,6.045,.016,wall-.067);
    }
    if(!lite){
      // Service lines are anchored to the head plates. Each span sags a
      // little differently under its own weight, above the walking route.
      const level=7.24+.085*Math.sin(1.43*i);
      const h=7.24+.085*Math.sin(1.43*(i+1));
      const droop=.31+.44*(.5+.5*Math.sin(i*7.7));
      const z=wall-.49;
      for(let j=0;j<(i%3?1:2);j++){
        const cable=new QuadraticBezierCurve3(
          new Vector3(-halfBay+.029,level,z),new Vector3(.19,level-2*droop-j*.49,z-.36),
          new Vector3(halfBay-.029,h,z));
        iron.push(new TubeGeometry(cable,24,j?.008:.017,7).rotateY(angle));
      }
      for(const sign of [-1,1]){
        const y=sign>0?h:level;
        const x=sign*(halfBay-.029);
        iron.push(new BoxGeometry(.056,.067,.65).translate(x,y,z+.276).rotateY(angle));
        gilt.push(new CylinderGeometry(.051,.051,.041,12).rotateX(Math.PI/2).translate(x,y,z-.061).rotateY(angle));
      }
    }
    const roseY=6.52;
    iron.push(new TorusGeometry(.403,.043,lite?6:11,lite?28:64).translate(0,roseY,wall-.062).rotateY(angle));
    gilt.push(new TorusGeometry(.35,.018,lite?5:9,lite?24:56).translate(0,roseY,wall-.087).rotateY(angle));
    for(let leaf=0;leaf<6;leaf++){
      const a=leaf*Math.PI/3, x=.221*Math.cos(a), y=roseY+.221*Math.sin(a);
      gilt.push(new TorusGeometry(.111,.015,lite?5:8,lite?14:32).translate(x,y,wall-.08).rotateY(angle));
    }
    gilt.push(new TorusGeometry(.102,.022,5,18).translate(0,roseY,wall-.081).rotateY(angle));
    if (i%2) continue;
    const pier = i*turn;
    // Suspended gas crowns project into the nave, clear of the camera orbit.
    const centre=radius-1.91;
    const cy=4.52+.23*Math.sin(i*2.3);
    const span=7.94-cy;
    const hinge=group(parent,Math.sin(pier)*centre,7.94,towerCenter.z+Math.cos(pier)*centre);
    hinge.name='Hall · gas pendant '+i;
    hinge.rotation.order='YXZ';
    hinge.rotation.y=pier;
    hanging.push({arm:hinge,span});
    const fixture=group(hinge,0,-span,0);
    const yoke=place(fixture,new Mesh(crown.frame,black));
    yoke.castShadow=yoke.receiveShadow=!lite;
    place(fixture,new Mesh(crown.brass,bronze)).receiveShadow=!lite;
    place(fixture,new Mesh(crown.light,crown.flame));
    place(hinge,new Mesh(new CylinderGeometry(.015,.015,span,8),black),0,-span/2);
    const bloom=place(fixture,new Sprite(halo),0,.24);
    bloom.scale.set(1.63,1.16,1);
    const r = radius-.32;
    bulbs.push(new CylinderGeometry(.104,.094,.37,12).translate(0,3.47,r).rotateY(pier));
    for (const sign of [-1,1]) {
      gilt.push(new CylinderGeometry(.15,.15,.055,12).translate(0,3.47+.206*sign,r).rotateY(pier));
      iron.push(new BoxGeometry(.022,.39,.022).translate(sign*.073,3.47,r-.073).rotateY(pier));
    }
    iron.push(new BoxGeometry(.067,.067,.57).translate(0,3.24,r+.21).rotateY(pier));
    const sprite = place(parent,new Sprite(halo),Math.sin(pier)*(r-.16),3.47,towerCenter.z+Math.cos(pier)*(r-.16));
    sprite.scale.setScalar(1.58);
  }
  if(masonry.length){
    const trim=finish(0x65554a,.18,.81);
    const blocks=place(parent,new Mesh(mergeGeometries(masonry),trim),0,0,towerCenter.z);
    blocks.name='Clerestory · carved stone reveals';
    blocks.receiveShadow=true;
    for(const shape of masonry)shape.dispose();
  }
  const mullions=finish(0x201e26,.56,.43),rosettes=finish(0xb1854b,.63,.35);
  for(const {iron,gilt} of sectors){
    const frame=place(parent,new Mesh(mergeGeometries(iron),mullions),0,0,towerCenter.z);
    frame.name='Lancet windows';
    frame.castShadow=frame.receiveShadow=!lite;
    place(parent,new Mesh(mergeGeometries(gilt),rosettes),0,0,towerCenter.z).name='Gallery brass';
    for(const part of iron)part.dispose();
    for(const part of gilt)part.dispose();
  }
  const glow=new MeshBasicMaterial({color:0xffcf83,toneMapped:false});
  place(parent,new Mesh(mergeGeometries(bulbs),glow),0,0,towerCenter.z).name='Gas mantles';
  for(const bulb of bulbs)bulb.dispose();
  return (time:number)=>{
    crown.clock.value=time;
    halo.opacity=.565+.019*Math.sin(3.42*time)+.01*Math.sin(8.79*time+.312);
    for(let i=0;i<hanging.length;i++){
      // Gentle draught around a pendulum with a 3.2–3.7 m suspension.
      const {arm,span}=hanging[i];
      const phase=time*Math.sqrt(9.81/span)+i*2.39996;
      const draught=.0016+.0008*Math.sin(.461*time-.84*i);
      arm.rotation.z=draught*Math.sin(phase);
      arm.rotation.x=.00116*Math.cos(phase*1.072+.371*i);
    }
  };
}
