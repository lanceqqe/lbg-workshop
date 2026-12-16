// Take one deterministic snapshot of the live room for indirect transport.
// First-bounce direct lighting and moving shadows are still evaluated on site.
import {chromium} from 'playwright-core';

export async function captureRoom(destination) {
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
  try {
    const page=await browser.newPage({viewport:{width:1458,height:820}});
    await page.routeWebSocket('**/*',()=>{});
    await page.goto((process.env.BASE_URL??'http://127.0.0.1:5173/')+'?graphics=off');
    const download=page.waitForEvent('download',{timeout:90000});
    const result=await page.evaluate(async()=>{
      const {PerspectiveCamera,Vector3,Color}=await import('/node_modules/.vite/deps/three.js');
      const {makeWorkshop}=await import('/src/workshop/workshop.ts');
      const {towerCenter,terraces}=await import('/src/workshop/views.ts');
      const {daylight}=await import('/src/workshop/daylight.ts');
      const camera=new PerspectiveCamera(60,1458/820,.035,45);
      const {scene,pose}=makeWorkshop(camera,false);
      // A midpoint parks the moving fill and all hanging panels. Rotating
      // parts are represented by their solid masses in the indirect bake.
      for(let j=0;j/60<2.92;j++)pose(4.5,1,j/60);
      pose(4.5,1,2.92);
      camera.visible=false;
      for(let i=1;i<=10;i++)scene.getObjectByName('placard-'+i).parent.visible=false;
      scene.getObjectByName('work-sign-tray').visible=false;
      scene.updateMatrixWorld(true);
      const lamps=[],materials=[],faces=[],seen=new Map();
      const p=new Vector3(),centre=new Vector3(),temp=new Color();
      let glass,triangles=0,emitters=0,suns=0;
      // The first lamp is the sky boundary condition. A negative range
      // identifies the parallel sun. No inverse-square or cone falloff.
      lamps.push(...daylight.diffuse.toArray(),-1,...daylight.direct.clone().multiplyScalar(daylight.irradiance).toArray(),0,
        ...daylight.sun.toArray(),0);
      // Reflections should see the cloth or timber colour, not the white
      // multiplier used with a diffuse or emissive texture in Three.
      const averages=new Map();
      const tint=map=>{
        if(!map?.image)return new Color(1,1,1);
        if(averages.has(map))return averages.get(map);
        const image=map.image;
        const data=image.data??image.getContext?.('2d')?.getImageData(0,0,image.width,image.height).data;
        if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray))return new Color(1,1,1);
        const colour=new Color(0,0,0);
        const stride=4*Math.max(1,Math.floor(data.length/65536));
        let n=0;
        for(let i=0;i<data.length;i+=stride){
          colour.add(temp.setRGB(data[i]/255,data[i+1]/255,data[i+2]/255,map.colorSpace));
          n++;
        }
        averages.set(map,colour.multiplyScalar(1/n));
        return colour;
      };
      const axis=new Vector3();
      const light=(node,range,watts)=>{
        const pos=node.getWorldPosition(p),rgb=node.color;
        if(node.isSpotLight)node.target.getWorldPosition(axis).sub(pos).normalize();
        else axis.set(0,0,0);
        const outer=node.isSpotLight?Math.cos(node.angle):-2;
        const inner=node.isSpotLight?Math.cos(node.angle*(1-node.penumbra)):-1;
        lamps.push(...pos.toArray(),range,rgb.r*watts,rgb.g*watts,rgb.b*watts,outer,...axis.toArray(),inner);
      };
      scene.traverseVisible(node=>{
        if(node.isBone||node.isSkinnedMesh)throw Error('A character is attached to the workshop');
        if(node.isSpotLight||node.isPointLight){
          if(node.name==='Reflected task light')return;
          if(node.map){
            if(node.name!=='Window · arched panes')throw Error('Unexpected portal');
            const axis=node.getWorldPosition(new Vector3()).sub(node.target.getWorldPosition(new Vector3())).normalize();
            if(axis.distanceTo(daylight.sun)>1e-6||node.intensity!==daylight.irradiance)throw Error('Inconsistent sunlight');
            suns++;return;
          }
          // Integrate an average working shift, independent of the selected
          // HTML section.
          const fixed=node.name.startsWith('Task light')?.63:node.name.startsWith('Bench light')
            ? node.intensity*2.7:node.intensity;
          if(fixed>0)light(node,node.distance,fixed);
          return;
        }
        if(!node.isMesh||Array.isArray(node.material))return;
        const m=node.material,geo=node.geometry;
        if(!m.color||m.transparent||!geo.attributes.position||geo.drawRange.count===0)return;
        if(!geo.boundingSphere)geo.computeBoundingSphere();
        centre.copy(geo.boundingSphere.center).applyMatrix4(node.matrixWorld);
        const size=geo.boundingSphere.radius*node.matrixWorld.getMaxScaleOnAxis();
        if(size<.012||size>23||centre.y-size>8.3||centre.y+size<-.2||
          Math.hypot(centre.x,centre.z-towerCenter.z)-size>12.85)return;
        if(!seen.has(m)){
          const id=materials.length/8;
          const pane=m.name.startsWith('Crown glass');
          seen.set(m,id);
          const glow=m.emissive?m.emissive.clone().multiplyScalar(m.emissiveIntensity):m.color.clone();
          const albedo=m.color.clone();
          if(!pane){
            albedo.multiply(tint(m.map));
            glow.multiply(tint(m.isMeshBasicMaterial?m.map:m.emissiveMap));
          }
          if(m.isMeshBasicMaterial)glow.multiplyScalar(2.4);
          if(glow.r+glow.g+glow.b>.14)emitters++;
          if(pane)glass=m.map.image;
          materials.push(...albedo.toArray(),m.metalness??0,...glow.toArray(),pane?-1:m.roughness??1);
        }
        const start=geo.drawRange.start,limit=Math.min(geo.index?.count??geo.attributes.position.count,start+geo.drawRange.count);
        const count=Math.floor((limit-start)/3);
        if(!count)return;
        faces.push({node,start,count,mat:seen.get(m)});
        triangles+=count;
      });
      if(!glass||!triangles||suns!==1||lamps.length<=12)throw Error('Missing workshop geometry, lamps or glass');
      const vertices=new Float32Array(triangles*3*4);
      const ids=new Uint32Array(triangles);
      let cursor=0;
      for(const {node,start,count,mat} of faces){
        const {index,attributes}=node.geometry;
        const pane=materials[mat*8+7]<0;
        ids.fill(mat,cursor/12,cursor/12+count);
        for(let i=start;i<start+3*count;i++){
          const v=index?index.getX(i):i;
          p.fromBufferAttribute(attributes.position,v).applyMatrix4(node.matrixWorld);
          vertices[cursor++]=p.x;vertices[cursor++]=p.y;vertices[cursor++]=p.z;
          // Two exact 11-bit UV components fit into a single float.
          vertices[cursor++]=pane?Math.round(attributes.uv.getX(v)*2047)+2048*Math.round((1-attributes.uv.getY(v))*2047):0;
        }
      }
      if(!vertices.every(Number.isFinite))throw Error('Non-finite vertex in the capture');
      const pixels=glass.getContext('2d').getImageData(0,0,glass.width,glass.height).data;
      const info=new Uint32Array([0x4c424732,triangles,materials.length/8,lamps.length/12,glass.width,glass.height,0,0]);
      const levels=new Float32Array([...terraces.map(t=>t.outer),...terraces.map(t=>t.floor),...towerCenter.toArray(),0]);
      const blob=new Blob([info,levels,vertices,ids,new Float32Array(materials),new Float32Array(lamps),pixels]);
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download='workshop.geometry';
      link.click();
      return {sun:daylight.sun.toArray(),suns,meshes:faces.length,triangles,materials:materials.length/8,emitters,lights:lamps.length/12,bytes:blob.size};
    });
    const data=await download;
    await data.saveAs(destination);
    console.log('Captured Three.js room',result);
  } finally {await browser.close()}
}
