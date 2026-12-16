import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage();
  await page.routeWebSocket("**/*",()=>{});
  await page.goto('http://127.0.0.1:'+(process.env.PORT??5173)+'/?graphics=off');
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  const film=process.argv.includes('--video');
  const working=process.argv.includes('--working');
  const blink=process.argv.includes('--blink');
  const role=Number(process.env.TRADE??1);
  if(![1,2,4,5,7,9].includes(role))throw Error('Unknown worker');
  const study=process.argv.includes('--study'),bare=process.argv.includes('--bare');
  const frames=await page.evaluate(async ([studio,film,nape,role,working,blink,study,bare,angles,clay,torso,full,stride,start,joint])=>{
    const {PerspectiveCamera,Vector3,DirectionalLight,Scene,Color,HemisphereLight,Group,MeshStandardMaterial}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const {eyesClosed,serviceWalk}=await import('/tools/pose-session.ts');
    const camera=new PerspectiveCamera(42,.8,.035,45);
    const {scene,pose}=makeWorkshop(camera,false,await loadWorkerAsset());
    scene.getObjectByName('goggles').visible=false;
    const output=makeRenderer(study);
    output.resize(studio?960:640,studio?1200:800);
    const key=new DirectionalLight(study?0xfff4e7:0xffe4cb,study?2.16:2.45);
    const rim=new DirectionalLight(study?0xd4e7ff:0xffb476,study?2.45:3.6);
    const stage=study?new Scene():scene, fixture=new Group();
    const plaster=new MeshStandardMaterial({color:0xbdb6a9,roughness:.72});
    if(study){
      stage.background=new Color(0x454954);
      fixture.matrixAutoUpdate=false;
      stage.add(fixture,new HemisphereLight(0xf6f7ff,0xdac7bf,clay?.72:1.52));
    }
    if(studio||study)stage.add(key,key.target,rim,rim.target);
    // Isolate the station so railings cannot obscure the back of the coat.
    const frames=[];
    for(const id of film?[role]:nape?[7,1,5,2,4,9]:[5,1,2,4,7,9]){
      let open=start??1.45;
      if(stride){
        let time=serviceWalk(id,0).task.visit.start;
        while(serviceWalk(id,time).steps.beat<.01)time+=1/120;
        open+=time;
      }else while(eyesClosed(id,open)>.015)open+=1/30;
      pose(id===9?8:id,1,open);
      const station=scene.getObjectByName('station-'+(id+1));
      const worker=station.getObjectByName('rigged-mechanic');
      const machine=station.children.find(o=>o.userData.production);
      // Hide the machine for the costume turntable only.
      if(machine)machine.visible=false;
      const occluders=scene.children.filter(node=>node!==station && node.isGroup && node.visible);
      occluders.forEach(node=>node.visible=false);
      const head=worker.getObjectByName('head');
      const limb=joint?worker.getObjectByName(joint):undefined;
      const basis=torso||limb?worker:head;
      const shoe=joint?.endsWith('_foot');
      const arm=joint?.endsWith('_forearm');
      const tip=()=>arm?worker.worldToLocal(limb.parent.getWorldPosition(new Vector3())
        .lerp(limb.getObjectByName(joint[0]+'_hand').getWorldPosition(new Vector3()),.62)
        .lerp(limb.getWorldPosition(new Vector3()),.21)):worker.worldToLocal(limb.getWorldPosition(new Vector3()))
        .add(new Vector3(0,shoe?.03:stride?-.066:-.01,shoe?.073:stride?.0:.07));
      if(bare){
        worker.traverse(o=>{if(o.isMesh)o.visible=o.material?.name==='Skin'||o.name==='Brows and lashes'});
        for(const eye of ['Right eye','Left eye'])head.getObjectByName(eye).traverse(o=>o.visible=true);
      }
      if(clay)worker.traverse(o=>{
        if(o.isMesh&&!o.material.transparent&&!o.geometry.getAttribute('lockWeight'))
          o.material=Array.isArray(o.material)?o.material.map(()=>plaster):plaster;
      });
      const target=head.localToWorld(new Vector3(0,.072,.06));
      if(studio||study){
        const centre=limb?worker.localToWorld(tip()):torso?worker.localToWorld(new Vector3(0,1.24,0)):target;
        key.position.copy(basis.localToWorld(new Vector3(clay?1.18:.5,torso?2.16:.48,.6)));
        rim.position.copy(basis.localToWorld(new Vector3(-.46,torso?1.59:.24,-.42)));
        if(limb){
          key.position.addScaledVector(centre,1).sub(basis.getWorldPosition(new Vector3()));
          rim.position.addScaledVector(centre,1).sub(basis.getWorldPosition(new Vector3()));
        }
        key.target.position.copy(centre);rim.target.position.copy(centre);
        target.copy(head.localToWorld(new Vector3(0,.024,.096)));
        camera.fov=33;camera.updateProjectionMatrix();
      }
      if(study){
        target.copy(head.localToWorld(new Vector3(0,bare?.036:.06,.072)));
        camera.fov=bare?24:29;camera.updateProjectionMatrix();
      }
      // Fixed camera in the station, so the head actually moves against
      // the background. Keep the same focus and lamp positions in both takes.
      if(working){
        camera.position.copy(head.localToWorld(nape
          ? new Vector3(-.29,.116,-.42)
          : new Vector3(-.445,.094,.224)));
        camera.lookAt(target);
        camera.userData.focusDistance=camera.position.distanceTo(target);
      }
      const fixedEye=camera.position.clone();
      window.renderAngle=(a,time)=>{
        if(time!=null)pose(id===9?8:id,1,time);
        if(working){
          camera.position.copy(fixedEye);
          camera.userData.focusDistance=camera.position.distanceTo(target);
        }else if(study){
          const point=limb?tip():torso?new Vector3(0,full?.94:1.24,0):new Vector3(0,bare?.036:.06,.072);
          const distance=limb?(arm?1.95:shoe?1.03:.7):torso?(full?4.12:2.86):.78;
          target.copy(basis.localToWorld(point.clone()));
          camera.position.copy(basis.localToWorld(point.add(new Vector3(distance*Math.sin(a),limb?(shoe?.28:.091):torso?.18:.013,distance*Math.cos(a)))));
          camera.up.set(0,1,0).transformDirection(basis.matrixWorld);
        }else camera.position.copy(head.localToWorld(new Vector3(.55*Math.sin(a),.075,.06+.55*Math.cos(a))));
        camera.lookAt(target);
        const parent=worker.parent;
        if(study){
          camera.updateMatrixWorld(true);
          fixture.matrix.copy(parent.matrixWorld);
          fixture.matrixWorldNeedsUpdate=true;
          fixture.add(worker);
          stage.updateMatrixWorld(true);
        }
        output.draw(stage,camera);
        if(study)parent.add(worker);
        return output.canvas.toDataURL('image/jpeg',.96).split(',')[1];
      };
      if(film)return [];
      if(blink){
        let shut=0;
        while(shut<6&&eyesClosed(id,shut)<.995)shut+=1/240;
        if(shut>=6)throw Error('Missing blink for '+id);
        for(const dt of [-.14,0,.27]){
          pose(id===9?8:id,1,shut+dt);
          target.copy(head.localToWorld(new Vector3(0,.066,.112)));
          frames.push(window.renderAngle(.21));
        }
      }else for(const a of angles??(nape?[-2.04,3.14]:study?[0,.86,-1.57]:[.56,-1.16]))frames.push(window.renderAngle(a));
      if(machine)machine.visible=true;
      occluders.forEach(node=>node.visible=true);
    }
    return frames;
  },[(film&&!working&&!study)||process.argv.includes('--studio'),film,process.argv.includes('--nape'),role,working,blink,study,bare,
    process.env.ANGLES?.split(',').map(Number),process.argv.includes('--clay'),process.argv.includes('--torso')||process.argv.includes('--full'),
    process.argv.includes('--full'),process.argv.includes('--stride'),process.env.TIME?+process.env.TIME:null,process.env.JOINT]);
  const fps=Number(process.env.FPS??24),count=Number(process.env.FRAMES??144);
  const start=Number(process.env.START??0);
  if(film)for(let i=0;i<count;i++){
    const angle=process.env.ANGLE==null?-.21+.99*Math.cos(Math.PI*i/Math.max(1,count-1)):Number(process.env.ANGLE);
    const t=working||process.argv.includes('--live')?start+i/fps:null;
    const data=await page.evaluate(([a,t])=>window.renderAngle(a,t),[angle,t]);
    if(!process.stdout.write(Buffer.from(data,'base64')))await once(process.stdout,'drain');
  }
  for(const [i,data] of frames.entries())await writeFile((process.env.REVIEW_DIR??'art/review/flow')+(blink?'/blink-':process.argv.includes('--nape')?'/nape-':'/portrait-')+i+'.jpg',Buffer.from(data,'base64'));
}finally{await browser.close()}
