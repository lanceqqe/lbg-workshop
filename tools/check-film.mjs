// A single invalid half-float sample can black out many pixels in the
// depth-of-field pass. Probe the actual WebGL passes at the native resolution.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
try{
  const dpr=Number(process.env.VIEW_DPR??1);
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:dpr});
  await page.routeWebSocket('**/*',()=>{});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto((process.env.DEV_URL??'http://127.0.0.1:5173/')+'?graphics=off');
  const report=await page.evaluate(async times=>{
    const {Mesh,PerspectiveCamera}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/src/workshop/workshop.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const {opticalOffset}=await import('/src/workshop/views.ts');
    const w=1440,h=900;
    const camera=new PerspectiveCamera(49,w/h,.035,45);
    const {loadTransport}=await import('/src/render/baked-light.ts');
    const {scene,pose,placards,transport}=makeWorkshop(camera,false,{lighting:await loadTransport()});
    if(!transport)throw Error('Missing indirect illumination');
    const output=makeRenderer(false);
    output.resize(w,h);
    const gl=output.canvas.getContext('webgl2');
    // Start between benches, looking clear of the four floor mirrors.
    // The inactive moving spotlight must still have a real depth sampler.
    pose(4.5,1,2.92);
    camera.position.set(-4.46,3.56,-1.54);
    camera.lookAt(-7,6.47,-11.36);
    output.prepare(scene,camera);
    output.draw(scene,camera);
    if(gl.getError()!==gl.NO_ERROR)throw Error('Invalid shadow sampler at cold start');
    const {drawingBufferWidth:width,drawingBufferHeight:height}=gl;
    const pixels=new Uint8Array(width*height*4);
    let active=false,frames=0,grid;
    const failures=[];
    // Replace only the final display transform in this isolated test page.
    const before=Mesh.prototype.onBeforeRender;
    Mesh.prototype.onBeforeRender=function(...args){
      const m=this.material;
      if(m?.uniforms?.lastFromCurrent && m.uniforms.upscale){
        const source=m.uniforms.source.value.image;
        const dest=args[0].getRenderTarget();
        grid=[source.width,source.height,dest.width,dest.height];
        if(dest.width!==width || dest.height!==height ||
           source.width<w || source.height<h ||
           m.uniforms.upscale.value!==(source.width<width||source.height<height))
          throw Error('Unexpected temporal buffers '+grid);
      }
      if(!active&&m?.uniforms?.indirect&&m?.uniforms?.halation){
        active=true;
        m.fragmentShader='bool invalid(vec4 a){return any(isnan(a))||any(isinf(a));}\n'+
          m.fragmentShader.replace('#include <tonemapping_fragment>',`
            vec4 sourcePixel=texture2D(source,tex);
            vec4 bouncePixel=texture2D(indirect,tex);
            vec4 lightPixel=texture2D(halation,tex);
            gl_FragColor=vec4(invalid(sourcePixel)?1.:0.,invalid(bouncePixel)?1.:0.,
              invalid(lightPixel)||invalid(texture2D(atmosphere,tex))||invalid(gl_FragColor)?1.:0.,1.);
            return;`);
        m.needsUpdate=true;
      }
      before.apply(this,args);
    };
    try{
      for(const detail of [0,1]){
        camera.fov=detail?49:62;
        camera.setViewOffset(w,h,opticalOffset(w,h),0,w,h);
        placards.layout(camera,w,h);
        for(const t of times)for(let id=0;id<10;id++){
          pose(id,1,t,false,0,0,detail);
          output.draw(scene,camera,detail);
          if(!active)throw Error('The HDR pipeline is unavailable on this device');
          gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          let colour=0,indirect=0,light=0;
          for(let k=0;k<pixels.length;k+=4){
            if(pixels[k])colour++;
            if(pixels[k+1])indirect++;
            if(pixels[k+2])light++;
          }
          frames++;
          if(colour+indirect+light)failures.push({id,t,detail,colour,indirect,light});
        }
      }
    }finally{Mesh.prototype.onBeforeRender=before;transport.dispose();output.dispose(scene)}
    return {width,height,grid,frames,failures};
  },(process.env.TIMES??'1.45,17.4,29.3').split(',').map(Number));
  console.log(report);
  assert.deepEqual(errors,[]);
  assert(report.grid,'Temporal resolve was not used');
  if(dpr===2)assert.deepEqual(report.grid,[2074,1296,2880,1800]);
  if(dpr===1)assert.deepEqual(report.grid,[1440,900,1440,900]);
  assert.deepEqual(report.failures,[]);
}finally{await browser.close()}
