import { bridleMaterial, shoulderBrace } from './braces';
import { fabric } from './textiles';
import { headwear } from './millinery';
import { neckerchief } from './neckerchief';
import type { CapturedArm } from './worker-motion';
import { elbowAngle, limitJoint } from './joint-limit';
import { bodyWidth } from './footprints';
import { widthAt, depthAt } from './build';
import { bead, bend, casting, turned } from './foundry';
import { grippingGlove } from './work-leather';
import { groom } from './groom';
import { beltKit } from './belt-kit';
import { apronPanel } from './apron';
import { textureMaterial } from './material-maps';
import { BoxGeometry, MathUtils, PlaneGeometry, CatmullRomCurve3, Mesh, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type Object3D } from 'three';
import { batchDetails, box, brass, cylinder, dark, finish, group, place } from './parts';
import type { Trade } from './bench-mechanism';

export const trades = {
  1:{name:'Medallist', coat:0x997c73, hair:0xaaa398, hat:0x332637, skin:0xd9a17f, height:1.014},
  2:{name:'Coil winder', coat:0x28595a, hair:0x723820, hat:0x8b3341, skin:0xe0aa8c, height:.943},
  4:{name:'Roller', coat:0xc09774, hair:0x341f17, hat:0x6a2228, skin:0x995d42, height:1.067},
  7:{name:'Printer', coat:0x694253, hair:0x2d2422, hat:0x273d31, skin:0xc79578, height:.972},
  9:{name:'Turner', coat:0x667fa2, hair:0x593320, hat:0x26324a, skin:0xb77655, height:1.038},
};

const hide=textureMaterial(finish(0x46272a,.06,.72),'leather',2,2,.026);
const tweed=textureMaterial(finish(0x493826,.02,.9),'tweed',3,2,.016);

