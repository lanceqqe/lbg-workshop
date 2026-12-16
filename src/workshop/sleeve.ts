import { cuffButton, sleeveTrim } from './sleeve-trim';
import { updateNormals } from './dynamic-normals';
import { builds } from './build';
import { Sphere, MeshBasicMaterial, DoubleSide, BufferGeometry, Float32BufferAttribute, Mesh, Quaternion, Vector3, MathUtils, type Bone, type MeshStandardMaterial } from 'three';
import { place } from './parts';

// Sweep the cut of the jacket along the solved arm. Folds compress on the inside
// of the elbow. The material coordinates stay attached to the pattern.
export function sleeve(upper: Bone, lower: Bone, hand: Bone, wool: MeshStandardMaterial, side: number, trade=5, working=false) {
  const girth=builds[trade as keyof typeof builds].arm;
  const cutRows=trade===5?142:112,cols=trade===5?68:52;
  // Turn the fabric back underneath the lip. The final row is hidden
  // inside the gauntlet, including during pronation.
  const hemDepth=[.0019,.0028,.0021,-.0004,-.0075,-.016];
  const hemInset=[.0005,.0021,.0042,.0061,.017,.031];
  const rows=cutRows+hemDepth.length,count=(rows+1)*(cols+1);
  const geometry=new BufferGeometry();
  const position=new Float32BufferAttribute(new Float32Array(count*3),3);
  const uv=[],colors=[],triangles=[];
  const pattern=new Float32Array(5*count);
  const xyz=position.array;
  const a=lower.position.length(), b=hand.position.length();
  const blouse=trade===2,shirt=blouse||trade===7;
  const start=blouse?-.086:-.079,end=a+b-(trade===5?.016:.019);
  const soft=MathUtils.smoothstep;
  const bell=(u:number)=>Math.exp(-u*u);
  const roll=trade===2?(working?.089:.073):trade===7?.146:trade===4?.131:.059;
  const guard=trade===7||trade===4;
  const along=(j:number)=>j<=cutRows?start+(end-start)*j/cutRows:end+hemDepth[j-cutRows-1];
  // Loft the individual cloth panels around the anatomical sections.
  // +X faces the crook of the arm. -side*Y points to the outer seam.
  for(let j=0;j<=rows;j++){
    const d=along(j),h=d-a,wrist=end-d;
    const inside=j>cutRows?hemInset[j-cutRows-1]:0;
    const cap=Math.sqrt(Math.max(0,1-(Math.min(0,d)/start)**2));
    const arm=d/a;
    const shoulder=bell((d-.009)/.098), upperArm=bell((arm-.45)/.355);
    const epicondyle=bell((h+.002)/.029),elbow=bell((h+.007)/.052);
    const forearm=bell((h-.078)/.073), joint=soft(h,.024,.20);
    const finish=soft(d,end-roll-.009,end-roll);
    const cuff=soft(d,end-roll-.012,end-roll+.006);
    const padded=({1:.004,2:.002,4:.000,5:.001,7:.001,9:.002} as Record<number,number>)[trade]??.001;
    const extra=padded+(girth-1)*(.052-.041*joint);
    const seam=bell((wrist-roll)/.0051);
    // The wrist is a shallow oval, the long extensor mass sits on the
    // thumb side. Keep the elbow narrower than the belly of the forearm.
    // Cut to the circumference of the deltoid, upper arm and wrist.
    // These are finished dimensions including ease. In a high reach the
    // peak of the biceps is inside the crook, not a second shoulder cap.
    const volume=blouse?.010:shirt?.006:trade===4?.003:0;
    const seamEase=volume*(.84*shoulder+.68*upperArm);
    const front=.0465+.0225*shoulder+.0064*upperArm+.0107*forearm-.0084*joint+extra+seamEase;
    const width=.0475+.0245*shoulder+.0064*upperArm+.004*epicondyle+.008*forearm-.0058*joint+extra+seamEase;
    const gauntlet=guard?(.006*bell((wrist-roll+.011)/.015)+.002*bell((wrist-.018)/.006)
      -.001*bell((wrist-.032)/.007)+.003*bell((wrist-roll+.035)/.005))*cuff:0;
    for(let i=0;i<=cols;i++){
      const u=i/cols,theta=u*2*Math.PI,x=Math.cos(theta),y=Math.sin(theta);
      const outside=-side*y;
      const frontFace=Math.max(0,x), tip=Math.max(0,-x);
      const biceps=upperArm*frontFace*frontFace;
      const point=tip*tip*bell((h+.009)/.033);
      const pronator=forearm*bell((outside-.49)/.62)*frontFace;
      const edge=bell((d-.034-.022*x-.007*y)/.0048);
      // Cloth is pulled diagonally from the shoulder seam and gathers
      // between the biceps and the top of the gauntlet. Give each arm a
      // different bias so the creases don't line up across the chest.
      const bias=side*.48+trade*.96+(working?.61:0);
      const biasDrop=.022*Math.sin(bias)+.008*Math.cos(3*theta+13*d+bias);
      // A seam can carry tension over the whole length, but a fold
      // starts at one pin and dissipates. Never draw a complete ring
      // round the arm for a stress crease.
      const furl=(p:number,w:number)=>.57*bell((p-1.42*w)/(1.46*w))-bell(p/w)+.26*bell((p+2*w)/(1.8*w));
      const pull=d-.144-.069*x+.078*outside+biasDrop;
      const stretch=d-.107+.113*x+.058*outside-.013*Math.sin(theta*2+9*d+bias);
      const bank=bell((d-.105)/.116);
      const diagonal=.0048*furl(pull,.0108)*(.44+.56*tip)+.0038*furl(stretch,.0096)*(.35+.65*outside**2);
      const hanging=.0034*furl(d-.174-.079*x+.068*outside-.02*Math.cos(2*theta+bias),.013);
      const tension=bank*(diagonal+hanging+.0021*Math.sin(3*theta-13*d+bias));
      const line=h-.025*outside+.041*x+.011*Math.sin(2*theta+12*h+bias)+.009*Math.sin(bias);
      const pinch=bell(line/.093)*(.16+.84*frontFace);
      const crest=h+.031+.071*x+.035*outside+.019*Math.cos(2*theta+bias);
      const crease=bell((line+.045)/.011)+.81*bell((line-.009)/.012)+.67*bell((line-.049)/.009)
        +.83*bell(crest/.013);
      const ridge=.0036*bell((line+.023)/.018)+.003*bell((line-.031)/.017);
      const notch=h+.024+.059*outside-.023*x+.009*Math.sin(theta+bias);
      const undercut=bell((notch+.018)/.009)*bell((outside-.58)/.44);
      const fold=pinch*(1.33*ridge-.0069*crease)-.0039*undercut
        +.0041*bell((h+.067)/.079)*furl(crest,.012);
      const grain=.00145*Math.sin(4*theta+14*d+bias)+.00105*Math.sin(6*theta-21*d-bias);
      // Fullness of a gathered linen sleeve travels from the cap into
      // two long folds. Coats are set into a tighter, flatter armhole.
      const fan=theta+.48*d+.09*Math.sin(4*theta+bias)+.37*x*Math.sin(19*d);
      const piping=bell((d-.021-.022*x-.004*y)/.0038);
      const pleat=.62*Math.sin(9*fan+13*d)+.38*Math.sin(14*fan-17*d);
      const crown=shoulder*((blouse?.0051:shirt?.0031:.0019)*pleat
        -.0021*piping+.0016*Math.sin(5*theta-19*d));
      const vent=bell((outside-.842-.68*(wrist-roll))/.056)*tip*cuff;
      const cuffEdge=.0026*seam+.0034*soft(d,end-.017,end)-inside;
      const gather=wrist-roll+.015*Math.sin(theta*2+bias)-.015*outside;
      const bunch=bell((gather-.029)/.047)*((shirt?.0055:.0036)*Math.sin(gather*124+outside*2+bias)
        +(shirt?.004:.0016)+.0027*Math.cos(7*theta+33*d+bias));
      const rollUp=blouse?cuff*(.0028+.0031*Math.cos(wrist*147-1.42*y+.39*x)
        -.0026*bell((wrist-.009)/.0048)):0;
      const rib=bell((outside-.82)/.12)*.00096;
      const capSeam=shirt?.28+.72*soft(d,-.014,.078):1;
      const ease=(grain*(.53+.47*capSeam)+fold+bunch)*(1-.9*cuff)+tension+capSeam*(crown+.0025*edge)
        +cuffEdge+rollUp+rib+gauntlet-.0028*vent;
      const triceps=.0022*tip*bell((arm-.38)/.32);
      const shape=front+.0027*biceps+.009*point+.0035*pronator+triceps+.003*tip*forearm;
      const average=width+.0028*outside*forearm+.0029*tip*elbow;
      const k=j*(cols+1)+i;
      pattern[5*k]=cap*(shape+ease+.003*cuff)*x;
      pattern[5*k+1]=cap*(average+ease+.003*cuff)*y;
      // Flexion raises the belly above the pit. Compression below it
      // deepens the two inside folds, without a moving pattern texture.
      pattern[5*k+2]=.0016*biceps+.0026*pronator-.0038*frontFace*elbow+fold*.53*x;
      pattern[5*k+3]=(fold*.39+.0011*upperArm-.0019*elbow)*y;
      // The collar and elbow pull the outside of an elevated sleeve
      // taut. The two shorter folds remain on its compressed underside.
      const dart=.0045*furl(d-.121-.115*outside+.045*x-biasDrop,.009)
        +.0039*furl(d-.154-.072*outside+.131*x+biasDrop,.012);
      pattern[5*k+4]=cap*bank*(dart-.0014-.61*tension);
      const shade=(1-.29*pinch*crease-.143*finish-.24*seam-.12*edge-.22*piping-.14*undercut
        +.082*shoulder*pleat-.3*vent+14*tension)
        *(1-.047*Math.cos(6*theta+11*d))*(1-.83*soft(inside,.002,.013));
      const rub=bell(h/.083)*tip;
      const grime=(working?.32:.12)*finish*(.55+.45*Math.sin(3*theta+22*d));
      const bleach=trade===9?(.22+crease)*pinch*(working?.81:.39):0;
      const tone=trade===7?[.13,.106,.145]:[.346,.157,.10];
      const band=guard?.115*seam:0;
      const stitch=bell((wrist-roll+.026)/.0033)+bell((wrist-.012)/.0034);
      colors.push(shade*(1+.49*rub-grime+bleach),shade*(1+.18*rub-grime+bleach),shade*(1-.1*rub-grime+bleach*.76));
      if(guard)for(let channel=0;channel<3;channel++)
        colors[colors.length-3+channel]*=1-finish*(1-tone[channel])-band+.11*stitch;
      else if(trade===9||trade===5)for(let k=0;k<3;k++){
        const braid=bell((wrist-roll+.004)/.0038)+.53*bell((wrist-roll+.014)/.0031);
        colors[colors.length-3+k]*=(1-.39*finish)+braid*[1.17,.77,.24][k];
      }
      uv.push(u,1-j/rows);
      if(i<cols&&j<rows)triangles.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1);
    }
  }
  geometry.setIndex(triangles);
  geometry.setAttribute('position',position);
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  const mesh=place(upper,new Mesh(geometry,wool));
  mesh.name='Tailored sleeve';
  // Both ends stay within one segment of the elbow in upper-arm space.
  // Include the cap and the padded allowance at maximum flexion.
  geometry.boundingSphere=new Sphere(lower.position.clone(),Math.max(a+.177,b+.102));
  const trim=sleeveTrim(mesh,wool,trade,side,{a,start,end,roll,cols,rows,cutRows});
  const settleNap=trade===5?woolNap(mesh,cutRows,cols,side):undefined;
  const buttons = Array.from({length:blouse||guard?2:3},()=>place(upper,cuffButton(trade)));
  const up = new Vector3(0,1,0), facing = new Vector3(), previous = new Vector3();
  const lift = new Vector3(), previousLift = new Vector3(), inverse = new Quaternion();
  const axis=lower.position.clone().normalize(), tangent=new Vector3(), across=new Vector3();
  const out=new Vector3(), normal=new Vector3(), center=new Vector3();
  // Contact on the inner bicep flattens the padding against the
  // armhole. Express the side of the chest in the moving sleeve frame.
  const outward=new Vector3(),front=new Vector3();
  const down=new Vector3();
  const reference=new Vector3(),cross=new Vector3();
  const flank=({1:.188,2:.155,4:.19,5:.166,7:.185,9:.17} as Record<number,number>)[trade];
  let last=-1, sag=0, velocity=0, bend=0;
  return (time:number) => {
    out.copy(hand.position).applyQuaternion(lower.quaternion).normalize();
    down.set(0,-1,0).applyQuaternion(inverse.copy(upper.quaternion).invert());
    const reach=1-soft(down.dot(axis),.21,.95);
    lift.set(-side*(.014-.007*reach),(blouse?.013:.009)-.006*reach,.003+.002*reach).applyQuaternion(inverse);
    outward.set(side,0,0).applyQuaternion(inverse);
    front.set(0,0,1).applyQuaternion(inverse);
    const origin=side*(upper.position.x+upper.parent!.position.x);
    const offset=upper.position.z+upper.parent!.position.z-.046;
    const angle=axis.angleTo(out), elapsed=time-last;
    if(elapsed===0 && previous.distanceToSquared(out)<1e-8 && previousLift.distanceToSquared(lift)<1e-8)return;
    // A damped fold follows the elbow with a short inertial lag.
    const target=.008*(angle-1.15)+.004*lift.y/.024;
    if(last<0 || elapsed<0 || elapsed>.16){sag=target;velocity=0;}
    else if(elapsed>0){
      const steps=Math.ceil(elapsed*120), dt=elapsed/steps;
      velocity-=.017*(angle-bend);
      for(let i=0;i<steps;i++){
        velocity+=(155*(target-sag)-13*velocity)*dt;
        sag+=velocity*dt;
      }
    }
    bend=angle;last=time;
    previous.copy(out);
    previousLift.copy(lift);
    normal.crossVectors(axis,out).normalize();
    // Each line of cloth gets its own length around the elbow. The
    // inside seam folds back into the crook, while the seam crossing
    // the olecranon remains taut. A circular tube swept along a rounded
    // centreline would turn inside out on the concave side of this bend.
    const half=Math.tan(Math.min(angle,2.55)*.5);
    const flex=soft(angle,.22,1.98);
    const w=.055;
    const inside=cross.crossVectors(normal,axis);
    const ux=inside.x,uy=inside.y,uz=inside.z;
    for(let j=0;j<=rows;j++){
      const d=along(j),h=d-a;
      const t=MathUtils.clamp((h+w)/(2*w),0,1);
      const bendZone=Math.abs(h)<w;
      const travel=h<0?-1:1;
      const match=1-soft(Math.abs(h),w,h>0?b-.022:a-.066);
      // The cut below the cuff is rigidly attached to the forearm.
      center.copy(lower.position).addScaledVector(h<0?axis:out,h).addScaledVector(lift,1-soft(d,-.038,.145));
      tangent.copy(h<0?axis:out);
      // The armscye stays tucked into the yoke while the sleeve
      // itself follows the humerus. Bending the cap separately about
      // world down would make its inner sections cross in a high reach.
      const seat=1-soft(d,start,.06);
      center.addScaledVector(outward,-.017*seat);
      reference.copy(normal);
      across.crossVectors(reference,tangent);
      const gather=Math.exp(-(h*h)/.009)*sag*Math.sin(91*h+side);
      const contact=soft(d,.06,.147)*(1-soft(d,a+.027,a+.124));
      for(let i=0;i<=cols;i++){
        const k=j*(cols+1)+i,px=pattern[5*k]+flex*pattern[5*k+2],py=pattern[5*k+1]+flex*pattern[5*k+3];
        const puff=1+gather*(4+46*px);
        const flatten=reach*pattern[5*k+4];
        const radius=puff+flatten/Math.max(.039,Math.hypot(px,py));
        const x=px*radius,y=py*radius;
        // Intersect the two offset seam tangents. Trim them at equal
        // distances from the intersection, then join with a Bezier arc.
        const miter=x*half;
        const margin=.016-w+.80*miter;
        const smooth=Math.max(0,.026-Math.abs(margin));
        const shift=.20*miter+Math.max(0,margin)+smooth*smooth/.104;
        let px3,py3,pz3;
        if(bendZone){
          const arc=w+shift-miter;
          const before=-miter-arc*(1-t)*(1-t),after=arc*t*t;
          px3=lower.position.x+before*axis.x+after*out.x+x*ux+y*normal.x;
          py3=lower.position.y+before*axis.y+after*out.y+x*uy+y*normal.y;
          pz3=lower.position.z+before*axis.z+after*out.z+x*uz+y*normal.z;
        }else{
          const length=travel*match*shift;
          px3=center.x+x*across.x+y*reference.x+length*tangent.x;
          py3=center.y+x*across.y+y*reference.y+length*tangent.y;
          pz3=center.z+x*across.z+y*reference.z+length*tangent.z;
        }
        if(contact){
          const side=origin+px3*outward.x+py3*outward.y+pz3*outward.z;
          const depth=offset+px3*front.x+py3*front.y+pz3*front.z;
          const gap=side-flank+Math.max(0,Math.abs(depth)-.022)**2*2.58;
          const cushion=Math.max(0,.01-Math.abs(gap));
          const lift=contact*Math.min(.024,Math.max(0,-gap)+cushion*cushion/.04);
          px3+=outward.x*lift;py3+=outward.y*lift;pz3+=outward.z*lift;
        }
        xyz[3*k]=px3;xyz[3*k+1]=py3;xyz[3*k+2]=pz3;
      }
    }
    position.needsUpdate=true;
    updateNormals(geometry);
    const n=geometry.attributes.normal;
    for(let j=0;j<=rows;j++) {
      const k=j*(cols+1);
      tangent.fromBufferAttribute(n,k).add(across.fromBufferAttribute(n,k+cols)).normalize();
      for(const i of [k,k+cols]) n.setXYZ(i,tangent.x,tangent.y,tangent.z);
    }
    // Sew each button to the outward-facing row of the finished cuff.
    // The wrist turns and the cloth is oval, so a fixed bone offset floats.
    buttons.forEach((button,i)=>{
      const j=Math.round(cutRows*(1-(.015+(guard?.028:.015)*i)/(end-start)));
      const k=j*(cols+1)+Math.round(cols*(.5+.182*side));
      facing.fromBufferAttribute(n,k).normalize();
      button.position.fromBufferAttribute(position,k).addScaledVector(facing,guard?.003:.0009);
      button.quaternion.setFromUnitVectors(up,facing);
    });
    trim();
    settleNap?.();
  };
}

