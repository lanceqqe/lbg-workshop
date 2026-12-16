import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, RepeatWrapping, SRGBColorSpace, type Object3D } from 'three';
import { followInput } from './manual-drive';
import { bead, machinedEnd, turned } from './foundry';
import { batchRigid, brass, cylinder, dark, edge, finish, group, place, steel } from './parts';

const half=Math.PI*.5;
const pitch=.1056;
function belting(){
  const c=document.createElement('canvas');c.width=2048;c.height=96;
  const g=c.getContext('2d')!;
  g.fillStyle='#733f25';g.fillRect(0,0,c.width,c.height);
  let seed=17;
  function rand(){seed=Math.imul(1664525,seed)+1013904223|0;return (seed>>>0)/4294967296;}
  for(let i=0;i<3900;i++){
    g.fillStyle=i%3?'rgba(34,13,6,.091)':'rgba(255,211,151,.124)';
    g.fillRect(rand()*c.width,rand()*c.height,1+rand()*39,.3+rand()*.8);
  }
  for(const y of [6,49]){
    g.fillStyle='#b2764b';g.fillRect(0,y,c.width,3);
    for(let i=0;i<c.width;i+=12){g.fillStyle='#eac689';g.fillRect(i,y+1,7,1.6);}
  }
  // A scarf and two rows of rivets make the true belt speed readable.
  g.save();g.transform(1,0,.31,1,772,0);
  g.fillStyle='#3d241a';g.fillRect(0,0,19,96);
  g.fillStyle='#d19b61';
  for(let y=8;y<54;y+=11)for(const x of [4,14]){
    g.beginPath();g.arc(x,y,2.25,0,2*Math.PI);g.fill();
  }
  g.restore();
  const map=new CanvasTexture(c);map.wrapS=map.wrapT=RepeatWrapping;
  map.colorSpace=SRGBColorSpace;map.anisotropy=8;
  const leather=finish(0xecd7b2,.027,.616);
  leather.name='Leather · laced flat drive';leather.map=map;leather.bumpMap=map;leather.bumpScale=.00055;
  return {map,leather};
}

// Equal rolling radii. Both straight runs meet the two half-wraps on
// their common external tangents. Keep the sections at tangency exact.
export function flatDrive(parent:Object3D,fly:Object3D,lite:boolean){
  const {x,y}=fly.position,z=-.462,high=.84;
  const span=Math.hypot(x,high-y),arc=Math.PI*pitch;
  const length=2*(arc+span),alpha=Math.atan2(high-y,-x)-half;
  const {map,leather}=belting();
  const pos:number[]=[],uv:number[]=[],normals:number[]=[],idx:number[]=[];
  // Cross section including four turned edges and a very slight crown.
  const profile=[[0,-.016],[.0015,-.018],[.0075,-.018],[.009,-.016],[.0096,0],
    [.009,.016],[.0075,.018],[.0015,.018],[0,.016],[0,-.016]];
  let count=0;
  function station(px:number,py:number,a:number,s:number){
    const nx=Math.cos(a),ny=Math.sin(a);
    for(let j=0;j<profile.length;j++){
      const [r,d]=profile[j],p=profile[j?j-1:profile.length-2],q=profile[(j+1)%(profile.length-1)];
      pos.push(px+(pitch+r)*nx,py+(pitch+r)*ny,z+d);
      const sx=q[1]-p[1],sy=p[0]-q[0],inv=1/Math.hypot(sx,sy);
      normals.push(nx*sx*inv,ny*sx*inv,sy*inv);
      uv.push(s/length,[.891,.918,.969,1,1.28,1.56,1.595,1.67,1.692,1.891][j]);
      if(j&&count){
        const a=count*profile.length+j,b=a-profile.length;
        idx.push(b-1,a-1,a,b-1,a,b);
      }
    }
    count++;
  }
  const n=lite?22:56;
  station(x,y,alpha,0);
  for(let i=0;i<=n;i++)station(0,high,alpha+Math.PI*i/n,span+arc*i/n);
  for(let i=0;i<=n;i++)station(x,y,alpha+Math.PI*(1+i/n),2*span+arc+arc*i/n);
  const band=new BufferGeometry();
  band.setAttribute('position',new Float32BufferAttribute(pos,3));
  band.setAttribute('uv',new Float32BufferAttribute(uv,2));
  band.setAttribute('normal',new Float32BufferAttribute(normals,3));band.setIndex(idx);
  const belt=place(parent,new Mesh(band,leather));
  belt.name='Mint · endless belt';
  followInput(belt,fly);
  const pulleys=[group(parent,x,y,z),group(parent,0,high,z)];
  for(const [i,pulley] of pulleys.entries()){
    pulley.name=i?'Mint · crown pulley':'Mint · input pulley';
    turned(pulley,[[.025,-.0235],[.041,-.0235],[.045,-.016],[.046,-.009],[.086,-.009],
      [.091,-.013],[.091,-.021],[.094,-.023],[.106,-.023],[.108,-.0215],
      [.108,-.0198],[.104,-.0193],[.105,0],[.104,.0193],[.108,.0198],[.108,.0215],
      [.106,.023],[.093,.023],[.091,.021],[.091,.013],[.086,.009],[.046,.009],
      [.041,.0235],[.025,.0235],[.025,-.0235]],steel,0,0,0,90).rotation.x=half;
    machinedEnd(pulley,.042,.025,.004,brass,0,0,-.021).rotation.x=half;
    bead(pulley,.084,.0022,edge,0,0,-.009);
    for(let j=0;j<6;j++){
      const a=j*Math.PI/3;
      cylinder(pulley,.007,.023,j?brass:dark,.065*Math.sin(a),.065*Math.cos(a),0,6).rotation.x=half;
    }
    const run=i?.311-z:.0248;
    cylinder(pulley,.0249,run+.0234,brass,0,0,(run-.0234)/2,32).rotation.x=half;
    if(i)cylinder(pulley,.029,.012,brass,0,0,-.029,6).rotation.x=half;
    batchRigid(pulley);followInput(pulley,fly);
  }
  return (angle:number)=>{
    pulleys[0].rotation.z=angle;
    pulleys[1].rotation.z=angle+half;
    map.offset.x=-(angle*pitch/length)%1;
  };
}