export function outfit(worker:Object3D,head:Object3D,chest:Object3D,id:Trade,lite:boolean,face?:Mesh) {
  const role=trades[id];
  worker.scale.set(bodyWidth[id],role.height,bodyWidth[id]);
  const crown=group(head,0,lite?.097:0,lite?-.035:0);
  crown.name=role.name;
  const hair=finish(role.hair,.01,.92), felt=tweed.clone();
  felt.color.setHex(role.hat);
  const leather=fabric(hide.clone(),'hide',1,2.4,.81);
  leather.name='Harness hide';
  leather.color.setHex(id===4?0x864325:id===1?0x543227:id===7?0x332430:0x46272a);
  const band=finish(id===2?0xce8f49:0xb2844c,.36,.47);
  const sphere=new SphereGeometry(1,36,24);
  if(lite){
    const glass=finish(0x274447,.48,.14);
    function oval(mat:typeof hair,x:number,y:number,z:number,a:number,b:number,c:number) {
      const part=place(crown,new Mesh(sphere,mat),x,y,z);
      part.scale.set(a,b,c);
      return part;
    }
    oval(hair,0,.094,-.017,.094,.097,.077);
    for(const side of [-1,1]){
      oval(hair,side*.078,.088,.038,.019,.056,.047).rotation.x=-.19;
      if(id===1 || id===9) {
        oval(hair,side*.043,-.016,.103,.032,.048,.037).rotation.z=side*.39;
        oval(hair,side*.017,-.006,.143,.024,.009,.011).rotation.z=-side*.29;
      }
    }
    if(id===1){
      // Tall rounded bowler, rolled brim and silver forked beard.
      // Open crown. A complete ellipsoid cuts into the silver locks and
      // paints a black stripe below the brim at the back of the skull.
      const bowler=turned(crown,[[.105,.14],[.114,.151],[.114,.177],[.111,.208],
        [.10,.235],[.084,.257],[.059,.274],[.028,.282],[0,.284]],felt,0,0,.036,56);
      bowler.scale.z=1.165;
      cylinder(crown,.103,.011,leather,0,.133,.036,48).scale.z=1.16;
      oval(felt,0,.147,.038,.153,.014,.166);
      cylinder(crown,.116,.027,leather,0,.168,.036,64).scale.z=1.17;
      for(const side of [-1,1]) oval(hair,side*.018,-.052,.108,.03,.058,.038).rotation.z=-side*.2;
    } else if(id===2) {
      const bun=oval(hair,0,.139,.029,.101,.080,.113);
      bun.rotation.z=-.08;
      oval(hair,0,.132,-.103,.073,.07,.061);
      // Layered, bias-cut head wrap with a rolled edge and side knot.
      const wrap=turned(crown,[[.098,.110],[.106,.113],[.108,.121],[.106,.13],[.109,.141],
        [.106,.154],[.096,.16]],felt,0,0,.032,52);
      wrap.scale.z=1.16;
      wrap.rotation.z=.057;
      for(const y of [.115,.14,.153]){
        const welt=bead(crown,.107,.0019,y===.115?band:felt,0,y,.032);
        welt.rotation.set(Math.PI/2,.057,0);welt.scale.y=1.16;
      }
      oval(felt,-.097,.134,.014,.019,.028,.028).rotation.x=.55;
      for(const side of [-1,1])oval(felt,side*.029,.105,-.124,.032,.048,.019).rotation.z=-side*.51;
    } else if(id===4) {
      oval(felt,0,.158,.038,.119,.086,.14);
      cylinder(crown,.12,.044,leather,0,.129,.038,48).scale.z=1.23;
      for(const y of [.108,.15]){
        const hem=bead(crown,.1205,.002,band,0,y,.038);
        hem.rotation.x=Math.PI/2;hem.scale.y=1.23;
      }
      for(const side of [-1,1]){
        cylinder(crown,.045,.034,brass,side*.047,.143,.164,20).rotation.x=Math.PI/2;
        cylinder(crown,.036,.012,glass,side*.047,.143,.184,40).rotation.x=Math.PI/2;
        bead(crown,.038,.003,band,side*.047,.143,.19);
        for(let i=0;i<6;i++){
          const a=i*Math.PI/3;
          cylinder(crown,.002,.003,dark,side*.047+.042*Math.cos(a),.143+.042*Math.sin(a),.182,8).rotation.x=Math.PI/2;
        }
      }
    } else if(id===7) {
      oval(felt,-.025,.163,.024,.145,.054,.155).rotation.z=.21;
      cylinder(crown,.105,.025,dark,0,.137,.031,24).scale.z=1.19;
      oval(felt,-.03,.221,.03,.014,.014,.014);
      const lens=finish(0xa8cfd5,.16,.17);
      lens.transparent=true;lens.opacity=.048;lens.depthWrite=false;
      for(const side of [-1,1]){
        place(crown,new Mesh(new TorusGeometry(.027,.002,8,40),brass),side*.033,.068,.153);
        oval(lens,side*.033,.068,.153,.026,.026,.003);
        bend(crown,[[side*.06,.069,.153],[side*.074,.075,.123],[side*.087,.078,.047],
          [side*.087,.061,.028]],.0018,brass);
      }
      box(crown,.02,.004,.004,brass,0,.069,.154);
    } else {
      const cap=turned(crown,[[.109,.123],[.115,.132],[.116,.158],[.123,.178],[.127,.198],
        [.123,.21],[.109,.217],[.07,.22],[0,.222]],felt,0,0,.032,48);
      cap.scale.z=1.13;
      const cloth=cap.geometry.attributes.position;
      for(let i=0;i<cloth.count;i++){
        const x=cloth.getX(i),z=cloth.getZ(i),y=cloth.getY(i);
        const f=MathUtils.smoothstep(y,.15,.21);
        const fold=.0035*Math.sin(7*Math.atan2(z,x)+y*31)*f;
        cloth.setXYZ(i,x*(1+fold*7)-.009*f,y+f*(.12*z+.053*x)+fold,z);
      }
      cap.geometry.computeVertexNormals();
      for(const y of [.134,.155])bead(crown,.117,.0025,leather,0,y,.032).rotation.x=Math.PI/2;
      bend(crown,[[-.105,.148,.091],[-.08,.134,.146],[0,.129,.174],[.08,.134,.146],[.105,.148,.091]],.004,leather);
      cylinder(crown,.019,.006,band,0,.164,.17,12).rotation.x=Math.PI/2;
      bead(crown,.015,.002,dark,0,.164,.174);
      for(let i=0;i<3;i++)box(crown,.024,.002,.002,leather,0,.164,.175).rotation.z=i*Math.PI/3;
      cylinder(crown,.119,.014,band,0,.149,.032,56).scale.z=1.145;
      for(const y of [.142,.156]){
        const trim=bead(crown,.119,.0016,leather,0,y,.032);
        trim.rotation.x=Math.PI/2;trim.scale.y=1.145;
      }
      oval(leather,0,.126,.121,.099,.012,.09);
      oval(hair,0,-.039,.116,.041,.041,.033);
    }
    if(id===7){
      // The seam follows the tilted velvet crown, finishing under its button.
      for(let j=0;j<7;j++){
        const a=j*Math.PI*2/7;
        const seam=Array.from({length:10},(_,k)=>{
          const t=k*.156,x=.145*Math.cos(a)*Math.sin(t),y=.054*Math.cos(t);
          return [-.025+.978*x-.208*y,.163+.208*x+.978*y,.024+.155*Math.sin(a)*Math.sin(t)];
        });
        bend(crown,seam,.00145,leather);
      }
    }
    if(id===1){
      const piping=bead(crown,.152,.0038,leather,0,.147,.038);
      piping.rotation.x=Math.PI/2;piping.scale.y=1.08;
      for(const s of [-1,1])oval(band,s*.115,.169,.037,.003,.006,.006);
    }
    batchDetails(crown,0);
  }else{
    groom(crown,id,role.hair,face);
    headwear(crown,id,role.hat,hair);
  }
  const harness=group(chest,0,lite?.32:0,lite?-.04:0);
  harness.name='Trade harness';
  const apron=id===4 || id===1;
  const straps=bridleMaterial(leather);
  const drape=apron?apronPanel(worker,harness,id,leather,lite):undefined;
  for(const s of [-1,1]) {
    const path=new CatmullRomCurve3([new Vector3(.102*s,-.022,apron?.211:.197),new Vector3(.123*s,.139,.173),
      new Vector3(.141*s,.229,.064),new Vector3(.128*s,.185,-.054),new Vector3(.078*s,.114,-.09),
      new Vector3((id===1||id===7?.097:-.106)*s,-.206,-.074)]);
    const w=apron?.021:id===9?.017:.012;
    shoulderBrace(harness,path,w,s,id,straps);
    for(const t of [.126+.004*s,.663]){
      const p=path.getPoint(t),front=t<.5;
      const z=p.z+(front?.014:-.026);
      // A rolled frame with an actual crossbar and hinged tongue. The
      // oblique front follows the brace's centre line down the chest.
      const k=front?.14*s:0;
      const rail=w+.0026,h=.0152;
      const corner=.0045;
      const rim:Vector3[]=[];
      for(let j=0;j<4;j++)for(let i=0;i<=5;i++){
        const a=(j+i/5)*Math.PI/2;
        const u=(j===0||j===3?1:-1)*(rail-corner)+corner*Math.cos(a);
        const v=(j<2?1:-1)*(h-corner)+corner*Math.sin(a);
        rim.push(new Vector3(p.x+u+k*v,p.y+v,z+v*(front?-.11:.21)));
      }
      place(harness,new Mesh(new TubeGeometry(new CatmullRomCurve3(rim,true),52,.00255,8,true),band));
      if(front){
        const axle=cylinder(harness,.00325,2*w-.0008,brass,p.x-k*h,p.y-h,z+.002,16);
        axle.rotation.z=Math.PI/2;
      }
      bend(harness,[[p.x-k*h,p.y-h,z],[p.x-k*.009,p.y-.009,z+(front?.007:-.005)],
        [p.x+k*.009,p.y+.009,z+(front?.006:-.004)],[p.x+k*h,p.y+h,z]],.00177,brass);
    }
    if(!lite){
      for(const t of [.021,.044,.067,.088]){
        const p=path.getPoint(t),stud=t===.021;
        const z=p.z+.012;
        if(stud)turned(harness,[[0,0],[.0058,0],[.0058,.002],[.0042,.005],[.003,.0056],[0,.006]],
          band,p.x,p.y,z,16).rotation.x=Math.PI/2;
        else{
          cylinder(harness,.00255,.002,dark,p.x,p.y,z,12).rotation.x=Math.PI/2;
          bead(harness,.0027,.00081,brass,p.x,p.y,z+.0017);
        }
      }
      const keeper=path.getPoint(.098);
      casting(harness,2*w+.004,.007,.009,.0023,leather,keeper.x,keeper.y,keeper.z+.018).rotation.z=-s*.12;
    }
  }
  if(lite)place(harness,new Mesh(new BoxGeometry(.239,.042,.011,28,3,1),leather),0,-.204,-.083);
  if(lite&&(id===2 || id===7)) {
    const cravat=turned(harness,[[.082,.157],[.106,.164],[.107,.174],[.104,.184],
      [.106,.193],[.099,.205],[.082,.207]],felt,0,0,.059,40);
    cravat.scale.z=1.17;
    if(id===7){
      cravat.scale.y=.72;
      cravat.position.y=.043;
    }
    const knot=place(harness,new Mesh(sphere,felt),0,.155,.18);
    knot.scale.set(.034,.027,.026);
    const silk=new PlaneGeometry(1,1,12,15);
    const folds=silk.attributes.position;
    for(let i=0;i<folds.count;i++){
      const u=folds.getX(i),t=.5-folds.getY(i);
      folds.setXYZ(i,u*(.045+.027*t)+.022*t,.15-.103*t+.036*t**5*Math.abs(u),
        .188+.007*Math.sin(14*u+3*t)+.011*Math.sin(3*t));
    }
    silk.computeVertexNormals();
    place(harness,new Mesh(silk,felt));
    bead(harness,.009,.002,band,.01,.12,.205);
  }
  if(!lite){
    if(id===1||id===7){
      // A leather bridge between the two straight braces carries the
      // rear stud. The other trades use a keeper at a crossed pair.
      const y=id===1?.018:-.027;
      place(harness,new Mesh(new BoxGeometry(.214,.029,.012,40,6,1),leather),0,y,-.125);
      for(const x of [-.092,0,.092]){
        cylinder(harness,x?.0046:.008,.008,brass,x,y,-.112,14).rotation.x=Math.PI/2;
      }
    }else{
      const tab=group(harness,0,-.036,-.104);
      tab.rotation.z=.785;
      casting(tab,.068,.068,.014,.006,leather);
      cylinder(tab,.014,.009,brass,0,0,-.01,20).rotation.x=Math.PI/2;
      bead(tab,.01,.0016,band,0,0,-.016);
      tab.updateWorldMatrix(true,true);
      for(const child of [...tab.children])harness.attach(child);
      tab.removeFromParent();
    }
    beltKit(harness,id,leather,band);
  }
  // Fit rigid accessories vertex by vertex after batching. Each resulting
  // mesh is local to this outfit. Leave the live panel in its own rest pose.
  batchDetails(harness,0);
  for(const item of harness.children){
    if(!(item instanceof Mesh)||item.name==='Suspended apron panel')continue;
    item.updateMatrix();
    const geo=item.geometry.clone().applyMatrix4(item.matrix);
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const y=p.getY(i),z=p.getZ(i);
      const back=(1-MathUtils.smoothstep(z,-.067,-.025))*MathUtils.smoothstep(-y,-.11,.15);
      p.setXYZ(i,p.getX(i)*widthAt(id,y),y,depthAt(id,y,z-.024*back));
    }
    geo.computeVertexNormals();
    item.geometry=geo;
    item.position.setScalar(0);item.rotation.set(0,0,0);item.scale.setScalar(1);
  }
  if(!lite&&(id===2||id===7))neckerchief(worker,harness,id===7,felt,band);
  return drape;
}

