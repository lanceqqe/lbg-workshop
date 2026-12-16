import {
  BufferAttribute, BufferGeometry, Mesh, Points, ShaderMaterial, type Data3DTexture, type Object3D,
} from 'three';
import { floorAt, terraces, towerCenter } from './views';
import type { Strike } from './wreckage';

function ashBuffers(roots:Object3D[],lite:boolean){
  const geo=new BufferGeometry(),floorGeo=new BufferGeometry();
  const perSource=lite?22:54;
  let count=0,patches=0;
  for(const root of roots){
    const tower=root.name==='central-engine',bench=root.name.startsWith('station-');
    count+=perSource*(tower?10:bench?4:1);
    if(tower||bench)patches+=6;
  }
  function stream(target:BufferGeometry,name:string,vertices:number,size:number){
    const attribute=new BufferAttribute(new Float32Array(vertices*size),size);
    target.setAttribute(name,attribute);
    return attribute;
  }
  const xyz=stream(geo,'position',count,3),motion=stream(geo,'flight',count,3),life=stream(geo,'life',count,4);
  const positions=stream(floorGeo,'position',patches,3),info=stream(floorGeo,'patchData',patches,4);
  const stains=stream(floorGeo,'limits',patches,2);
  // A point of finite lifetime and a degenerate triangle exercise both
  // layouts in the off-camera warm-up without starting an actual effect.
  life.setY(0,1);
  geo.setDrawRange(0,1);
  floorGeo.setDrawRange(0,3);
  function commit(target:BufferGeometry,n:number,...streams:BufferAttribute[]){
    for(const attribute of streams){
      attribute.addUpdateRange(0,n*attribute.itemSize);
      attribute.needsUpdate=true;
    }
    target.boundingSphere=null;
    target.setDrawRange(0,n);
  }
  function deposit(strikes:Strike[]){
    let point=0,corner=0;
    for(const s of strikes){
      const central=s.root.name==='central-engine',ash=s.damage==='ash';
      const {x,z}=s.root.position;
      const level=terraces.find(t=>Math.hypot(x,z-towerCenter.z)<t.outer)??terraces[terraces.length-1];
      const floor=central?.553:level.floor;
      const size=central?2.02:ash?1.68:1.21;
      if(central||s.root.name.startsWith('station-')){
        for(const i of [0,2,1,0,3,2]){
          const u=i===1||i===2?1:-1,v=i>=2?1:-1;
          positions.setXYZ(corner,x+u*size,floor+.006,z+v*size);
          info.setXYZW(corner,u,v,s.wait,ash||central?1:.55);
          stains.setXY(corner++,level.inner,level.outer);
        }
      }
      for(let j=0;j<perSource*(central?10:ash?4:1);j++){
        const a=Math.random()*Math.PI*2;
        const r=Math.random()*(central?2.5:.94);
        const speed=(.38+Math.random()*3.56)*s.power;
        const sin=Math.sin(a),cos=Math.cos(a);
        if(central&&j%2===0){
          // The pressure front crosses successive landings. Negative heat
          // marks cool dust and keeps both populations in the same draw.
          const radius=2.23+Math.random()*8.92;
          const lift=.6+Math.random()*2.97;
          xyz.setXYZ(point,x+radius*sin,floorAt(radius)+.025,z+radius*cos);
          motion.setXYZ(point,sin*speed*.67,lift,cos*speed*.67);
          life.setXYZW(point++,.077+radius*.048,6.5+Math.random()*5.8,Math.random(),-.3-Math.random()*.7);
          continue;
        }
        xyz.setXYZ(point,s.point.x+r*sin,s.point.y+Math.random()*.74-.37,s.point.z+r*cos);
        motion.setXYZ(point,speed*sin,.2+Math.random()*3.1,speed*cos);
        life.setXYZW(point++,s.wait+Math.random()*.38,1.35+Math.random()*(ash?6.31:4.63),Math.random(),Math.random());
      }
    }
    commit(geo,point,xyz,motion,life);
    commit(floorGeo,corner,positions,info,stains);
  }
  return {geo,floorGeo,deposit};
}

