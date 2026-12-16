import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene} from 'three';
import {createServer} from 'vite';

const vite=await createServer({
  configFile:false,server:{middlewareMode:true,hmr:false,watch:null},
  optimizeDeps:{noDiscovery:true},logLevel:'error',
});
try {
  const {floorWater,makeWater}=await vite.ssrLoadModule('/src/render/water.ts');
  const room=new Scene(),camera=new PerspectiveCamera(71,1.6,.035,45);
  const uniforms=floorWater(room),water=makeWater(room);
  camera.position.set(0,13,-4);
  camera.up.set(0,0,-1);
  camera.lookAt(0,0,-4);
  let target=null,passes=0,cropped=false;
  const renderer={
    domElement:{width:1440,height:900},shadowMap:{autoUpdate:true},
    getRenderTarget:()=>target,
    setRenderTarget(next){target=next;},
    render(){
      passes++;
      const {viewport,scissor,width,height}=target;
      assert(target.scissorTest && viewport.equals(scissor));
      const {x,y,z:w,w:h}=viewport;
      assert(w>0 && h>0 && w<=width/2 && h<=height/2);
      assert((x===0||x===width/2) && (y===0||y===height/2));
      const extent=uniforms.waterExtent.value[Number(x>0)+2*Number(y>0)];
      assert.equal(extent.x,2*w/width);
      assert.equal(extent.y,2*h/height);
      cropped ||= extent.x<1||extent.y<1;
    },
  };
  function frame(dt=1/30) {
    room.userData.airTime=(room.userData.airTime??0)+dt;
    camera.updateMatrixWorld(true);
    passes=0;
    water.draw(renderer,camera,1);
    water.finish(renderer);
    assert.equal(target,null);
    assert(renderer.shadowMap.autoUpdate);
    return passes;
  }
  assert.equal(frame(),4);
  assert(cropped);
  for(const dt of [1/30,1/60,1/120]){
    assert.equal(frame(dt),0);
    assert.equal(frame(dt),1);
  }
  assert.equal(frame(.08),1);
  camera.position.x+=.6;
  assert(frame()>0);
  room.userData.ruinTime=.05;
  assert(frame()>0);
  assert(frame()>0);
  room.userData.ruinTime=.35;
  assert.equal(frame(),0);
  room.userData.shadowChange=true;
  assert.equal(frame(),4);
  renderer.domElement.width=1280;
  assert.equal(frame(),4);
  room.userData.ruinTime=16;
  room.userData.debrisSettled=true;
  for(let i=0;i<30;i++)frame();
  assert.equal(frame(),0);
  water.invalidate();
  assert.equal(frame(),4);
  water.dispose();
  assert.equal(uniforms.waterMap.value,null);
  console.log('Reflection tiles, timing, motion, flash, resize and restore OK');
} finally {
  await vite.close();
}