// Solve in the worker's own frame. Stature and shoulder width vary independently.
export function operateHandle(worker:Object3D,upper:Object3D,elbow:Object3D,wrist:Object3D,
  handle:Object3D,side:number,lite:boolean,id:Trade) {
  const a=elbow.position.length(),b=wrist.position.length();
  const u=elbow.position.clone().normalize(),v=wrist.position.clone().normalize();
  const line=new Vector3(),target=new Vector3(),direction=new Vector3(),shoulder=new Vector3(),pole=new Vector3();
  const palm=new Vector3(0,-1,0);
  const handAxis=new Vector3(0,-.016/worker.scale.y,.083/worker.scale.z);
  if(lite)handAxis.set(0,-.45,1).normalize().multiplyScalar(.027);
  const inverse=worker.quaternion.clone(),q=inverse.clone();
  wrist.name=lite?'Feed glove':wrist.name;
  const marker=group(wrist);
  marker.name=handle.name==='Brace handle'?'Brace grip':'Feed grip';
  const radius=handle.name==='Brace handle'?.02:.021;
  const glove=lite?undefined:grippingGlove(marker,worker,side,radius);
  if(lite)marker.position.copy(palm).multiplyScalar(.027);
  else marker.position.copy(handAxis);
  function parentRotation(node:Object3D) {
    q.identity();
    for(let p=node.parent;p && p!==worker;p=p.parent) q.premultiply(p.quaternion);
    return inverse.copy(q).invert();
  }
  const contact=new Vector3(), freePalm=new Vector3(), workContact=new Vector3(), workAxis=new Vector3(), hinge=new Vector3(1,0,0);
  const tilt=q.clone(), carry=q.clone();
  const restShoulder=upper.position.clone();
  const outward=new Vector3(),radial=new Vector3();
  const yoke=side*(restShoulder.x+upper.parent!.position.x);
  const room=({1:.265,2:.233,4:.263,7:.242,9:.25})[id]-yoke;
  return (lag=0,load=0,release=0,swing=0,returning=false,time=0,study=0,stretch=0,handRise=0,reach=1,joint?:{upper:number;flex:number},swingWeight=0,captured?:CapturedArm,inspectionGrip?:Object3D)=>{
    marker.userData.held=release===0;
    const smooth=MathUtils.smoothstep;
    const drive=radius===.021;
    const effort=(drive?1:.58)*(1-release);
    const gather=smooth(release,.26,.55)-smooth(release,.55,.95);
    const lead=smooth(release,.38,.74)-smooth(release,.74,1);
    const breath=Math.sin(time*1.77+side*.39);
    // Protraction begins in the shoulder. The wrist only lines up with
    // the bar on the final approach, while the elbow is still settling.
    upper.position.copy(restShoulder);
    upper.position.z+=effort*((drive?.034:.012)*load+.026*lag)+.022*reach*(returning?lead:-gather);
    if(!drive)upper.position.z-=(id===2?.076:.052)*(smooth(release,.24,.605)-smooth(release,.76,.978));
    upper.position.x+=side*(drive?.012:.006)*effort;
    upper.position.y+=.003*breath+.013*gather-.005*load*effort;
    worker.worldToLocal((inspectionGrip??handle).getWorldPosition(contact));
    workContact.copy(contact);
    // Once released, maintain the elbow plane relative to the chest,
    // even when the handle passes behind the turning shoulder.
    workContact.lerp(freePalm.set(side*.17,1.26,.42),MathUtils.smoothstep(release,.48,1));
    const opening=smooth(release,0,.20);
    const leave=smooth(release,.21,.99);
    const lift=smooth(release,.13,drive?.46:.426);
    // Only the last few centimetres of the approach are in grip space.
    // Clear the rim of the handle without raising the entire upper arm.
    contact.y+=(drive?.123:.129)*lift/worker.scale.y;
    contact.z-=(drive?.099:.154)*lift/worker.scale.z;
    contact.x+=side*(drive?.067:.072)*lift;
    upper.position.y+=stretch*(drive?.021:-.006);
    worker.worldToLocal(upper.getWorldPosition(shoulder));
    outward.set(side,0,0).applyQuaternion(parentRotation(upper).invert());
    // Solve the elbow and the roll of the hand together. The free handle
    // rotates orthogonally to the line of the forearm under the palm.
    let roll=0;
    for(let iteration=0;iteration<(lite?1:4);iteration++){
      if(!lite){
        handAxis.set(0,-.016,.083).applyAxisAngle(hinge,-roll).divide(worker.scale);
      }
      target.copy(contact).sub(handAxis);
      direction.subVectors(target,shoulder);
      const length=MathUtils.clamp(direction.length(),.01,a+b-.0001-.044*leave);
      direction.normalize();
      const along=(a*a-b*b+length*length)/(2*length);
      workAxis.copy(workContact).sub(handAxis).sub(shoulder).normalize();
      const bib=id===1||id===4;
      pole.set(side*(drive?(bib?.68:.585):.6),-1,-.45);
      pole.addScaledVector(workAxis,-pole.dot(workAxis)).normalize();
      // Carry the bend plane as the wrist withdraws, so the elbow
      // does not flip when the forearm passes through vertical.
      pole.applyQuaternion(carry.setFromUnitVectors(workAxis,direction));
      const flare=.045*gather+effort*(.062*breath-.105*load+.16*lag);
      pole.applyAxisAngle(direction,side*flare);
      const rise=Math.sqrt(Math.max(0,a*a-along*along));
      // The wrist is fixed to a transverse bar. The elbow can swivel
      // around that reach without displacing the hand. Turn it out of
      // the chest in the plane of the shoulder before the leather folds.
      if(!lite&&release<.62){
        const axial=outward.dot(direction);
        radial.copy(outward).addScaledVector(direction,-axial);
        const radius=radial.length()*rise;
        if(radius>.006){
          radial.normalize();
          const current=pole.dot(radial);
          const clearance=room-side*(upper.position.x-restShoulder.x);
          const need=Math.min(.91,(clearance-axial*along)/radius);
          const turn=-(limitJoint(-current,-need,.021/radius)+current);
          // A loaded wrist takes precedence over loose sleeve fabric.
          const across=side*direction.x*(length-along)-side*pole.x*rise;
          const reserve=smooth(across,-.119,-.075);
          const next=Math.min(.956,current+turn*(1-smooth(release,.26,.62))*reserve);
          if(next>current&&current>-.98){
            pole.addScaledVector(radial,-current)
              .multiplyScalar(Math.sqrt((1-next*next)/(1-current*current))).addScaledVector(radial,next);
          }
        }
      }
      pole.multiplyScalar(rise).addScaledVector(direction,along);
      direction.multiplyScalar(length).sub(pole);
      if(iteration<3){
        const workingRoll=Math.atan2(direction.y*worker.scale.y,direction.z*worker.scale.z)+.15+.04*lag;
        roll=-limitJoint(-limitJoint(workingRoll,1.01,.108),.26,.108);
      }
    }
    const loose=swingWeight*smooth(release,.91,1);
    if(leave>0){
      // Free swing is a shoulder pendulum. Fold the forearm first on
      // approach, keeping the elbow below the shoulder and close to the coat.
      const check=drive?0:study;
      const raise=smooth(1-release,.015,returning?.51:.56);
      const pendulum=side*swing*smooth(release,.58,1);
      const raisedUpper=-(drive?.38:.41)+1.18*pendulum-(drive?.29:.36)*smooth(1-release,0,.28)+.09*check-.11*stretch;
      const raisedLower=.301+1.37*pendulum+handRise*1.8+(drive?1.55:1.67)*raise+1.28*check+.22*stretch;
      const upperAngle=MathUtils.lerp(raisedUpper,joint?.upper??raisedUpper,loose);
      const lowerAngle=MathUtils.lerp(raisedLower,joint?joint.upper+joint.flex:raisedLower,loose);
      freePalm.set(side*(.218+.029*breath+.074*raise),-Math.cos(upperAngle),Math.sin(upperAngle));
      pole.normalize().lerp(freePalm.normalize(),leave).normalize();
      const outside=drive?0:.46*(smooth(release,.44,.71)-smooth(release,.71,.95));
      freePalm.set(side*(outside-.04-.24*check),-Math.cos(lowerAngle),Math.sin(lowerAngle));
      direction.normalize().lerp(freePalm.normalize(),leave).normalize();
      if(captured){
        // Transport the baked shoulder and elbow directions with the chest.
        // Hand over to the existing grip solver before meeting the handle rim.
        const mix=smooth(release,drive?.32:.475,drive?.73:.81)*(1-study)*(1-.72*stretch);
        carry.copy(parentRotation(upper)).invert();
        pole.lerp(freePalm.copy(captured.upper).applyQuaternion(carry),mix).normalize();
        direction.lerp(freePalm.copy(captured.lower).applyQuaternion(carry),mix).normalize();
        if(!drive){
          // Clear the near edge of the wooden apron before folding inward.
          const arc=smooth(release,.32,.66)*(1-smooth(release,.79,.99));
          pole.x+=side*(id===2?.077:.019)*arc;
          pole.z-=(id===2?.368:.284)*arc;
          direction.z-=(id===2?.218:.124)*arc;
          pole.normalize();
          direction.normalize();
        }else{
          // On release carry the lower sleeve around the flank. The grip
          // is already clear and never pushed sideways on the spindle.
          const arc=smooth(release,.39,.61)*(1-smooth(release,.68,.85));
          pole.x+=side*.069*arc;
          direction.x+=side*.047*arc;
          pole.normalize();
          direction.normalize();
        }
        if(!drive&&!inspectionGrip){
          // A hanging hand passes the brass rail during the last pivot.
          // Lead the turn with the far shoulder and lag the near hand,
          // relaxing this correction as the hand rises over the worktop.
          const front=id===7?-1:1;
          const toward=-front*Math.cos(worker.rotation.y);
          const near=front*worker.position.z-(id===7?.41:.464);
          const corner=smooth(toward,.12,.65)*(1-smooth(near,.392,.59))*(1-smooth(Math.abs(worker.position.x),1.1,1.4));
          const handHeight=(shoulder.y+a*pole.y+b*direction.y)*worker.scale.y;
          const clear=corner*smooth(release,.48,.76)*(1-smooth(handHeight,1.04,1.26));
          const retreat=clear*(id===4?.68:id===1?.59:1)*((id===2?.163:.12)+.162*smooth(release,.76,.98));
          pole.applyAxisAngle(hinge,retreat);
          direction.applyAxisAngle(hinge,.68*retreat);
        }
      }
      // Limit the final bone directions, including the IK blend. A
      // motor limit on the simulation alone cannot constrain this pose.
      const extension=Math.atan2(-pole.z,-pole.y);
      // When the palm leaves the bar the initial bend can already be in
      // the soft stop. Fade in its correction along with the free arm.
      const unlocked=smooth(release,.21,.34);
      const excess=unlocked*(extension-limitJoint(extension,.70,.138));
      if(excess>0)pole.applyAxisAngle(hinge,-excess);
      const flex=pole.angleTo(direction);
      const limit=2.43-.27*smooth(release,.21,.48);
      const relaxed=.69*smooth(release,.24,.70)-.43*smooth(release,.67,.95);
      const flexion=MathUtils.lerp(flex,elbowAngle(flex,relaxed,limit),unlocked);
      if(flexion!==flex){
        line.crossVectors(pole,direction).normalize();
        direction.applyAxisAngle(line,flexion-flex);
      }
      // Follow the forearm through the arc. The glove's own axis is
      // pitched down eleven degrees relative to the wrist bone.
      const follow=Math.atan2(direction.y*worker.scale.y,direction.z*worker.scale.z)+.13;
      roll=MathUtils.lerp(roll,follow,smooth(release,.19,.87))-(drive?.126:.102)*gather+(captured?.wrist??0);
      if(!lite)handAxis.set(0,-.016,.083).applyAxisAngle(hinge,-roll).divide(worker.scale);
    }
    const drift=smooth(release,.49,.95)*MathUtils.clamp(direction.x*.58+side*.059,-.32,.32);
    upper.quaternion.setFromUnitVectors(u,line.copy(pole).applyQuaternion(parentRotation(upper)).normalize());
    elbow.quaternion.setFromUnitVectors(v,direction.applyQuaternion(parentRotation(elbow)).normalize());
    wrist.quaternion.copy(parentRotation(wrist));
    if(glove){
      tilt.setFromAxisAngle(hinge,-roll);
      wrist.quaternion.multiply(tilt);
      // Undo bone roll before cancelling nonuniform body scale. Restore it
      // on the glove itself so every finger remains concentric with the bar.
      marker.quaternion.copy(tilt).invert();
      marker.position.copy(handAxis).applyQuaternion(marker.quaternion);
      // Flex the fingers as soon as the bar is clear. The thumb leads
      // the palm rotation, the forearm unwinds before the elbow opens.
      const relax=smooth(release,.29,.88);
      const restCurl=.198+.041*loose+.033*Math.sin(time*2.43+side)+.069*stretch;
      const pronation=smooth(release,.38,.97)*(.87+.09*breath+.055*loose);
      glove(roll,lag,inspectionGrip?1:load,opening*(1-relax*restCurl*(1-study)),pronation,drift);
    }else wrist.quaternion.multiply(q.setFromUnitVectors(palm,handAxis.clone().normalize()));
  };
}
