import {BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshStandardMaterial, SRGBColorSpace, type Object3D, type Vector2} from 'three';

// A separate inlaid scale for each retaining ring. UV follows the perimeter,
// so divisions and the engraved number travel with the lens during each change.
export function lensScale(parent:Object3D, points:Vector2[], metal:number, index:number) {
  const canvas=document.createElement('canvas');
  canvas.width=4096; canvas.height=80;
  const ctx=canvas.getContext('2d')!;
  const wash=ctx.createLinearGradient(0,0,0,80);
  for(const [y,c] of [[0,'#fff4d1'],[.06,'#453b31'],[.15,'#a89a83'],[.5,'#f5edd9'],[.84,'#afa494'],[.92,'#3a3128'],[1,'#fff8cf']] as const) wash.addColorStop(y,c);
  ctx.fillStyle=wash;
  ctx.fillRect(0,0,4096,80);
  let seed=731+index;
  const random=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  for(let i=0;i<3300;i++){
    ctx.fillStyle=random()<.5?'#fffcdf39':'#21190836';
    ctx.fillRect(random()*4096,random()*80,random()*130,.35+random()*.85);
  }
  const step=4096/(144+index*16);
  for(let j=0;j<144+index*16;j++){
    const x=j*step, major=j%4===0;
    const length=major?36:(j%2?11:20);
    ctx.fillStyle='#fff8d0';
    ctx.fillRect(x+2,10,major?6:4,length);
    ctx.fillStyle='#241b14';
    ctx.fillRect(x,9,major?6:4,length);
    if(major && index%3===1)ctx.fillRect(x,55,7,7);
    if(major && index%3===2)ctx.fillRect(x+10,9,3,31);
  }
  // Find the two lower corners of the actual contour, including oval glass.
  for(const side of [-1,1]){
    let best=Infinity, x=0;
    points.forEach((p,i)=>{
      if(p.x*side<=0 || p.y>=0) return;
      const score=Math.abs(Math.abs(p.x)+p.y+.047);
      if(score<best) { best=score; x=4096*i/points.length; }
    });
    ctx.save(); ctx.translate(x,40);
    ctx.fillStyle='#32271e'; ctx.fillRect(-92,-31,184,62);
    ctx.strokeStyle='#fff3c2'; ctx.lineWidth=2; ctx.strokeRect(-89,-28,178,56);
    ctx.font='bold 49px Georgia'; ctx.textAlign='center'; ctx.fillStyle='#fff5c9';
    ctx.fillText(['I','II','III','IV','V','VI','VII','VIII','IX','X'][index],0,17);
    for(const s of [-1,1]){
      ctx.beginPath();ctx.arc(s*70,0,5,0,2*Math.PI);ctx.fill();
    }
    ctx.restore();
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace; map.anisotropy=4;
  const mat=new MeshStandardMaterial({map,color:metal,metalness:.5,roughness:.37,
    emissive:metal,emissiveMap:map,emissiveIntensity:1.28});
  const geometry=new BufferGeometry(), pos=[],uv=[],triangles=[];
  for(let i=0;i<=points.length;i++){
    const p=points[i%points.length];
    for(const r of [.939,.998]) {
      pos.push(p.x*r,p.y*r,.017);
      uv.push(i/points.length,r===.939?1:0);
    }
    const k=i*2;
    if(i<points.length) triangles.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const band=new Mesh(geometry,mat);
  band.name='Engraved retaining scale';
  parent.add(band);
}
