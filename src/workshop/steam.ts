import { CanvasTexture, BufferAttribute, BufferGeometry, Color, MathUtils, Mesh,
  MeshBasicMaterial, Sphere,
  Vector3, type Object3D } from 'three';
import { bindPlume } from '../render/transmission';
import { steamPorts } from './sound-events';

let atlas:HTMLCanvasElement|undefined;

// Four independently curled profiles share an atlas. Zero coverage at
// each boundary keeps even the outermost parcels soft under mipmapping.
function makeAtlas() {
  const size=128;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size*2;
  const context=canvas.getContext('2d')!;
  const pixels=context.createImageData(canvas.width,canvas.height);
  const field=new Float32Array(size*size);
  let seed=0x45675;
  for(let i=0;i<field.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    field[i]=seed/4294967296;
  }
  function noise(x:number,y:number) {
    const ix=Math.floor(x),iy=Math.floor(y);
    const u=MathUtils.smoothstep(x-ix,0,1),v=MathUtils.smoothstep(y-iy,0,1);
    const s=ix&127,t=(ix+1)&127,a=(iy&127)*size,b=((iy+1)&127)*size;
    return (field[a+s]*(1-u)+field[a+t]*u)*(1-v)+(field[b+s]*(1-u)+field[b+t]*u)*v;
  }
  for(let i=0;i<4;i++)for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const u=(x+.5)/size-.5,v=(y+.5)/size-.5;
    const px=u*5+i*30,py=v*5+i*17;
    const a=px+1.53*noise(px,py),b=py+1.51*noise(px+71,py);
    const puff=.55*noise(a,b)+.27*noise(b*2.7,a*2.7)+.13*noise(a*5,b*5)+.05*noise(b*10,a*10);
    const r=Math.hypot(u,v);
    const alpha=(1-MathUtils.smoothstep(r,.06,.47))*MathUtils.smoothstep(puff,.23,.82);
    const offset=((y+(i>>1)*size)*canvas.width+x+(i&1)*size)*4;
    pixels.data[offset]=pixels.data[offset+1]=pixels.data[offset+2]=255;
    pixels.data[offset+3]=185*alpha;
  }
  context.putImageData(pixels,0,0);
  return canvas;
}

export function makeSteamTexture() {
  return new CanvasTexture(atlas??=makeAtlas());
}

// A spring valve has a short opening, a brief dwell and a slower reseat.
// Look up pressure at the instant of release, never at the current frame.
export function releaseValve(time:number,offset:number,period:number) {
  const age=MathUtils.euclideanModulo(time+offset,period);
  return MathUtils.smoothstep(age,0,.32)*(1-MathUtils.smoothstep(age,.76,1.97));
}

