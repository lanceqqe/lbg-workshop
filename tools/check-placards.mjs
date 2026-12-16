import { chromium } from 'playwright-core';
(async () => {
  const result=[];
  // Keep each independent sweep short even when software rendering is busy.
  for(let base=0;base<28;base+=4){
  const b = await chromium.launch({channel:'chrome'});
  const p = await b.newPage();
  await p.routeWebSocket('**/*',()=>{});
  await p.goto('http://127.0.0.1:5173/?graphics=off');
  const batch = await p.evaluate(async base => {
    const { PerspectiveCamera, Quaternion, Vector3, MathUtils } = await import('/node_modules/.vite/deps/three.js');
    const { makeWorkshop } = await import('/src/workshop/workshop.ts');
    const { setWorkshopLens } = await import('/src/workshop/views.ts');
    const camera = new PerspectiveCamera(49, 1, .035, 45);
    const { scene, pose, placards } = makeWorkshop(camera, true);
    const goggles = scene.getObjectByName('goggles');
    const plates = Array.from({length:10}, (_,i)=>scene.getObjectByName('placard-'+(i+1)));
    const placardCorners = [[-.5,.5,.077],[.5,.5,.077],[.5,-.5,.077],[-.5,-.5,.077]];
    const rims = [
      { name:'left', points:Array.from({length:32},(_,n)=>[-1.42+.70*Math.cos(n*Math.PI/16), .70*Math.sin(n*Math.PI/16), .015]) },
      // The camera now looks through the aperture. Only the metal annulus occludes the plate.
      ...Array.from({length:48},(_,n)=>{
        const arc = (r,i)=>[r*Math.cos(i*Math.PI/24),r*Math.sin(i*Math.PI/24),.075];
        return {name:'right',points:[arc(.61,n),arc(.72,n),arc(.72,n+1),arc(.61,n+1)]};
      }),
      { name:'magazine', points:[[-.10,1.14,-.34],[1.10,1.14,-.34],[1.10,.59,-.34],[-.10,.59,-.34]] },
    ];
    const project = (shape,obj,w,h) => shape.map(pt=>{
      const v = new Vector3(...pt).applyMatrix4(obj.matrixWorld).project(camera);
      return [(v.x+1)*w/2,(1-v.y)*h/2];
    });
    const overlap = (a,b) => [a,b].every(poly=>poly.every((point,i)=>{
      const next = poly[(i+1)%poly.length];
      const nx = point[1]-next[1], ny = next[0]-point[0];
      const limits = x=>x.map(p=>p[0]*nx+p[1]*ny);
      const pa=limits(a), pb=limits(b);
      return Math.max(...pa)>Math.min(...pb) && Math.max(...pb)>Math.min(...pa);
    }));
    const { corners } = await import('/src/workshop/placards.ts');
    const textCorners=corners.map(v=>v.toArray());
    const scales=plates.map((_,i)=>scene.getObjectByName('lens-'+String(i+1).padStart(2,'0')).getObjectByName('Engraved retaining scale'));
    const checks=[];
    for (const [w,h] of [[1440,900],[1024,768],[693,777],[650,750],[768,1024],[820,640],[820,480],[890,650],[320,568],[320,680],[360,740],[375,667],[414,896],[476,790],[600,800],[680,1024],[820,1180],[900,600],[1280,800],[1512,729],[1536,864],[2560,1080],[390,844],[768,820],[1024,740],[1440,820],[1920,1080],[1366,480]].slice(base,base+4)) {
      setWorkshopLens(camera,w,h);
      placards.layout(camera,w,h);
      let activeHits=0,movingHits=0,intersections=[], facing=1;
      for(let n=0;n<=900;n++){
        const pos=n/100;
        pose(pos, 1, 0, false);
        scene.updateMatrixWorld(true);
        const frames = placards.project(camera,w,h);
        if(n%100===0) {
          const front = new Vector3(0,0,1).applyQuaternion(plates[n/100].getWorldQuaternion(new Quaternion()));
          const toEye = camera.position.clone().sub(plates[n/100].getWorldPosition(new Vector3())).normalize();
          facing = Math.min(facing, front.dot(toEye));
        }
        for(const [index, plate] of plates.entries()){
          if (!plate.visible) continue;
          const frame = frames.find(candidate => candidate.index === index);
          const panel=project(placardCorners,plate,w,h);
          if (panel.every(p=>p[1]<0) || panel.every(p=>p[0]<0) || panel.every(p=>p[0]>w)) continue;
          for(const band of scales) {
            if(!band.parent.visible || !frame) continue;
            const copy=n===100*index?panel:project(textCorners,plate,w,h);
            const positions=band.geometry.attributes.position;
            for(let k=0;k<positions.count-2;k+=2) {
              const segment=[k,k+1,k+3,k+2].map(i=>new Vector3().fromBufferAttribute(positions,i).toArray());
              if(overlap(copy,project(segment,band,w,h))) {
                if(frame?.interactive) activeHits++; else movingHits++;
                if(intersections.length<6) intersections.push([pos,'scale',!!frame?.interactive,index]);
                break;
              }
            }
          }
          for(const rim of rims){
            const edge=project(rim.points,goggles,w,h);
            if(edge.every(p=>p[0]<0)||edge.every(p=>p[0]>w)||edge.every(p=>p[1]<0)||edge.every(p=>p[1]>h)) continue;
            if(overlap(panel,edge)) {
              if(frame?.interactive) activeHits++;
              else movingHits++;
              if(intersections.length<6) intersections.push([pos,rim.name,!!frame?.interactive,index]);
            }
          }
        }
      }
      // Sweep both directions of pointer parallax while approaching the bench.
      // In portrait the sign leaves the shot as soon as the camera turns toward the open movement.
      let benchClearance=Infinity;
      const sign=scene.getObjectByName('work-sign');
      for(const x of [-1,0,1]) for(let step=0;step<=40;step++) {
        const detail=step/40;
        if (w/h<1.22 && detail>.10) break;
        pose(5,1,1.45,false,x,-x,detail);
        camera.updateMatrixWorld();
        sign.updateWorldMatrix(true,false);
        for(const [sx,sy] of [[-.65,-.015],[.65,-.015],[-.65,.623],[.65,.623]]) {
          const pt=new Vector3(sx,sy,.057).applyMatrix4(sign.matrixWorld).project(camera);
          benchClearance=Math.min(benchClearance,(1-Math.abs(pt.x))*w/2,(1-Math.abs(pt.y))*h/2);
        }
      }
      checks.push({benchClearance,viewport:[w,h],activeHits,movingHits,intersections,minFacingDot:facing});
    }
    return checks;
  },base);
  await b.close();
  result.push(...batch);
  }
  if(result.length!==28)throw Error("Incomplete viewport sweep");
  console.log(JSON.stringify(result));
  if(result.some(r=>r.activeHits || r.movingHits || r.minFacingDot<.9999 || r.benchClearance<0)) process.exitCode = 1;
})().catch(err=>{console.error(err);process.exit(1);});
