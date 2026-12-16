// Compare silhouette, raking light, a travelling strip reflection and the
// actual finish. No normals, topology, camera or time change between passes.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const out=process.argv[2]??'/tmp/workshop-castings';
const width=Number(process.env.WIDTH??1920),height=Math.round(width*9/16);
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chromium'});
const time=2.92,errors=[];
const wall=(i,x,y,z)=>{
 const a=(i+.5)*Math.PI/14;
 return [(12.23-z)*Math.sin(a)-x*Math.cos(a),1.92+y,(12.23-z)*Math.cos(a)+x*Math.sin(a)-4];
};
const studies={
 guide:['work-sign-bench',5,[-.84,1.26,.458],.51],
 hinge:['work-sign-tray',5,[-.48,1.305,.03],.427],
 press:['Drawing press',7,[.12,1.51,-.052],1.37],
 screw:['Drawing press',7,[.47,1.834,-.115],.305],
 lathe:['Finial lathe',9,[-.12,1.426,.141],.791],
 mint:['Medallion press',1,[.023,1.52,0],1.309],
 wire:['Copper winding frame',2,[0,1.56,.092],1.09],
 mill:['Rolling mill',4,[.051,1.454,.034],.985],
 pump:['Duplex test pump',6,[-.736,1.35,.086],.585],
 regulator:['station-9',8,[0,1.365,.025],1.26],
 clock:['Calibration bench',5,[-1.685,1.516,.124],.684],
 drive:['Bench engine · duplex pump',0,[-.106,1.665,.1],1.829],
 tower:['central-engine',null,[0,3.247,-4],6.54],
 globe:['central-engine',null,[0,6.992,-4],2.64],
 rail:['Hall · columns and trusses',null,[0,2.65,4.502],1.51],
 window:['Leaded clerestory',null,[1.367,5.741,8.28],3.09],
 vessels:['Pattern stores and steam manifold',null,wall(0,-.109,.766,.205),1.472,0],
 chart:['Pattern stores and steam manifold',null,wall(2,.861,.787,.245),.517,2],
 shelf:['Pattern stores and steam manifold',null,wall(7,-.264,.788,.186),.654,7],
 cabinet:['Pattern stores and steam manifold',null,[5.335,2.167,5.165],.572,32/360*28-.5],
 book:['Store · book',7,[-.80,1.614,.514],.61,null,'mount'],
 case:['Store · case',7,[-.80,1.614,.514],.537,null,'mount'],
 band:['Condenser · band 1',7,[-.80,1.614,.514],.483,null,'mount'],
 meter:['Condenser · gauge 1',7,[-.80,1.614,.514],.341,null,'mount'],
 optic:['Vitrine · telescope',7,[-.80,1.614,.514],.693,null,'mount'],
 wrench:['wrench',7,[-.80,1.614,.514],.572,null,'tool'],
 driver:['driver',7,[-.80,1.614,.514],.549,null,'tool'],
 dividers:['dividers',7,[-.80,1.614,.514],.273,null,'tool'],
 drawers:['station-8',7,[-.45,.466,.305],.751],
};
const manifest={time,seed:0,width,height,chrome:browser.version(),frames:{}};
try{
 const page=await browser.newPage({viewport:{width,height}});
 await page.routeWebSocket('**/*',()=>{});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,950))});
 await page.goto((process.env.BASE_URL??'http://127.0.0.1:5173/')+'?graphics=off');
 await page.evaluate(async time=>{
   const T=await import('/node_modules/.vite/deps/three.js');
   const {makeWorkshop,makeRenderer,loadTransport}=await import('/tools/model-qa.ts');
   const {machineClock}=await import('/src/workshop/machine-clock.ts');
   const {pieces}=await import('/src/workshop/parts-index.ts');
   const {liftPart}=await import('/src/workshop/picked-part.ts');
   const camera=new T.PerspectiveCamera(43,innerWidth/innerHeight,.012,46);
   const {scene,pose,transport}=makeWorkshop(camera,false,{lighting:await loadTransport(),stills:true,clock:machineClock(0)});
   const output=makeRenderer(false);
   output.resize(innerWidth,innerHeight);output.prepare(scene,camera);
   const renderer=new T.WebGLRenderer({antialias:true});
   renderer.setSize(innerWidth,innerHeight);renderer.setClearColor(0xe8e9ea);
   const stage=new T.Scene();
   const removed=[];
   // A cutaway of the live room keeps the same object visible from the
   // rear even if the camera has passed through the adjacent machine.
   let selected=new Set(),loose;
   const shader=new T.ShaderMaterial({
    side:T.DoubleSide,
    uniforms:{pass:{value:0},angle:{value:0}},
    vertexShader:`varying vec3 n,eye;void main(){
      n=normalMatrix*normal;vec4 pos=modelViewMatrix*vec4(position,1.);
      eye=-pos.xyz;gl_Position=projectionMatrix*pos;
    }`,
    fragmentShader:`varying vec3 n,eye;uniform float pass,angle;
      void main(){
        vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
        float reflectance=max(0.,dot(normal,normalize(vec3(-.85,.49,.31))));
        vec3 r=reflect(-normalize(eye),normal);
        float strip=dot(r,vec3(cos(angle),0.,sin(angle)));
        float polished=.048+.91*exp(-560.*strip*strip)+.215*pow(1.-max(0.,dot(normal,normalize(eye))),3.);
        gl_FragColor=vec4(vec3(pass<.5?0.:pass<1.5?.066+.58*reflectance:polished),1.);
        #include <colorspace_fragment>
      }`
   });
   window.inspectShape=([name,index,point,d,bay,kind])=>{
     loose?.restore();loose=null;
     pose(index??4.5,1,time);
     scene.updateMatrixWorld(true);
     const reference=index!==null?scene.getObjectByName('station-'+(index+1)):scene;
     let objects=reference.getObjectsByProperty('name',name);
     const target=reference.localToWorld(new T.Vector3(...point));
     let original;
     if(kind){
       let found;
       for(const root of scene.children){
         if(!/^(Pattern stores|station-)/.test(root.name))continue;
         const list=[];
         root.traverse(n=>{if(n.isMesh&&n.geometry.attributes.normal)list.push(n)});
         for(const mesh of list){
           const part=pieces(mesh).find(p=>kind==='tool'?p.tool===name:p.mount?.name===name);
           if(part){found={root,list,mesh,part};break;}
         }
         if(found)break;
       }
       if(!found)throw Error('No removable '+name);
       loose=liftPart(scene,found.root,found.list,found.mesh,found.part);
       const item=loose.object;
       item.position.copy(target);
       item.quaternion.copy(reference.getWorldQuaternion(new T.Quaternion())).multiply(loose.orientation.clone().invert());
       if(kind==='mount'||found.root.name.startsWith('Pattern stores')){
         // The pieces were batched in room coordinates. Face the normal
         // of the actual bay toward the bench before the turntable spin.
         const a=Math.atan2(loose.rest.x,loose.rest.z+4);
         const bay=(Math.floor((a+Math.PI*2)*14/Math.PI)+.5)*Math.PI/14;
         item.rotation.set(0,reference.rotation.y-bay-Math.PI,0);
       }
       if(name==='dividers'){
         item.quaternion.copy(reference.getWorldQuaternion(new T.Quaternion()));
         item.rotateX(Math.PI/2);
       }
       original=item.quaternion.clone();
       objects=[item];
     }
     if(!objects.length)throw Error(name+' missing');
     const yAxis=new T.Vector3(0,1,0);
     window.look=([x,y,z])=>{
       const aim=new T.Vector3(x,y,z).normalize();
       if(bay!=null)aim.applyAxisAngle(yAxis,Math.PI+(bay+.5)*Math.PI/14);
       if(kind){
         loose.object.quaternion.copy(original).premultiply(new T.Quaternion()
           .setFromAxisAngle(yAxis,z<0?Math.PI:x>.8?-1.27:0));
         loose.object.updateMatrixWorld(true);
         aim.set(.22,.315,1).normalize();
       }
       stage.clear();selected=new Set();
       for(const obj of objects)obj.traverseVisible(node=>{
         if(!node.isMesh||!node.geometry.attributes.normal||node.isInstancedMesh)return;
         selected.add(node);const copy=new T.Mesh(node.geometry,shader);
         copy.matrixAutoUpdate=false;copy.matrix.copy(node.matrixWorld);stage.add(copy);
       });
       if(!stage.children.length)throw Error(name+' empty');
       const local=new T.Vector3(...point).addScaledVector(aim,d*1.39);
       camera.position.copy(reference.localToWorld(local));camera.lookAt(target);
       camera.userData.focusDistance=d*1.39;camera.updateMatrixWorld(true);
       return {eye:camera.position.toArray(),target:target.toArray(),meshes:stage.children.length,
         turn:kind?loose.object.quaternion.toArray():undefined};
     };
   };
   window.expose=([mode,angle])=>{
     if(mode===3){
       scene.traverse(node=>{
         if(node.visible&&(node.isMesh||node.isSprite||node.isPoints)&&!selected.has(node)){
           removed.push(node);node.visible=false;
         }
       });
       scene.userData.shadowChange=true;
       for(let i=0;i<9;i++)output.draw(scene,camera);
       const data=output.canvas.toDataURL('image/jpeg',.97).split(',')[1];
       for(const n of removed)n.visible=true;
       removed.length=0;
       return data;
     }
     shader.uniforms.pass.value=mode;shader.uniforms.angle.value=angle;
     renderer.render(stage,camera);
     return renderer.domElement.toDataURL('image/jpeg',.975).split(',')[1];
   };
   window.disposeStudy=()=>{loose?.restore();renderer.dispose();shader.dispose();transport.dispose();output.dispose(scene)};
 },time);
 for(const [id,study] of Object.entries(studies)){
   if(process.env.SHOTS&&!process.env.SHOTS.split(',').includes(id))continue;
   await page.evaluate(setup=>window.inspectShape(setup),study);
   await mkdir(out+'/'+id,{recursive:true});
   for(const [side,direction] of Object.entries({front:[.19,.25,1],back:[-.42,.295,-1],skim:[.929,.215,.249]})){
     const frame=id+'/'+side;
     const pose=await page.evaluate(d=>window.look(d),direction);
     const {frames}=manifest;
     frames[frame]={...pose,hashes:{}};
     for(const [key,mode,a] of [['outline',0,0],['clay',1,0],['stripe-a',2,-.52],['stripe-b',2,.04],['stripe-c',2,.57],['finish',3,0]]){
       const bytes=Buffer.from(await page.evaluate(params=>window.expose(params),[mode,a]),'base64');
       frames[frame].hashes[key]=createHash('sha256').update(bytes).digest('hex');
       await writeFile(out+'/'+frame+'-'+key+'.jpg',bytes);
     }
   }
   await writeFile(out+'/study.json',JSON.stringify(manifest,null,2));
   console.log(id);
 }
 await page.evaluate(()=>window.disposeStudy());
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