export function makeSteam(vent: Object3D, texture: CanvasTexture, lite: boolean, phase: number, speed = .48, density = 1, exhaust?:(time:number)=>number) {
  const count = lite?10:18;
  const valve=exhaust??((t:number)=>releaseValve(t,phase*18,10.6+2.7*Math.cos(phase*15)));
  const port={opening:0};
  steamPorts.set(vent,port);
  const warm = new Color(0xc8b598);
  const cool = new Color(0x98abba);
  const bearing=phase*31.7;
  const uptake=speed*(.81+.087*Math.sin(bearing));
  const tilt=.54+.23*Math.cos(bearing);
  const wind=.26+.25*Math.sin(bearing);
  // One indexed draw per outlet. Each quad carries a centre and a rotated
  // offset in the camera plane, preserving the soft edges of the original sprites.
  const geometry = new BufferGeometry();
  const centres = new BufferAttribute(new Float32Array(count*12),3);
  const offsets = new BufferAttribute(new Float32Array(count*8),2);
  const colours = new BufferAttribute(new Float32Array(count*16),4);
  const uv = new BufferAttribute(new Float32Array(count*8),2);
  const indices:number[] = [];
  for(let i=0;i<count*4;i+=4) {
    indices.push(i,i+1,i+2,i,i+2,i+3);
    const u=(i/4%2)/2, v=((i>>3)%2)/2;
    uv.setXY(i,u,v).setXY(i+1,u+.5,v).setXY(i+2,u+.5,v+.5).setXY(i+3,u,v+.5);
  }
  geometry.setIndex(indices);
  geometry.setAttribute('uv',uv);
  geometry.setAttribute('position',centres);
  geometry.setAttribute('offset',offsets);
  geometry.setAttribute('color',colours);
  geometry.boundingSphere = new Sphere(new Vector3(-.28,1.08,.22),3.12);
  const material = new MeshBasicMaterial({map:texture, transparent:true, vertexColors:true, depthWrite:false});
  const vapour=bindPlume(material);
  material.customProgramCacheKey=()=> 'vent-soft-0';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,vapour);
    shader.vertexShader = `
      attribute vec2 offset;
      varying vec2 parcel;
      uniform highp sampler3D vapourLight;
      uniform float vapourBounce;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      vec4 mvPosition = modelViewMatrix * vec4(transformed,1.);
      vec2 spread=offset*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
      mvPosition.xy+=spread;
      parcel=vec2(-mvPosition.z,clamp(.31*length(spread),.012,.284));
      if(vapourBounce>0.){
        vec3 site=(modelMatrix*vec4(transformed,1.)).xyz-vec3(0.,0.,-4.);
        vec3 light=textureLod(vapourLight,site/vec3(25.2,8.4,25.2)+vec3(.5,0.,.5),0.).rgb;
        vColor.rgb*=mix(vec3(1.),vec3(.66,.698,.753)+min(2.65*light*light,vec3(.72)),vapourBounce);
      }
      gl_Position = projectionMatrix * mvPosition;
    `);
    // Fade only the intersecting part of each parcel. The opaque depth
    // belongs to this very pose and is also used by the liquid behind it.
    shader.fragmentShader=`
      varying vec2 parcel;
      uniform sampler2D vapourDepth;
      uniform vec2 vapourClip;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(vapourClip.x>0.){
        float z=texelFetch(vapourDepth,ivec2(gl_FragCoord.xy),0).r;
        float d=vapourClip.x*vapourClip.y/(vapourClip.y-z*(vapourClip.y-vapourClip.x));
        diffuseColor.a*=smoothstep(.0,parcel.y,d-parcel.x)*smoothstep(.045,.28,parcel.x);
      }
    `);
  };
  const cloud = new Mesh(geometry,material);
  cloud.name = 'Steam plume';
  cloud.renderOrder=.5;
  vent.add(cloud);
  const colour = new Color();
  return (time: number) => {
    port.opening=valve(time);
    // Carry the pressure at emission upwards with each parcel of vapour.
    const flow = time*uptake+phase;
    let visible=false;
    for(let index=0;index<count;index++) {
      const parcel=flow+index/count;
      const age=parcel-Math.floor(parcel);
      const load=valve(time-age/uptake);
      // During a short pulse most parcels were emitted through a closed
      // valve. Collapse their quads before rasterising the smoke atlas.
      if(load===0){
        offsets.array.fill(0,index*8,index*8+8);
        colours.array.fill(0,index*16,index*16+16);
        continue;
      }
      const seed=index*2.39996+phase*11+Math.floor(parcel)*1.73;
      const release=flow-age;
      const burst=.5+.29*Math.sin(release*3.78+phase*13)+.21*Math.sin(release*6.38+bearing);
      const pressure=.73+.27*Math.sin(release*1.7+bearing);
      const drift=age*age;
      const curl=8*age-time*1.3+bearing;
      const x=-tilt*age+.39*drift*Math.sin(seed+time*.6)+.19*age*Math.sin(curl);
      const y=.019+(2.19+.45*burst)*age-.44*drift;
      const z=wind*age+drift*.36*Math.cos(seed)+.14*age*Math.cos(curl);
      const width= .14+age*(1.97+.54*Math.sin(seed)+.32*pressure);
      const angle=seed+age*(1.74+.84*Math.sin(seed));
      const cos = Math.cos(angle), sin = Math.sin(angle);
      colour.copy(warm).lerp(cool,MathUtils.smoothstep(age,.03,.68));
      const opacity=load*density*(lite?1.62:1.07)*pressure*(.32+.64*burst)
        *MathUtils.smoothstep(age,0,.068)*(1-MathUtils.smoothstep(age,.36,1));
      if(opacity>.001)visible=true;
      for(let j=index*4;j<index*4+4;j++) {
        const u=(j%4===0||j%4===3?-.5:.5)*width, v=(j%4<2?-.5:.5)*width;
        centres.setXYZ(j,x,y,z);
        offsets.setXY(j,u*cos-v*sin,(u*sin+v*cos)*(1.55-.53*age));
        colours.setXYZW(j,colour.r,colour.g,colour.b,opacity);
      }
    }
    cloud.visible=visible;
    if(visible)centres.needsUpdate = offsets.needsUpdate = colours.needsUpdate = true;
  };
}
