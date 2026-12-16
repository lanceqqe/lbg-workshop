import { Data3DTexture, LinearFilter, RGFormat, type WebGLRenderer } from 'three';
import { grids,type GasKind } from './combustion-data';
import { background } from './preparation';
import gasUrl from './combustion.bin?url';
import oilUrl from './oil-flow.bin?url';

export function combustionMap(kind:GasKind,fallback:Data3DTexture){
  const grid=grids[kind];
  const texture={value:fallback},ready={value:false};
  let loader:ReturnType<typeof background>|undefined;
  let uploaded:WebGLRenderer|undefined;
  let locked=false;
  function preload(){
    const url=new URL(kind==='oil'?oilUrl:gasUrl,location.href).href;
    loader??=background<{kind:GasKind;url:string},Uint8Array<ArrayBuffer>>(
      ()=>new Worker(new URL('./combustion-worker.ts',import.meta.url),{type:'module'}),
      {kind,url},pixels=>{
        if(!pixels||locked)return;
        const map=new Data3DTexture(pixels,grid.x*grid.tilesX,grid.y*grid.tilesY,grid.z*grid.tilesZ);
        map.name=kind==='oil'?'Bearing · fuel and soot':'Combustion · gas, heat, sky and scatter';
        if(kind==='oil')map.format=RGFormat;
        map.magFilter=map.minFilter=LinearFilter;
        map.needsUpdate=true;
        texture.value=map;
        ready.value=true;
      });
    return loader.ready;
  }
  return {
    texture,ready,preload,
    // Never switch from a procedural field halfway through a pressure front.
    lock(){locked=true;},
    upload(renderer:WebGLRenderer){
      if(ready.value&&uploaded!==renderer){
        renderer.initTexture(texture.value);
        uploaded=renderer;
      }
    },
    dispose(){
      loader?.stop();
      if(ready.value)texture.value.dispose();
      texture.value=fallback;ready.value=false;uploaded=undefined;
    },
  };
}
export type CombustionMap=ReturnType<typeof combustionMap>;
