import { DataTexture, EquirectangularReflectionMapping, HalfFloatType, DataUtils, RGBAFormat } from 'three';
import { daylight } from './daylight';

// PMREM is the low-frequency incident room, in linear radiance. Orient
// the ring in Three's equirectangular coordinates. No second specular sun.
export function workshopReflections() {
  const width=256,height=128;
  const data=new Uint16Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5)/width,v=(y+.5)/height;
    const a=(u-.5)*2*Math.PI,e=(v-.5)*Math.PI;
    const toward=Math.max(0,Math.cos(a)*daylight.sun.x+Math.sin(a)*daylight.sun.z);
    const pane=u*28%1;
    const sky=v>.52&&v<.66&&pane>.093&&pane<.925&&Math.abs(pane-.5)>.028&&Math.abs(v-.602)>.006
      ?.37+2.36*toward*toward:v>.876?.71+.087*Math.cos(11*a):.018;
    const lamp=v>.69&&v<.76&&u*10%1<.105?5.34:0;
    const warm=lamp+.093*Math.exp(-(((v-.39)/.09)**2));
    const tint=.23*toward*Math.cos(e);
    const i=(y*width+x)*4;
    data[i]=DataUtils.toHalfFloat(sky*(daylight.diffuse.r+tint)+warm);
    data[i+1]=DataUtils.toHalfFloat(sky*(daylight.diffuse.g+.5*tint)+.49*warm);
    data[i+2]=DataUtils.toHalfFloat(sky*(daylight.diffuse.b-.37*tint)+.184*warm);
    data[i+3]=DataUtils.toHalfFloat(1);
  }
  const map=new DataTexture(data,width,height,RGBAFormat,HalfFloatType);
  map.mapping=EquirectangularReflectionMapping;
  map.needsUpdate=true;
  return map;
}