export function ashFall(parent:Object3D,field:Data3DTexture,lite:boolean,roots:Object3D[]){
  const time={value:0};
  const {geo,floorGeo,deposit}=ashBuffers(roots,lite);
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{time},
    vertexShader:`
      uniform float time;
      attribute vec4 life;
      attribute vec3 flight;
      varying vec4 tint;
      void main(){
        float age=max(0.,time-life.x),t=age/life.y;
        float phase=life.z*62.83+age*3.;
        vec3 drift=vec3(sin(phase),.63,cos(phase*.87))*.235*age;
        vec3 p=position+flight*(1.-exp(-age*1.87))*.54+drift;
        p.y+=age*(.32-.112*age);
        if(life.w<0.){
          float loft=(1.-exp(-age*2.3))*(1.-smoothstep(.15,1.,t));
          p.y=position.y+loft*(flight.y+.09*sin(phase));
          p.xz=position.xz+flight.xz*(1.-exp(-age*3.1))*.48+drift.xz*.24;
        }
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((6.+17.*abs(life.w))/max(.5,-mv.z),1.,6.);
        float heat=(1.-smoothstep(.08,.68,t))*life.w;
        vec3 glow=mix(vec3(.12,.095,.073),vec3(5.2,1.36,.13),heat*heat);
        if(life.w<0.)glow=mix(vec3(.24,.17,.11),vec3(1.08,.91,.58),life.z);
        tint=vec4(glow,smoothstep(.01,.19,age)*(1.-smoothstep(.42,1.,t))*(.51+.4*life.z));
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.14,.51,length(gl_PointCoord-.5))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flakes=new Points(geo,material);
  flakes.name='Ash · cooling flakes';flakes.renderOrder=9;flakes.frustumCulled=false;
  const soot=new ShaderMaterial({
    uniforms:{time,flow:{value:field},centre:{value:towerCenter}},transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 patchData;
      attribute vec2 limits;
      varying vec4 stain;
      varying vec2 site,radii;
      uniform vec3 centre;
      void main(){
        site=position.xz-centre.xz;stain=patchData;radii=limits;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform highp sampler3D flow;
      uniform float time;
      varying vec4 stain;
      varying vec2 site,radii;
      void main(){
        float r=length(site);
        if(r<radii.x||r>radii.y)discard;
        float age=time-stain.z;
        if(age<=.05)discard;
        // Cut oblique paths through the 3D field. A fixed-height slice
        // repeated the same ember every quarter metre along both axes.
        vec3 q=site.x*vec3(.187,-.123,.157)+site.y*vec3(.091,.214,-.087);
        q+=vec3(.83,.16,.48)+.317*stain.z;
        vec3 drift=texture(flow,q).rgb-.5;
        vec3 eddy=texture(flow,q.zxy*2.73+.173*drift).rgb-.5;
        vec3 detail=texture(flow,q.yzx*6.18+.13*eddy+.164*drift).rgb-.5;
        float fine=texture(flow,q*14.76+.148*detail+.092*eddy).g-.5;
        float r0=length(stain.xy);
        float d=r0+.38*drift.x+.16*eddy.z+.074*detail.y;
        float falloff=(1.-smoothstep(.23,.92,d))*(1.-smoothstep(.82,.99,r0));
        float cover=falloff*smoothstep(.05,.83,age);
        float carbon=smoothstep(.13,.94,.82-.66*d+.42*drift.z+.23*eddy.x+.14*detail.x);
        float ash=smoothstep(.34,.84,.39+.51*drift.y-.19*eddy.x+.25*detail.z+.18*fine);
        float settling=smoothstep(1.2,8.7,age);
        vec3 col=mix(vec3(.055,.032,.023),vec3(.006,.0051,.0047),carbon);
        col+=vec3(.085,.077,.069)*ash*(.36+.64*settling);
        col*=.97+.29*detail.y+.27*fine;
        float crack=smoothstep(.11,.33,eddy.y+.42*drift.z)*(1.-smoothstep(.007,.073,abs(detail.x+.39*fine)));
        float heat=exp(-age*.44)*(.82+.18*sin(4.26*age+eddy.x*19.))*(1.-smoothstep(7.,12.,age));
        col+=vec3(2.65,.28,.009)*heat*crack*smoothstep(.04,.42,detail.z+.54*fine);
        gl_FragColor=vec4(col,stain.w*cover*(.61+.27*carbon));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const residue=new Mesh(floorGeo,soot);
  residue.name='Ash · scorched landings';
  parent.add(residue,flakes);
  return {
    release(room:Object3D,strikes:Strike[]){
      deposit(strikes);
      room.add(residue,flakes);
    },
    tick(t:number){time.value=t;flakes.visible=t<13;},
    dispose(){
      flakes.removeFromParent();geo.dispose();material.dispose();
      residue.removeFromParent();floorGeo.dispose();soot.dispose();
    },
  };
}
