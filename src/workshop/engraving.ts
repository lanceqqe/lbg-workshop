import { CanvasTexture, SRGBColorSpace, type Object3D } from 'three';
import { batchDetails, box, brass, cylinder, dark, finish, group, ring } from './parts';
import { textureMaterial } from './material-maps';

// Painted enamel and a fine line of inlaid gold. Leave the type area clear for HTML.
export function enamelMap(style=0) {
  const canvas = document.createElement('canvas');
  canvas.width=1024;
  canvas.height=640;
  const ctx=canvas.getContext('2d')!;
  const wash=ctx.createRadialGradient(480,60,12,512,160,590);
  const tones=[['#544333','#302620','#19171a'],['#504c38','#203636','#101f25'],
    ['#60402f','#3b2021','#1e131b'],['#665031','#272d32','#10171c']][style];
  wash.addColorStop(0,tones[0]);
  wash.addColorStop(.6,tones[1]);
  wash.addColorStop(1,tones[2]);
  ctx.fillStyle=wash;
  ctx.fillRect(0,0,1024,640);
  ctx.lineWidth=2;
  ctx.strokeStyle='#be9255';
  ctx.strokeRect(17,17,990,606);
  for(const x of [-1,1]) for(const y of [-1,1]) {
    ctx.save();
    ctx.translate(x<0?1024:0,y<0?640:0);
    ctx.scale(x,y);
    const path=new Path2D('M 18 129 L 27 115 V 75 Q 27 27 75 27 H 150 L 164 18 M 39 83 C 59 52 80 61 69 76 C 60 87 50 66 81 52 Q 94 44 136 42 M 41 99 Q 50 69 95 68 M 36 36 L 59 42 L 42 59 Z');
    if(style===1)ctx.stroke(new Path2D('M18 144 L32 130 V68 L68 32 H153 L167 18 M42 93 V74 L74 42 H118 M32 32 H54 L32 54Z'));
    else if(style===2)ctx.stroke(new Path2D('M18 115 Q116 115 116 18 M18 97 Q96 97 96 18 M48 49 L60 49 L60 60 L48 60Z'));
    else if(style===3)ctx.stroke(new Path2D('M18 154 L34 138 V81 Q81 81 81 34 H196 L212 18 M18 66 Q65 66 65 18 M32 50 L50 32'));
    else ctx.stroke(path);
    ctx.fillStyle='#e5b570';
    ctx.fill(new Path2D('M 26 30 L 39 33 L 31 44 Z M 105 42 L 124 36 L 146 42 L 124 46 Z'));
    ctx.restore();
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

export function opticalBezel(parent:Object3D,x:number,z:number,lite:boolean) {
  const mount=group(parent,x,0,z);
  mount.name='Calibrated brass bezel';
  const bronze=textureMaterial(finish(0xe1a864,.66,.78),'cast-iron',6,1,.008);
  const gold=finish(0xe6bc78,.57,.33);
  const oxide=finish(0x443427,.51,.45);
  ring(mount,.646,.036,bronze);
  ring(mount,.612,.006,gold,0,0,.008);
  ring(mount,.683,.008,brass,0,0,-.005);
  const count=lite?48:96;
  for(let i=0;i<count;i++) {
    const a=i*Math.PI*2/count;
    const u=Math.cos(a),v=Math.sin(a);
    const long=i%(count/24)===0;
    box(mount,long?.032:.015,long?.005:.003,.003,long?gold:oxide,.646*u,.646*v,.036).rotation.z=a;
    if(i%(count/8)) continue;
    cylinder(mount,.024,.012,oxide,.647*u,.647*v,.037,16).rotation.x=Math.PI/2;
    cylinder(mount,.017,.014,gold,.647*u,.647*v,.042,12).rotation.x=Math.PI/2;
    box(mount,.029,.004,.003,dark,.647*u,.647*v,.05).rotation.z=a+.7;
  }
  batchDetails(mount,0);
}
