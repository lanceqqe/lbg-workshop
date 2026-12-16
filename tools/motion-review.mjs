// Fixed-time review in the live renderer. Pipe JPEGs to ffmpeg at FPS.
// MODE=work|return|walk|round|inspect|page|costume|machine, ROLES=1,2,4,5,7,9, PORT=5173.
import {chromium} from 'playwright-core';
import {once} from 'node:events';
import {writeFile,mkdir} from 'node:fs/promises';
const env=process.env, mode=env.MODE??'walk', roles=(env.ROLES??'1,2,4,5,7,9').split(',').map(Number);
const width=+(env.WIDTH??576),height=+(env.HEIGHT??438),fps=+(env.FPS??30);
const columns=+(env.COLS??Math.min(roles.length,3)), dir=env.REVIEW_DIR;
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({viewport:{width,height}});
  page.on('pageerror',err=>console.error(err));
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:'+(env.PORT??5173)+'/?graphics=off');
  await page.evaluate(async({mode,roles,width:w,height:h,columns,angle,detail,second,seed,fixed,zoom,absolute,profile,crop,clay})=>{
    const {PerspectiveCamera,Vector3,HemisphereLight,Mesh,PlaneGeometry,MeshStandardMaterial}=await import('/node_modules/.vite/deps/three.js');
    const {makeWorkshop}=await import('/tools/character-study.ts');
    const {loadWorkerAsset}=await import('/src/workshop/worker-rig.ts');
    const {makeRenderer}=await import('/src/render/three.ts');
    const {serviceWalk}=await import('/src/workshop/service-walk.ts');
    const {itinerary}=await import('/src/workshop/rounds.ts');
    if(seed!==null)(await import('/tools/pose-session.ts')).startShift(seed);
    const {opticalOffset}=await import('/src/workshop/views.ts');
    const camera=new PerspectiveCamera(38,w/h,.035,45);
    const {scene,pose,placards}=makeWorkshop(camera,false,await loadWorkerAsset());
    const renderer=makeRenderer(false);
    renderer.resize(w,h);
    const sheet=document.createElement('canvas');sheet.width=columns*w;sheet.height=Math.ceil(roles.length/columns)*h;
    const ctx=sheet.getContext('2d');
    const page=mode==='page',isolate=mode==='walk'||mode==='costume',close=['work','return','inspect','machine'].includes(mode);
    if(page){
      // Supersample a crop of the production camera without moving
      // the lens, lights, world units or the worker between takes.
      const [width,height,x,y,cw,ch]=crop??[w,h,0,0,w,h];
      camera.fov=Math.max(49,Math.min(62,360/Math.PI*Math.atan(1.2*height/width)));
      camera.setViewOffset(width,height,opticalOffset(width,height)+x,y,cw,ch);
    }
    placards.layout(camera,crop?.[0]??w,crop?.[1]??h);
    if(clay){
      const plaster=new MeshStandardMaterial({color:0xb1aaa2,roughness:.83,side:2});
      for(const id of roles)scene.getObjectByName('station-'+(id+1))?.getObjectByName('rigged-mechanic')?.traverse(o=>{
        if(o.isMesh&&!o.material.transparent&&!o.geometry.getAttribute('lockWeight')){
          o.material=Array.isArray(o.material)?o.material.map(()=>plaster):plaster;
        }
      });
    }
    if(!page)scene.getObjectByName('goggles').visible=false;
    const floor=new Mesh(new PlaneGeometry(30,30),new MeshStandardMaterial({color:0x514c45}));
    floor.rotation.x=-Math.PI/2;
    if(isolate)scene.add(floor,new HemisphereLight(0xfff0da,0xb3c9e5,1.22));
    const stations=roles.map((id,i)=>{
      const station=scene.getObjectByName('station-'+(id+1));
      const worker=station.getObjectByName('rigged-mechanic');
      if(mode==='machine'||page)return {id,station,worker,offset:0,focus:new Vector3(0,1.52,0),
        eye:new Vector3(0,.54,id===0?2.77:2.26).applyAxisAngle(new Vector3(0,1,0),angle??.28).multiplyScalar(zoom)};
      const initial=serviceWalk(id,0).task?.visit;
      const slot=initial&&second?serviceWalk(id,initial.end+.01).task.visit:initial;
      const start=slot?.start??({1:8,2:36.6,4:19.2,5:15,7:22,9:15.8})[id];
      const {job,heading,out}=itinerary(id);
      let end=slot?.end??(start+9),move=start;
      while(serviceWalk(id,end).release>0)end+=1/120;
      while(serviceWalk(id,move).steps.beat<.01)move+=1/120;
      let task=start+4;
      while(task<start+20&&serviceWalk(id,task).bench?.at<0)task+=1/120;
      const offset=mode==='inspect'?task:mode==='return'?end-3.1:isolate?move-.45:mode==='round'?start-.5:0;
      const side=({1:-1,2:1,4:1,5:1,7:1,9:-1})[id];
      const visit=mode==='inspect';
      const final=out.path(out.count);
      const yaw=(visit?final.yaw:heading)+side*(angle??(id===5?-.97:1.28));
      const focus=new Vector3(job.home[0]+Math.sin(heading)*.23,1.37,job.home[1]+Math.cos(heading)*.23);
      if(visit)focus.set(job.home[0]+final.x+Math.sin(final.yaw)*.21,1.35,job.home[1]+final.z+Math.cos(final.yaw)*.21);
      const eye=new Vector3(Math.sin(yaw)*1.58,visit?.46:.22,Math.cos(yaw)*1.58).multiplyScalar(zoom);
      const route=slot?.route.out??out;
      const face=route.path((route.a+route.count-route.b)/2).yaw;
      return {id,start,station,worker,offset:absolute?0:offset,eye,focus,face,other:scene.getObjectByName('station-'+(job.desk+1))};
    });
    window.capture=t=>{
      for(const [i,{id,station,worker,offset,eye,focus,other,face}] of stations.entries()){
        pose(page?id:Math.min(id,8),1,t+offset,false,0,0,detail);
        if(!page){
          const centre=close?focus.clone():worker.position.clone();
          if(!close)centre.y=mode==='costume'?1.26:.94;
          const dir=close?eye:new Vector3(1.24,.21,2.95);
          if(isolate)dir.set(3.05,.14,1.27).applyAxisAngle(new Vector3(0,1,0),(profile?face:fixed?0:worker.rotation.y)+(angle??0)).multiplyScalar(zoom);
          if(mode==='costume')dir.set(0,.29,1.53).applyAxisAngle(new Vector3(0,1,0),worker.rotation.y+(angle??.37)).multiplyScalar(zoom);
          camera.position.copy(station.localToWorld(dir.clone().add(centre)));
          camera.lookAt(station.localToWorld(centre));camera.userData.focusDistance=dir.length();
          floor.position.copy(centre);floor.position.y=station.position.y-.001;
        }
        const hidden=page?[]:scene.children.filter(n=>n!==floor&&n!==station&&(isolate||n!==other)&&n.visible&&!n.isLight);
        if(isolate)hidden.push(...station.children.filter(n=>n!==worker&&n.visible));
        if(mode==='machine'&&worker)hidden.push(worker);
        hidden.forEach(n=>n.visible=false);
        renderer.draw(scene,camera,detail);
        hidden.forEach(n=>n.visible=true);
        ctx.drawImage(renderer.canvas,w*(i%columns),h*Math.floor(i/columns));
      }
      return sheet.toDataURL('image/jpeg',.955);
    };
  },{mode,roles,width,height,columns,angle:env.ANGLE?+env.ANGLE:null,detail:+(env.DETAIL??0),second:!!env.SECOND,
    crop:env.CROP?.split(',').map(Number),clay:!!env.CLAY,
    seed:env.SHIFT?+env.SHIFT:null,fixed:!!env.FIXED,zoom:+(env.ZOOM??1),absolute:!!env.ABSOLUTE,profile:!!env.PROFILE});
  const times=env.TIMES?.split(',').map(Number)??Array.from({length:Math.round(fps*+(env.LENGTH??6))},(_,i)=>+(env.START??0)+i/fps);
  if(dir)await mkdir(dir,{recursive:true});
  for(const [i,t] of times.entries()){
    const data=await page.evaluate(t=>window.capture(t),t);
    const buffer=Buffer.from(data.split(',')[1],'base64');
    if(dir)await writeFile(dir+'/'+mode+'-'+i+'.jpg',buffer);
    else if(!process.stdout.write(buffer))await once(process.stdout,'drain');
  }
}finally{await browser.close()}