// Short loose ends sewn to the moving sleeve. Reuse its local tangent frame.
function woolNap(mesh:Mesh,rows:number,cols:number,side:number){
  let seed=131+side;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const fibres=Array.from({length:720},()=>({
    k:(2+Math.floor(rand()*(rows-3)))*(cols+1)+Math.floor(rand()*cols),
    along:rand(),around:rand(),rise:.00045+.0019*rand()**2,lean:(rand()-.5)*.005,
  }));
  const geo=new BufferGeometry(), points=new Float32BufferAttribute(new Float32Array(fibres.length*9),3);
  const tint:number[]=[];
  for(let i=0;i<fibres.length;i++){
    const v=rand()>.86?.74:.2+rand()*.21;
    for(const k of [.62,.68,1])tint.push(v*k,v*k*.87,v*k*.67);
  }
  geo.setAttribute('position',points);
  geo.setAttribute('color',new Float32BufferAttribute(tint,3));
  const nap=new Mesh(geo,new MeshBasicMaterial({vertexColors:true,side:DoubleSide}));
  nap.name='Wool nap';
  geo.boundingSphere=mesh.geometry.boundingSphere;
  mesh.add(nap);
  const root=new Vector3(),u=new Vector3(),v=new Vector3(),n=new Vector3();
  return ()=>{
    const {position,normal}=mesh.geometry.attributes;
    fibres.forEach(({k,along,around,rise,lean},i)=>{
      root.fromBufferAttribute(position,k);
      u.fromBufferAttribute(position,k+1).sub(root);
      v.fromBufferAttribute(position,k+cols+1).sub(root);
      n.fromBufferAttribute(normal,k);
      root.addScaledVector(u,around).addScaledVector(v,along).addScaledVector(n,.00018);
      u.normalize().multiplyScalar(.00031);
      points.setXYZ(3*i,root.x-u.x,root.y-u.y,root.z-u.z);
      points.setXYZ(3*i+1,root.x+u.x,root.y+u.y,root.z+u.z);
      root.addScaledVector(n,rise).addScaledVector(v.normalize(),lean);
      points.setXYZ(3*i+2,root.x,root.y,root.z);
    });
    points.needsUpdate=true;
  };
}
