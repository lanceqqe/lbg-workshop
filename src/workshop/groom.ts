import { MathUtils, Quaternion, ShaderChunk, Triangle, BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';

import { lockMotion, scalpCentreZ, scalpMaxY, scalpMinY, scalpProfile, scalpRange, type HairLock } from './groom-motion';

// Undersides of the fitted hatbands, in the same head coordinates as the locks.
const hatbands:Record<number,readonly [number,number,number]> = {
  1:[.105,.033,.019], 2:[.102,.031,.06], 4:[.101,.034,-.018],
  5:[.101,.033,-.015], 7:[.101,.034,.031], 9:[.102,.034,-.018],
};

// Inertial response in head space. The spring is driven by the actual change
// in orientation. A seek or a long pause resets the spring without a kick.
const tips=new WeakMap<Object3D,(lag:Vector3)=>void>();
export function followTips(head:Object3D,update:(lag:Vector3)=>void){tips.set(head,update)}
const springs=new WeakMap<Object3D,(t:number)=>void>();
export function settleHair(head:Object3D,time:number){
  springs.get(head)?.(time);
}
function hairSpring(head:Object3D, updateLocks:(time:number)=>void){
  const lag=new Vector3(), velocity=new Vector3();
  const last=new Quaternion(), current=new Quaternion(), delta=new Quaternion();
  let previous=-Infinity;
  springs.set(head,t=>{
    const dt=t-previous;
    if(!dt)return;
    updateLocks(t);
    head.getWorldQuaternion(current).normalize();
    if(dt<0 || dt>.18){
      lag.setScalar(0);velocity.setScalar(0);
    }else{
      delta.copy(last).invert().multiply(current);
      const steps=Math.ceil(dt*120), h=dt/steps, drive=(delta.w<0?1:-1)*.48/steps;
      for(let i=0;i<steps;i++){
        lag.x+=drive*delta.x;lag.y+=drive*delta.y;lag.z+=drive*delta.z;
        velocity.addScaledVector(lag,-235*h).multiplyScalar(Math.exp(-19*h));
        lag.addScaledVector(velocity,h).clampLength(0,.052);
      }
    }
    tips.get(head)?.(lag);
    previous=t;
    last.copy(current);
  });
}

// Cubic guides in head coordinates. Each guide carries a tapered ribbon with
// its own curl, pigment and root shadow. All fibres share one draw call.
export function groom(head:Object3D,id:number,shade:number,skin?:Mesh){
  let state=8881+id;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const jitter=()=>random()*2-1;
  const uv:number[]=[], vertices:number[]=[], colors:number[]=[];
  // Each layer contains whole fibres spread over the head. Reduce only
  // subpixel detail, keeping the root bed and the outline at all distances.
  const layers=Array.from({length:25},()=>[] as number[]);
  let strandCount=0;
  const base=new Color(shade), p=new Vector3(), last=new Vector3(), side=new Vector3();
  type XYZ=[number,number,number];
  const lateral=new Vector3();
  const guides:number[]=[], weights:number[]=[];
  const locks:HairLock[]=[];
  const [hem,bandCentre,tilt]=hatbands[id];
  function addLock(a:XYZ,b:XYZ,c:XYZ,d:XYZ,hold:number){
    const vector=(k:number)=>.125*a[k]+.375*(b[k]+c[k])+.125*d[k];
    locks.push({root:new Vector3(...a),middle:new Vector3(vector(0),vector(1),vector(2)),tip:new Vector3(...d),hold});
    return locks.length-1;
  }
  const flow=new Vector3();
  const curlByRole=id===1?.0089:id===7?.0094:id===2?.0034:id===9?.0068:id===4?.0054:.0043;
  const cutLength=id===1?.017:id===7?.021:id===9?-.005:id===4?-.019:id===2?-.009:0;
  const fullness=id===1?.010:id===7?.013:id===9?.009:id===4?.004:id===2?.007:.006;
  const face=skin?.geometry;
  const scalp=scalpProfile(face);
  // Bin the jaw triangles by height in head space,
  // after the individual jaw and cheek offsets have been applied.
  const bands=new Map<number,Map<number,Triangle[]>>();
  const binsPerMetre=100;
  if(face?.index){
    const pos=face.attributes.position, index=face.index;
    const origin=new Vector3(0,1.591,.017);
    const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i).sub(origin));
    const vertex=(i:number)=>points[index.getX(i)];
    for(let i=0;i<index.count;i+=3){
      const a=vertex(i);
      if(a.y<-.097 || a.y>.113 || a.z<.012)continue;
      const b=vertex(i+1),c=vertex(i+2),tri=new Triangle(a,b,c);
      for(let k=Math.floor(Math.min(a.y,b.y,c.y)*100)-1;k<=Math.floor(Math.max(a.y,b.y,c.y)*100)+1;k++){
        if(!bands.has(k))bands.set(k,new Map());
        const row=bands.get(k)!;
        const end=Math.floor(Math.max(a.x,b.x,c.x)*binsPerMetre);
        for(let x=Math.floor(Math.min(a.x,b.x,c.x)*binsPerMetre);x<=end;x++){
          if(!row.has(x))row.set(x,[]);
          row.get(x)!.push(tri);
        }
      }
    }
  }
  const root=new Vector3(),nearest=new Vector3();
  function plant(a:XYZ){
    root.set(...a);
    let best=Infinity;
    const row=bands.get(Math.floor(a[1]*100));
    if(!row)return;
    // Visit the root's column first. Once the next column starts beyond
    // the best Euclidean distance it cannot contain a closer triangle.
    const centre=Math.floor(root.x*binsPerMetre);
    const search=(x:number)=>{
      const tris=row.get(x);
      if(tris)for(const triangle of tris){
        triangle.closestPointToPoint(root,nearest);
        const distance=nearest.distanceToSquared(root);
        if(distance<best){
          best=distance;
          a[0]=nearest.x;a[1]=nearest.y;a[2]=nearest.z;
        }
      }
    };
    search(centre);
    for(let i=1;i<=20&&(i-1)**2<=best*binsPerMetre**2;i++){search(centre-i);search(centre+i)}
  }
  function strand(a:XYZ,b:XYZ,c:XYZ,d:XYZ,width:number,n:XYZ,wave=0,phase=random()*6.28,pigment=1,scalpAngle?:number,lock=-1,underlayer=false,
    winding?:(t:number,centre:Vector3,normal:Vector3)=>void){
    const chin=(id===1||id===9)&&a[1]<.057&&a[2]>.05;
    const brow=!chin&&a[1]<.106&&a[2]>.108;
    if(chin)plant(a);
    const order=(++strandCount*.61803398875)%1;
    const anchor=underlayer||width>.00192||order<(brow?.33:chin?.17:.09);
    const indices=layers[anchor?0:1+Math.floor((order*7.31%1)*24)];
    const start=vertices.length/3, light=pigment*(.74+random()**2*.63), curl=jitter()*width;
    const normal=new Vector3(...n).normalize(), steps=winding?26:brow?6:chin&&wave<.002?8:wave?15:8;
    lateral.set(normal.z,0,-normal.x).normalize();
    const frequency=wave?8+random()*4:7, twist=wave||(.0012+random()*.0018);
    const stray=random()<.086, radius=width*(stray?.76:1.08);
    const pinned=scalpAngle!==undefined || !!winding;
    for(let j=0;j<=steps;j++){
      const t=j/steps,u=1-t;
      const at=(i:number)=>u*u*u*a[i]+3*u*u*t*b[i]+3*u*t*t*c[i]+t*t*t*d[i];
      const roll=t*frequency+phase, bend=twist*Math.sin(t*2.7)*Math.min(1,t*3)*(stray?1.85:1);
      if(winding){
        winding(t,p,normal);
      }else if(scalpAngle===undefined){
        p.set(at(0),at(1),at(2))
          .addScaledVector(normal,curl*Math.sin(t*6+phase)+bend*Math.sin(roll))
          .addScaledVector(lateral,bend*(Math.cos(roll)+.21*Math.sin(roll*2.1)));
      }else{
        // Rotate a meridian about the part. The final turn disappears under the wrap.
        const angle=scalpAngle+.16*t*Math.sin(scalpAngle*2)-.135*t+.04*t*n[0];
        const arc=t*1.52, lift=(.0023*Math.sin(phase)+.0016*Math.cos(21*scalpAngle+2*t)
          +.005*Math.sin(t*5.2+n[0]*.63))*Math.sin(Math.PI*t);
        const across=Math.cos(angle)*Math.sin(arc)*Math.sign(n[0]);
        const up=Math.cos(angle)*Math.cos(arc);
        const part=(-.18+.043*Math.sin(3.2*scalpAngle))*up;
        p.set((.102+lift)*(across+part),.139+(.084+lift)*(up+.18*across),
          .029+(.115+lift)*Math.sin(angle));
        p.x*=1-.11*MathUtils.smoothstep(t,.76,1);
        p.z+=.12*(.029-p.z)*MathUtils.smoothstep(t,.76,1);
        normal.set(p.x/.102,(p.y-.139)/.084,(p.z-.029)/.115).normalize();
      }
      if(a[1]>.085 && a[2]>-.066 && p.y<.1){
        // Sweep locks away from the pinna and into the hairline behind it.
        const ear=MathUtils.smoothstep(Math.abs(p.x),.053,.078)
          *(1-MathUtils.smoothstep(Math.abs(p.z-.034),.009,.033))
          *(1-MathUtils.smoothstep(p.y,.049,.086));
        p.x*=1-.167*ear;
        p.z+=.005*ear*Math.tanh((p.z-.034)*120);
      }
      if(!pinned&&lock>=0&&!chin&&p.y<hem+.004){
        // Lay the hair on this skull. The rear surface changes steeply
        // below the ears. A fixed cylindrical cutoff leaves a row of
        // floating tips exactly where the nape meets the collar.
        const x=p.x,z=p.z-scalpCentreZ,r=Math.hypot(x,z);
        const skin=scalp.radiusAt(Math.atan2(z,x),p.y);
        const ear=(1-MathUtils.smoothstep(Math.abs(p.z-.039),.012,.03))*
          (1-MathUtils.smoothstep(p.y,.056,.083));
        const rear=1-MathUtils.smoothstep(p.z,.021,.049);
        const end=MathUtils.smoothstep(t,.33,.96);
        const pressed=MathUtils.smoothstep(p.y,.006,.088);
        const wave=Math.sin(phase+t*8.15);
        const loft=underlayer?.0012:(.0026+fullness*(.53+.47*pressed))*(1+.31*wave);
        const depth=loft+(stray?.0042:.0013)+.008*pressed;
        const contact=MathUtils.smoothstep(skin,.017,.024)*(1-ear);
        const wrap=contact*(rear+(1-rear)*end*.81);
        const distance=Math.max(0,r-skin-depth);
        const pull=(distance+.77*end*Math.min(Math.max(0,r-skin-.0016),loft*.83))*wrap;
        if(r>.018){p.x-=x/r*pull;p.z-=z/r*pull}
      }
      // Tuck the upper locks under the hatband. Inertia only acts on free ends.
      if(!pinned && a[1]>.085 && p.y>.082){
        const rx=id===4||id===9?.090:.084,rz=id===4||id===9?.109:.103;
        const capRadius=Math.hypot(p.x/rx,(p.z-bandCentre)/rz);
        const brim=hem+tilt*p.x+.041*(p.z-bandCentre);
        const tuck=Math.max(0,1-1/Math.max(1,capRadius))*MathUtils.smoothstep(p.y,brim-.022,brim-.002);
        p.x*=1-tuck;p.z+=tuck*(bandCentre-p.z);
      }
      if(j===0)last.set(...a).multiplyScalar(2).sub(new Vector3(...b));
      // Tangents along the centre line are independent of the side facing
      // the camera. A turned ribbon must not reverse its highlight.
      flow.subVectors(p,last).normalize();
      const taper=(.024+.976*(1-t*t))*(.18+.82*Math.min(1,t*5));
      side.crossVectors(flow,normal).normalize().multiplyScalar(radius*taper*.5);
      const brim=hem+tilt*p.x;
      // The base and section caught under the band follow the head exactly.
      const freedom=(1-MathUtils.smoothstep(p.y,brim-.042,brim-.005))*t;
      const middle=freedom*Math.sin(Math.PI*t)*.92;
      const tip=freedom*MathUtils.smoothstep(t,.22,1);
      const k=light*(.25+.72*Math.sin(t*2.31))*(chin&&id===1?.96:1);
      for(const s of [-1,1]){
        guides.push(flow.x,flow.y,flow.z,lock);
        weights.push(middle,tip,underlayer?1:0,chin?1:brow?2:pinned?3:0);
        uv.push((s+1)*.5,t);
        vertices.push(p.x+s*side.x,p.y+s*side.y,p.z+s*side.z);
        colors.push(base.r*k,base.g*k,base.b*k);
      }
      last.copy(p);
      const v=start+2*j;
      if(j)indices.push(v-2,v-1,v,v,v-1,v+1);
    }
  }
  for(const s of [-1,1]){
    // Shape a section of hair with one guide, then split its ends.
    // Centimetre-scale waves break up the silhouette before fine fibres
    // become visible. Leave a crescent around the rim of the ear.
    for(let layer=0;layer<2;layer++)for(let i=0;i<65;i++){
      const azimuth=-.54+2.143*(i+random()*.8)/65;
      const ear=Math.exp(-(((azimuth+.123)/.29)**2));
      const nape=MathUtils.smoothstep(azimuth,.28,1.42);
      const temple=1-MathUtils.smoothstep(azimuth,-.51,-.14);
      const root=.139-.026*layer+.008*jitter();
      const trim=id===1||id===9?.009:id===7?.016:.024;
      const end=.017+.056*ear+.017*layer-.006*nape-cutLength*.66+trim*temple+.007*jitter()
        +.005*Math.sin(azimuth*13+id);
      const part=Math.sin(azimuth*8+id+s*.69);
      const sweep=((id===2?.39:id===7?.27:id===4?.071:id===5?.203:.132)
        +.108*part+.05*jitter()+s*.05)*(1-.64*nape);
      const offset=random()*6.283, lift=.003*jitter()+.004*(1-layer);
      const wave=curlByRole*(.56+.62*random());
      const tone=(.82+.16*part+.33*random())*(id===1?.739:1.04);
      const ridge=part*.006*(1-.5*ear);
      const x=(angle:number)=>s*Math.cos(angle),z=(angle:number)=>-Math.sin(angle);
      const groupTip=azimuth+sweep;
      const lock=addLock([x(azimuth)*.080,root,.037+z(azimuth)*.094],
        [x(azimuth)*.101,root-.032,.033+z(azimuth)*.105],
        [x(groupTip)*.097,end+.028,.027+z(groupTip)*.099],
        [x(groupTip)*.083,end,.027+z(groupTip)*.079],
        .78+.48*random());
      for(let j=0;j<11;j++){
        const a=azimuth+.048*jitter(), tip=a+sweep+.045*jitter();
        const mid=a+.47*sweep, spread=j===7?.005:.0029;
        const crest=lift+spread*jitter(), turn=wave*Math.sin(offset);
        // The dense inner layer ends inside the outer outline and carries
        // coverage where individual filaments fall below a pixel.
        const backing=j===10;
        const lower=end+spread*(id===4?1.32:2.26)*jitter()+(backing?.014:0);
        const width=backing?.0057:j<2?.00198:j===7?.00048:.00069+.00055*random();
        const depth=backing?-.0068:.0011;
        strand([x(a)*.078,root+.003*jitter(),.037+z(a)*.092],
          [x(a)*(.097+crest+ridge+depth),root-.027,.033+z(a)*(.105+crest+depth)+turn],
          [x(mid)*(.096+crest+ridge+depth),lower+.026,.022+z(mid)*(.096+crest+depth)-turn],
          [x(tip)*(.079+crest-.009*ear),lower,.019+z(tip)*(.078+crest)+turn*.42],
          width,[x(mid),0,z(mid)],wave*(j===7?.83:.52),offset+.28*jitter(),tone*(backing?.69:1),undefined,lock,backing);
      }
    }
    // Short, feathered sideburns. Vary the lower contour by trade.
    for(let i=0;i<21;i++){
      const t=i/21, f=.0028*jitter(), z=.093-.032*t;
      const comb=.004*Math.cos(4*t+id);
      const end=(id===2?.053:id===4?.044:id===5?.041:id===7?.036:.021)
        +.022*t-cutLength*.56+.005*jitter()+.0045*Math.sin(t*10+id)+.009*(1-t)**4;
      const lock=addLock([s*.063,.12,z],[s*(.081+f),.088,z-.012],
        [s*(.078+f),.052,z+comb],[s*(.072+f),end,z-.009+f-comb*.5],1.28);
      for(let j=0;j<8;j++){
        const backing=j===7;
        const u=z+.003*jitter();
        strand([s*.065,hem+.004+.007*jitter(),u-.004],[s*(.082+f),.091,u-.001-.005*t],
          [s*(.079+f),.063,u+.005*Math.sin(t*9)+comb],
          [s*(.073+f),end+.007*jitter()+(backing?.009:0),u-.009+f-comb*.5],
          backing?.0033:.00053+random()*.00069,[s,0,.3],.00175,6*t+.35*jitter(),
          (backing?.53:1)*(id===1?.69:1),undefined,lock,backing);
      }
    }
    if(id===1||id===9){
      // Transition from the clipped temple to the fuller beard. Plant
      // short overlapping tufts on the actual cheek in front of the ear.
      const cheek=(y:number,z:number,rise:number):XYZ=>{
        const dz=z-scalpCentreZ;
        const radius=scalp.radiusAt(Math.atan2(dz,s*.071),y)+rise;
        return [s*Math.sqrt(Math.max(.0031,radius*radius-dz*dz)),y,z];
      };
      for(let bundle=0;bundle<34;bundle++){
        const z=.066+.021*random(), y=.019+.043*random();
        const phase=bundle*2.39,tip=y-.024-.014*random();
        const comb=.004+.003*Math.cos(phase);
        const lock=addLock(cheek(y,z,0),cheek(y-.009,z,.004),cheek(tip+.01,z+comb,.005),cheek(tip,z+comb,.002),.19);
        for(let j=0;j<7;j++){
          const x=z+.0023*jitter(),start=y+.0036*jitter(),end=tip+.003*jitter();
          strand(cheek(start,x,.0003),cheek(start-.007,x-.001,.0035),
            cheek(end+.01,x+.73*comb,.0056),cheek(end,x+comb,.0025),
            j===0?.00166:.00066,[s,0,.37],.00116,phase+.3*jitter(),.42+.37*random(),undefined,lock,j===0);
        }
      }
    }
    // Neighbouring fibres inherit a follicle group's sweep, then separate at the tip.
    if(id===1||id===9)for(let bundle=0;bundle<125;bundle++){
      const angle=random()*1.54, phase=random()*6.28, silver=id===1;
      const root=-.046+.067*(angle/1.54)**1.38+.012*jitter()+.005*Math.sin(angle*9+s);
      const lobe=Math.sin(11*angle+s*.84);
      const fork=silver?.018*Math.exp(-(((angle-.30)/.23)**2)):0;
      const reach=(silver?.071:.044)*(.81+.34*random()+.15*lobe)*(1-.31*angle)+fork;
      const depth=.006*jitter()+.006*lobe;
      const sweep=.008*jitter()-.011*angle+.009*Math.sin(7*angle+s);
      const pigment=(silver?.35:.51)+random()*.57+.16*lobe;
      const x=Math.sin(angle)*s,z=Math.cos(angle);
      // Short stubble is rooted. Each longer beard clump has a common bend
      // and its own inertial tail, with less travel up the cheek.
      const lock=addLock([.069*x,root,.059+.074*z],
        [.078*x,root-.24*reach,.061+.097*z+depth],
        [.078*x+s*sweep,root-.73*reach,.056+.112*z+depth],
        [.064*x+s*sweep,root-reach,.05+.096*z+depth],.21+.53*(1-angle/1.54));
      for(let h=0;h<13;h++){
        const a=angle+.046*jitter(), x=Math.sin(a)*s, z=Math.cos(a);
        const y=root+.009*jitter(), length=reach*(.84+.24*random())+.009;
        const f=depth+jitter()*.0038, turn=sweep+.005*jitter();
        const w=h<2?.00118:.00032+random()*.00044;
        strand([.069*x,y,.059+.074*z],
          [.078*x+s*turn*.28,y-length*.24,.061+.097*z+f],
          [.078*x+s*turn,y-length*.73,.056+.112*z+f],
          [.064*x+s*turn,y-length,.05+.096*z+f+.014*angle],
          w,[x,0,z],(.0023+.0018*random())*(1-.32*a),phase+.25*jitter(),pigment,undefined,lock,h===0);
      }
    }
    if(id===1||id===9)for(let i=0;i<500;i++){
      const a=random()*1.5,x=Math.sin(a)*s,z=Math.cos(a);
      const y=-.041+.064*(a/1.5)**1.5+.017*jitter(), f=jitter()*.004;
      strand([.065*x,y,.061+.072*z],[.077*x+f,y-.011,.064+.086*z],
        [.075*x,y-.026,.063+.09*z+f],[.065*x+f,y-.034-.019*random(),.06+.079*z],
        .00128,[x,0,z],.0016,random()*6,.46,undefined,-1,i%4===0);
    }
    if(id===1||id===9)for(let i=0;i<750;i++){
      const a=.32+random()*1.19,x=Math.sin(a)*s,z=Math.cos(a);
      const y=-.049+.064*(a/1.5)**1.5+.017*jitter(), l=.002+random()**2*.024;
      const f=.002*jitter();
      strand([.067*x,y,.062+.073*z],[.073*x+f,y-.002,.064+.078*z],
        [.075*x+f,y-l*.54,.063+.083*z],[.074*x+f,y-l,.063+.087*z],
        .00024+random()*.00036,[x,0,z],.00064,random()*6,.82);
    }
    if(id===2){
      // Sweep asymmetrically from a side part over the crown, under the scarf.
      for(let section=0;section<54;section++){
        const phase=section*.81;
        const tone=.85+.23*Math.cos(phase)+.24*random();
        for(let j=0;j<12;j++){
          const a=-1.43+2.86*(section+(j+random())/12)/54;
          const start:XYZ=[-.018,.139+.084*Math.cos(a),.029+.115*Math.sin(a)];
          strand(start,[s*.04,start[1],start[2]],start,start,
            j<3?.00225:.00094,[s,0,0],.0014,phase+.18*jitter(),tone,a);
        }
      }
      // A few temple curls escape the wrap. Tips remain free during a head turn.
      for(let bundle=0;bundle<3;bundle++){
        const z=.086-.008*bundle;
        const end=.017+.012*bundle+.006*s;
        const lock=addLock([s*.073,.117,z],[s*.089,.083,z+.013],
          [s*.074,.047,z-.012],[s*.078,end,z+.007],1.37);
        for(let j=0;j<12;j++){
          const drift=.002*jitter();
          strand([s*.073,.117,z],[s*.089,.083,z+.013+drift],
            [s*.074,.047,z-.012+drift],[s*.078,end+drift,z+.007+drift],
            .00079,[s,0,.2],.0034,bundle+.17*jitter(),1.15,undefined,lock);
        }
      }
      // Twist in one direction on both halves. The pin catches an uneven
      // roll of gathered hair, with the loose end tucked under the coil.
      for(let i=0;i<38;i++){
        const roll=s*(i+.48)*Math.PI/38;
        const crest=.0033*Math.sin(6*roll+.55)+.0023*Math.cos(3*roll);
        const tone=.95+.26*Math.cos(6*roll)+.143*jitter();
        for(let j=0;j<13;j++){
          const a=roll+.043*jitter(),x=Math.sin(a),y=Math.cos(a);
          const f=crest+.0018*jitter(),fly=j===10?.004:0;
          const spin=1.77+.154*Math.cos(4*a)+.048*jitter();
          const start:XYZ=[.022*x,.14+.022*y,-.064];
          strand(start,[.06*x,.134+.06*y,-.104],start,start,
            j<2?.0021:.00078+.00041*random(),[x,y,-.5],.002,a,tone,undefined,-1,j===0,
            (t,centre,normal)=>{
              const phase=a+t*(.49+spin*t*t);
              const curl=Math.sin(Math.PI*t),fold=MathUtils.smoothstep(t,.86,1);
              const r=.022+(.041+f+fly)*curl-.016*t**4;
              const u=Math.sin(phase),v=Math.cos(phase);
              const z=-.064-.105*MathUtils.smoothstep(t,.06,.96)+fold*.027-(f+fly)*curl;
              centre.set(.004+r*u,.132+.89*r*v+.004*u,z);
              normal.set(u,v,1.15-3.1*t).normalize();
            });
        }
      }
    }
  }
  // A short bed of hair follows the skin itself. It fills the roots
  // between moving locks and recedes before the loose tips of the cut.
  if(face)for(const sign of [-1,1]){
    const indices=layers[0];
    const first=vertices.length/3, columns=51, rows=18;
    for(let i=0;i<=columns;i++){
      const u=i/columns,azimuth=-.44+u*(Math.PI/2+.44);
      const ear=Math.exp(-((azimuth+.025)**2)/.085);
      const nape=MathUtils.smoothstep(azimuth,.4,1.56);
      const edge=.036+.046*ear-.010*nape-.46*cutLength+.003*Math.sin(12*azimuth+id);
      for(let j=0;j<=rows;j++){
        const t=j/rows, y=MathUtils.lerp(hem+.006,edge,t);
        const sweep=azimuth+.042*t*(1-u), x=sign*Math.cos(sweep), z=-Math.sin(sweep);
        const r=scalp.radiusAt(Math.atan2(z,x),y)+.0017+.0007*Math.cos(88*u-1.6*t);
        vertices.push(r*x,y,scalpCentreZ+r*z);
        const tone=(id===1?.40:.53)+.07*Math.cos(37*u-2.8*t)+.06*(1-t);
        colors.push(base.r*tone,base.g*tone,base.b*tone);
        uv.push(u,t);
        guides.push(0,-1,0,-1);
        weights.push(0,0,2,0);
        if(i>0&&j>0){
          const k=first+i*(rows+1)+j,l=k-rows-1;
          if(sign<0)indices.push(k,l,k-1,k-1,l,l-1);
          else indices.push(k,k-1,l,k-1,l-1,l);
        }
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setAttribute('lockGuide',new Float32BufferAttribute(guides,4));
  geometry.setAttribute('lockWeight', new Float32BufferAttribute(weights,4));
  const ends:number[]=[];
  let count=0;
  for(const layer of layers)ends.push(count+=layer.length);
  const index=vertices.length/3>65535?new Uint32Array(count):new Uint16Array(count);
  for(const [i,layer] of layers.entries())index.set(layer,ends[i]-layer.length);
  geometry.setIndex(new BufferAttribute(index,1));
  geometry.computeVertexNormals();
  // A lock splits into fine filaments where the camera can resolve them.
  // Integrate the pattern back to its mean at distance to avoid sparkling.
  const motion=lockMotion(head,locks);
  const surface=scalp.texture;
  hairSpring(id===5?head:head.parent!,motion.update);
  // Resolve the taper into multisample coverage, without a transparent
  // sorting pass or frame-to-frame alpha dithering.
  const fibre=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.835,alphaToCoverage:true});
  fibre.customProgramCacheKey=()=> 'filaments-9';
  fibre.onBeforeCompile=shader=>{
    shader.uniforms.lockMotion={value:motion.texture};
    shader.uniforms.scalpProfile={value:surface};
    shader.uniforms.hatband={value:[hem,bandCentre,tilt]};
    shader.vertexShader=`
      attribute vec4 lockGuide;
      attribute vec4 lockWeight;
      varying float vBacking;
      varying vec3 vFlow;
      varying vec3 vLock;
      uniform sampler2D lockMotion,scalpProfile;
      uniform vec3 hatband;
      float scalpRadius(vec3 p){
        float azimuth=atan(p.z-${scalpCentreZ},p.x);
        float y=(p.y-(${scalpMinY}))/(${scalpMaxY-scalpMinY});
        return texture2D(scalpProfile,vec2(azimuth*.15915494+.5,(.5+63.*y)/64.)).r*${scalpRange};
      }
    `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vLock=vec3(uv,lockWeight.w);
      vBacking=lockWeight.z;
      vec3 sway=vec3(0.);
      if(lockGuide.w>=0. && lockWeight.x+lockWeight.y>.001){
        int lock=int(lockGuide.w)*2;
        vec3 middle=texelFetch(lockMotion,ivec2(lock,0),0).xyz;
        vec3 tip=texelFetch(lockMotion,ivec2(lock+1,0),0).xyz;
        sway=middle*lockWeight.x+tip*lockWeight.y;
        vec3 moved=transformed+sway;
        float brim=hatband.x+hatband.z*moved.x;
        float clearance=min(0.,position.y-(hatband.x+hatband.z*position.x)+.0015);
        // Keep the loose section below the skirt of the cap. The rooted
        // section under it is pinned by its rest-space weight.
        moved.y=min(moved.y,brim+clearance-.0015);
        vec2 radial=moved.xz-vec2(0.,${scalpCentreZ});
        float radius=length(radial);
        float authored=length(position.xz-vec2(0.,${scalpCentreZ}));
        float gap=max(0.,scalpRadius(moved)+.00065-radius);
        // Limit the correction to the contact newly made by this motion.
        // Authored roots can lie inside the scalp on purpose.
        gap=max(0.,gap-max(0.,scalpRadius(position)+.00065-authored));
        if(lockWeight.w<.5)moved.xz+=radial*(gap/max(radius,1.e-5));
        transformed=moved;
      }
      vFlow=mat3(modelViewMatrix)*(lockGuide.xyz+sway*14.);`);
    // Two lobes along the fibre. Preserve the direction across the back
    // faces of the ribbon and soften highlights below pixel scale.
    const lighting=ShaderChunk.lights_fragment_begin.replace(/RE_Direct\( directLight,.*?;/g,call=>call+`
      {
        vec3 halfRay=normalize(geometryViewDir+directLight.direction+vec3(0.,1.e-6,0.));
        float inclination=dot(fibreTangent,halfRay);
        float primary=exp(-59.*pow(abs(inclination-.086),2.));
        float broad=exp(-19.*pow(abs(inclination+.158),2.));
        float grazing=smoothstep(-.36,.68,dot(geometryNormal,directLight.direction));
        float rim=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),3.);
        float transmission=max(0.,dot(-directLight.direction,geometryViewDir));
        reflectedLight.directDiffuse+=directLight.color*material.diffuseColor*
          (.045+.228*rim)*transmission*smoothstep(.12,.64,t);
        reflectedLight.directSpecular+=directLight.color*grazing*
          (vec3(.013,.012,.011)*primary+material.diffuseColor*.084*broad)*mix(.54,1.,clarity)*sheen;
      }`);
    shader.fragmentShader='varying vec3 vFlow; varying vec3 vLock; varying float vBacking;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      float u=vLock.x, t=vLock.y;
      float substrate=step(1.5,vBacking), filling=min(1.,vBacking);
      float axis=mix(mix(1.7,4.35,filling),83.,substrate)*u+.081*sin(11.*t+u*5.);
      float clarity=1.-smoothstep(.22,.63,fwidth(axis));
      float streak=.72*sin(6.283*axis)+.28*sin(10.61*axis+.66*t);
      float edge=min(u,1.-u);
      float footprint=max(fwidth(u),.002);
      float contour=smoothstep(-.4,.52,edge/footprint);
      float silhouette=1.-mix(.56,.31,filling)*smoothstep(.76,1.,t);
      diffuseColor.a=mix(mix(contour,1.,filling*.7)*silhouette,1.-.92*smoothstep(.91,1.,t),substrate);
      float crest=mix(.66+.39*smoothstep(0.,.33,edge),.95,smoothstep(.14,.66,footprint));
      float sheen=mix(.94,.48,filling)*(1.+.17*clarity*streak);
      if(vLock.z>2.5)sheen*=1.24;
      if(vLock.z>1.5&&vLock.z<2.5)sheen*=.56;
      diffuseColor.rgb*=mix(crest,.91,substrate)*(1.+.195*streak*clarity);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        // Soften the planar highlight on each strip by bending its normal
        // around the shaft. Average it to zero on subpixel filaments.
        vec3 tangentAlong=normalize(vFlow+vec3(1.e-7,1.e-7,0.));
        vec3 across=cross(tangentAlong,normal);
        float lobe=(2.*u-1.)*(1.-smoothstep(.19,.62,footprint))*(1.-substrate);
        normal=normalize(normal+across*lobe*.42);`)
      .replace('#include <lights_fragment_begin>',`
        vec3 fibreTangent=normalize(vFlow+vec3(0.,1.e-8,0.));
        ${lighting}`);

  };
  const hair=new Mesh(geometry,fibre);
  hair.onBeforeRender=(renderer,_scene,camera)=>{
    const depth=-p.setFromMatrixPosition(hair.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    const pixels=.109*renderer.domElement.height*camera.projectionMatrix.elements[5]/Math.max(depth,.01);
    geometry.setDrawRange(0,ends[Math.round(24*MathUtils.smoothstep(pixels,31,136))]);
  };
  hair.onBeforeShadow=()=>geometry.setDrawRange(0,ends[1]);
  hair.onAfterRender=hair.onAfterShadow=()=>geometry.setDrawRange(0,Infinity);
  fibre.addEventListener('dispose',()=>{motion.texture.dispose();surface.dispose();});
  hair.name='Combed fibres · '+id;
  head.add(hair);
}
