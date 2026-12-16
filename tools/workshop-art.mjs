import { mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const destination = resolve(process.argv[2] ?? 'art/workshop.glb');
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1458, height: 820 } });
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const result = await page.evaluate(async () => {
    const { Box3, CanvasTexture, MathUtils, Mesh, PerspectiveCamera, Source, Sprite, Vector3 } = await import('/node_modules/.vite/deps/three.js');
    const { OBB } = await import('/node_modules/three/examples/jsm/math/OBB.js');
    const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
    const { makeWorkshop } = await import('/src/workshop/workshop.ts');
    const width = 1458, height = 820;
    const lens = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan(1.20 / (width / height))), 49, 62);
    const camera = new PerspectiveCamera(lens, width / height, .035, 45);
    camera.setViewOffset(width, height, -.20 * width, 0, width, height);
    const { scene, pose, placards } = makeWorkshop(camera, false);
    placards.layout(camera, width, height);
    const bench = scene.getObjectByName('work-sign-bench');
    const tray = scene.getObjectByName('work-sign-tray');
    const sign = scene.getObjectByName('work-sign');
    const moving = [], fixed = [];
    const descendants = new Set();
    tray.traverse((object) => descendants.add(object));
    sign.traverse((object) => { if (object instanceof Mesh) moving.push(object); });
    bench.traverse((object) => {
      if (object instanceof Mesh && !descendants.has(object)) fixed.push(object);
    });
    fixed.push(...tray.children.filter((object) => ['work-sign-tray-deck', 'work-sign-tray-lip'].includes(object.name)));
    function bounds(mesh) {
      mesh.geometry.computeBoundingBox();
      return new OBB().fromBox3(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    }
    let collisions = 0;
    for (let frame = 0; frame <= 360; frame++) {
      pose(4.84 + frame * .84 / 360, 1, 0);
      scene.updateMatrixWorld(true);
      const obstacles = fixed.map(bounds);
      collisions += moving.filter((object) => {
        const extent = bounds(object);
        return obstacles.some((obstacle) => extent.intersectsOBB(obstacle));
      }).length;
    }
    if (collisions) throw new Error(`Work sign overlaps its fixed housing in ${collisions} samples`);

    const feeds=[];
    scene.traverse(node=>{
      if(node.isBone || node.isSkinnedMesh || node.name==='rigged-mechanic')throw Error('Unexpected character: '+node.name);
      if(node.userData.production)feeds.push(node);
    });
    if(feeds.length!==5)throw Error('Missing production bench');
    const fixture=scene.getObjectByName('Governor · calibration jig');
    const extent=new Vector3(), jigBounds=new Box3();
    const wheels=feeds.map(machine=>machine.getObjectByName('Flywheel'));
    const rotation=new Set();
    for(let frame=0;frame<=240;frame++){
      pose(5,1,frame/24);
      jigBounds.setFromObject(fixture).getSize(extent);
      if(!(extent.length()<1.15))throw Error('Detached regulator part: '+extent.toArray());
      for(const wheel of wheels){
        if(!Number.isFinite(wheel?.rotation.z))throw Error('Invalid flywheel');
        if(frame===0)wheel.userData.start=wheel.rotation.z;
        if(Math.abs(wheel.rotation.z-wheel.userData.start)>1)rotation.add(wheel);
      }
    }
    for(const wheel of wheels)delete wheel.userData.start;
    if(rotation.size!==feeds.length)throw Error('Stalled production drive');
    // Keep a single reproducible mechanical state in the four cameras.
    const still=2.92;
    for (const [index, title] of [[0, 'About'], [5, 'Work'], [6, 'Security']]) {
      pose(index, 1, still);
      const shot = new PerspectiveCamera(lens, width / height, .035, 45);
      shot.position.copy(camera.position);
      shot.quaternion.copy(camera.quaternion);
      shot.name = title;
      scene.add(shot);
    }
    pose(5,1,still,false,0,0,1);
    const benchCamera = new PerspectiveCamera(lens,width/height,.035,45);
    benchCamera.position.copy(camera.position);
    benchCamera.quaternion.copy(camera.quaternion);
    benchCamera.name='Bench';
    scene.add(benchCamera);
    pose(5, 1, still);
    scene.remove(camera);
    // Bake the current feed state. glTF has no Three.js draw ranges.
    for (const machine of feeds) {
      const hidden = [];
      machine.traverse(node => {
        if (!node.visible) hidden.push(node);
        if (!node.isMesh) return;
        const geometry = node.geometry;
        const {start,count} = geometry.drawRange;
        if (!count) hidden.push(node);
        else if (Number.isFinite(count) && geometry.index) {
          geometry.setIndex(Array.from(geometry.index.array.slice(start,start+count)));
          geometry.setDrawRange(0,Infinity);
        }
      });
      for (const node of hidden) node.removeFromParent();
    }
    scene.getObjectByName('Window dust')?.removeFromParent();
    // Keep the entire room in the authoring file, including the retracted placards.
    const allMeshes = new Box3().setFromObject(scene).getSize(new Vector3()).toArray();
    const canvases = new Map(),images=new WeakMap(),packed=new Map();
    const sprites = [];
    scene.traverse((object) => { if (object instanceof Sprite || object.name === 'Steam plume') sprites.push(object); });
    for (const sprite of sprites) sprite.removeFromParent();
    // Discard the temporary tracing on the open project panel. Keep its
    // underlying enamel and every retracted placard for editing.
    scene.getObjectByName('Workshop tracing')?.removeFromParent();
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      for (const material of [object.material].flat()) {
        for (const key of ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap']) {
          const texture = material[key];
          if (!texture?.isDataTexture) continue;
          if (!canvases.has(texture)) {
            const { data, width, height } = texture.image;
            if(!images.has(data)){
              const canvas = new OffscreenCanvas(width, height);
              canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
              images.set(data,new Source(canvas));
            }
            const exportTexture = new CanvasTexture().copy(texture);
            exportTexture.source = images.get(data);
            canvases.set(texture, exportTexture);
          }
          material[key] = canvases.get(texture);
        }
        // glTF packs roughness into G and metalness into B. Reuse an image
        // across finishes instead of encoding a new 2K PNG per material.
        const rough=material.roughnessMap;
        if(rough&&!material.metalnessMap&&rough.image?.getContext){
          if(!packed.has(rough.image)){
            const {width,height}=rough.image;
            const canvas=new OffscreenCanvas(width,height);
            const ctx=canvas.getContext('2d',{willReadFrequently:true});
            ctx.drawImage(rough.image,0,0);
            const pixels=ctx.getImageData(0,0,width,height);
            for(let i=0;i<pixels.data.length;i+=4){
              pixels.data[i]=0;
              pixels.data[i+2]=pixels.data[i+3]=255;
            }
            ctx.putImageData(pixels,0,0);
            packed.set(rough.image,new Source(canvas));
          }
          const map=new CanvasTexture().copy(rough);
          map.source=packed.get(rough.image);
          material.roughnessMap=material.metalnessMap=map;
        }
      }
    });
    // Three.js lights point at targets. glTF lights point down local -Z.
    scene.traverse(light => {
      if (light.isSpotLight || light.isDirectionalLight) {
        light.lookAt(light.target.getWorldPosition(new Vector3()));
      }
    });
    scene.updateMatrixWorld(true);
    // The complete room is larger than Chrome's in-memory Blob budget
    // on some Macs. Keep the exporter's binary views in order and stream
    // the GLB container in bounded chunks once the PNG jobs have finished.
    const exporter=new GLTFExporter();
    let views,json,bytes;
    exporter.register(writer=>({
      afterParse(){
        writer.pending.push(Promise.all(writer.pending).then(()=>{
          views=writer.buffers.splice(0);
          json=writer.json;
          bytes=writer.byteOffset;
        }));
      },
    }));
    await exporter.parseAsync(scene,{binary:true,onlyVisible:false,maxTextureSize:2048});
    if(!json?.asset||!views?.length||!bytes||bytes!==views.reduce((sum,v)=>sum+v.byteLength,0)||bytes%4)
      throw Error('Incomplete glTF views');
    json.buffers[0].byteLength=bytes;
    const source=new TextEncoder().encode(JSON.stringify(json));
    const padded=new Uint8Array(Math.ceil(source.length/4)*4).fill(32);
    padded.set(source);
    const length=20+padded.length+8+bytes;
    const parts=[new Uint32Array([0x46546c67,2,length,padded.length,0x4e4f534a]).buffer,
      padded.buffer,new Uint32Array([bytes,0x004e4942]).buffer,...views];
    let cursor=0,index=0;
    window.readWorkshop=(offset,count)=>{
      const part=new Uint8Array(count);
      if(offset!==cursor)throw Error('Out-of-order GLB transfer');
      let to=0;
      while(to<count){
        const buffer=parts[index],size=Math.min(count-to,buffer.byteLength);
        part.set(new Uint8Array(buffer,0,size),to);
        if(size===buffer.byteLength)parts[index++]=null;
        else parts[index]=buffer.slice(size);
        to+=size;
      }
      cursor+=count;
      if(part.toBase64)return part.toBase64();
      const text=[];
      for(let i=0;i<part.length;i+=16384)text.push(String.fromCharCode(...part.subarray(i,i+16384)));
      return btoa(text.join(''));
    };
    return { bytes:length, drives:rotation.size, collisionSamples: 361, bounds: allMeshes.map((value) => Number(value.toFixed(2))) };
  });
  await mkdir(dirname(destination), { recursive: true });
  const partial=destination+'.'+process.pid+'.tmp';
  console.log('Writing',result.bytes,'bytes');
  // Avoid a second monolithic Blob or a single CDP string for a large room.
  try{
    const file=await open(partial,'wx');
    try{
      const block=3*1024*1024;
      for(let offset=0;offset<result.bytes;offset+=block){
        const encoded=await page.evaluate(([start,size])=>window.readWorkshop(start,size),
          [offset,Math.min(block,result.bytes-offset)]);
        await file.writeFile(Buffer.from(encoded,'base64'));
      }
      if((await file.stat()).size!==result.bytes)throw Error('Incomplete workshop snapshot');
    }finally{await file.close();}
    await rename(partial,destination);
  }finally{await rm(partial,{force:true});}
  console.log(`Exported ${destination}. ${result.collisionSamples} sign poses passed. ${result.drives} live drives and the regulator checked over 241 samples. Scene bounds ${result.bounds.join(' × ')} m.`);
} finally {
  await browser.close();
}
