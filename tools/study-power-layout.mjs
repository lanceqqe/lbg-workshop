// Block in two routing options on the untouched workshop. These copper
// centreline studies have correct depth and occlusion, no simulation.
export async function layoutStudy(scene,variant){
 const T=await import('/node_modules/.vite/deps/three.js');
 const material=new T.MeshStandardMaterial({color:0xbd6131,metalness:.66,roughness:.35,emissive:0x673819});
 const p=(angle,r,y)=>new T.Vector3(r*Math.sin(angle),y,r*Math.cos(angle)-4);
 const pipe=(a,b,r=.052)=>{
  const v=b.clone().sub(a);
  if(v.length()<.004)return;
  const n=new T.Mesh(new T.CylinderGeometry(r,r,v.length(),12),material);
  n.position.lerpVectors(a,b,.5);n.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
  scene.add(n);
 };
 const ring=(r,y)=>{
   const hoop=new T.Mesh(new T.TorusGeometry(r,.072,16,176),material);
   hoop.position.set(0,y,-4);hoop.rotation.x=Math.PI/2;scene.add(hoop);
 };
 if(variant==='plinth')ring(2.24,.386);
 else {ring(4.04,.495);ring(6.19,1.07);pipe(p(-1.56,2.24,.386),p(-1.56,4.04,.495));pipe(p(-1.46,4.04,.495),p(-1.46,6.19,1.07));}
 for(const index of [1,2,3,5,8,10]){
   const table=scene.getObjectByName('station-'+index);
   const end=table.localToWorld(new T.Vector3(index===1?.018:[3,5].includes(index)?-.693:.693,index===1?1.722:1.506,-.57));
   const d=Math.hypot(end.x,end.z+4);
   const a=Math.atan2(end.x,end.z+4);
   const start=variant==='plinth'?p(a,2.24,.386):d>6?p(a,6.19,1.07):p(a,4.04,.495);
   const mid=end.clone();mid.y=start.y;
   pipe(start,mid,.044);pipe(mid,end,.044);
 }
}
