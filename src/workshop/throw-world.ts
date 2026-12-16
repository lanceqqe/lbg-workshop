import { MathUtils, Mesh, Quaternion, Triangle, Vector3, type Object3D } from 'three';
import type { RigidBody, Collider, EventQueue, World } from '@dimforge/rapier3d-compat';
import { type PickedPart } from './picked-part';
import type { Shelf } from './mountings';
import { gripOf, transmits } from './manual-drive';
import { pipeSpans } from './steam-main';
import { radial, terraces, towerCenter, views, floorAt } from './views';
import { worktops } from './stations';
import { stairBearings } from './tower';
import type { Collision, ContactSound, Surface } from './sound-events';

type Rapier = typeof import('@dimforge/rapier3d-compat')['default'];
let runtime:Promise<Rapier>|undefined;
function load(){
  return runtime??=import('@dimforge/rapier3d-compat').then(async ({default:R})=>{
    await R.init();
    return R;
  });
}
type Flight = {
  part:PickedPart; velocity:Vector3; spin:Vector3; age:number; grounded:boolean;
  body?:RigidBody; shape?:Collider; thrown:boolean; struck:boolean;
  lastImpact:number; lastSupport:number; surface?:Surface; apex:number; apexRotation:Quaternion; mass:number; com:Vector3; hull?:Float32Array; rim?:{radius:number;depth:number};
  pending:Map<number,number>;
};
const axis=new Vector3(0,1,0);
const step=1/90;

export function makeThrowWorld(roots:Object3D[],impact:(root:Object3D,point:Vector3)=>void,
  wetHit:(point:Vector3)=>void,shelves:()=>Shelf[]=()=>[],contact?:ContactSound,layout:'workshop'|'floor'='workshop') {
  let world:World|undefined,R:Rapier|undefined,pending=false,disposed=false,elapsed=0;
  const bodies=new Map<PickedPart,Flight>();
  let events:EventQueue|undefined;
  const moving=new Map<number,Flight>();
  const obstacles=new Map<number,Object3D>();
  const boards=new Map<Shelf,Collider>();
  const tops=new Map<number,number>();
  const timber=new Set<number>();
  const metal=new Set<number>();
  const centre=new Vector3(),point=new Vector3(),nearest=new Vector3(),tri=new Triangle();
  // Test the solver contact against fitted triangles. A broad-phase
  // cylinder, a nearby desk clock or an empty wheel socket cannot jam
  // the line. Local yokes and governor weights have their own hubs.
  function strike(rig:Object3D,contact:Vector3){
    let at:Object3D|undefined,best=.009;
    rig.traverseVisible(node=>{
      if(!(node instanceof Mesh)||node.material.transparent)return;
      const grip=gripOf(node);
      const coupled=transmits(rig,grip);
      const g=node.geometry,{index,attributes:{position},drawRange}=g;
      if(!position||!drawRange.count)return;
      if(!g.boundingSphere)g.computeBoundingSphere();
      centre.copy(g.boundingSphere!.center).applyMatrix4(node.matrixWorld);
      const scale=node.matrixWorld.getMaxScaleOnAxis();
      if(centre.distanceTo(contact)>g.boundingSphere!.radius*scale+best)return;
      node.worldToLocal(point.copy(contact));
      const end=Math.min(index?.count??position.count,drawRange.start+drawRange.count);
      for(let j=drawRange.start;j<end;j+=3){
        const a=index?.getX(j)??j,b=index?.getX(j+1)??j+1,c=index?.getX(j+2)??j+2;
        if(a===b||a===c||b===c)continue;
        tri.setFromAttributeAndIndices(position,a,b,c);
        tri.closestPointToPoint(point,nearest).applyMatrix4(node.matrixWorld);
        const gap=nearest.distanceTo(contact);
        if(gap<best){best=gap;at=coupled?grip!.node:undefined;}
      }
    });
    if(at)impact(rig,(at as Object3D).getWorldPosition(centre));
    return !!at;
  }

  function prepare(api:Rapier){
    if(disposed)return;
    R=api;
    world=new R.World({x:0,y:-9.81,z:0});
    world.timestep=step;
    if(contact)events=new R.EventQueue(true);
    const floor=world.createRigidBody(R.RigidBodyDesc.fixed());
    const slab=(point:Vector3,angle:number,x:number,y:number,z:number)=>{
      const collider=world!.createCollider(api.ColliderDesc.cuboid(x,y,z)
        .setTranslation(point.x,point.y,point.z).setRotation(new Quaternion().setFromAxisAngle(axis,angle))
        .setFriction(.68).setRestitution(.18),floor);
      tops.set(collider.handle,point.y+y);
      return collider;
    };
    // Annular floors are filled from their outer rim. Overlap the inside
    // of adjacent tiers by a couple of mm to avoid a CCD crack at the seam.
    // The round wall bounds the playable disc. Use a planar box under
    // it so the solver always has a stable face for thin convex fittings.
    const base=world.createCollider(R.ColliderDesc.cuboid(12.64,.14,12.64).setTranslation(0,-.14,towerCenter.z),floor);
    tops.set(base.handle,0);
    // The bare floor is also used for controlled drops of assemblies
    // wider than the aisle between the worktops and the tower.
    if(layout==='floor'){
      for(const flight of bodies.values())install(flight);
      return;
    }
    for(let i=1;i<terraces.length;i++){
      const {inner,outer,floor:y}=terraces[i];
      const r=(inner+outer)/2;
      for(let j=0;j<128;j++){
        const a=j*Math.PI/64;
        slab(radial(a,r,y/2),a,outer*Math.tan(Math.PI/128),y/2,(outer-inner)/2+.003);
      }
      const base=terraces[i-1].floor;
      for(const a of stairBearings[i])for(let n=0;n<3;n++){
        const h=(y-base)*(n+1)/3;
        slab(radial(a,inner-.934+n*.36,base+h/2),a,.77,h/2,.181);
      }
    }
    for(let j=0;j<56;j++){
      const a=j*Math.PI/28;
      slab(radial(a,12.595,4.7),a,.74,3.8,.064);
    }
    const hub=world.createCollider(R.ColliderDesc.cylinder(2.93,1.58).setTranslation(0,2.95,towerCenter.z),floor);
    metal.add(hub.handle);tops.set(hub.handle,5.88);
    for(const [i,view] of views.entries()){
      const [width,depth]=worktops[i];
      const z=i===5?.025:i===7?depth/2-.404:.436-depth/2;
      const toWorld=(x:number,y:number,z:number)=>new Vector3(x,y,z).applyAxisAngle(axis,view.stationBearing).add(view.platform);
      timber.add(slab(toWorld(0,.96,z),view.stationBearing,width*.5,.0725,depth*.5).handle);
      for(const s of [-1,1])slab(toWorld(s*(width*.5-.18),.45,z),view.stationBearing,.07,.45,.325);
      // The iron beds stop an object thrown at them. Their apron is
      // lower than the pickup plane so a tool can be slid off an edge.
      const offset=i===5?-1.14:0;
      metal.add(slab(toWorld(offset,i===0?1.59:1.291,-.098),view.stationBearing,
        i===5?.4:i===8?.29:.609,i===0?.545:.254,.168).handle);
    }
    // The same centreline cuts define the rendered elbows. These are
    // metal obstacles only. A knock on a supply line is never a shaft hit.
    const capsule=(a:Vector3,b:Vector3,r:number,rig?:Object3D)=>{
      const d=b.clone().sub(a),p=a.clone().lerp(b,.5);
      if(d.lengthSq()<1e-10)return;
      const desc=api.ColliderDesc.capsule(d.length()*.5,r).setTranslation(p.x,p.y,p.z)
        .setRotation(new Quaternion().setFromUnitVectors(axis,d.normalize())).setRestitution(.26).setFriction(.51);
      const out=world!.createCollider(desc,floor);
      if(rig)obstacles.set(out.handle,rig);else metal.add(out.handle);
    };
    for(const root of roots){
      for(const {a,b,r} of pipeSpans(root))capsule(a,b,r);
      // Do not infer a jam from the bed or the central safety cylinder.
      // Only the exposed rim, gear band and crank boss are candidates.
      // Their contact still has to land on the remaining driven faces.
      root.traverse(wheel=>{
        const fly=wheel.name==='Flywheel',pitch=wheel.userData.pitch;
        const crank=wheel.name==='Drive · crank';
        if(!fly&&!pitch&&!crank)return;
        const grip=gripOf(wheel);
        if(!grip||!transmits(root,grip))return;
        if(crank){
          capsule(wheel.localToWorld(new Vector3(0,0,-.008)),wheel.localToWorld(new Vector3(0,0,.008)),.047,root);
          return;
        }
        const count=fly?28:40,rad=fly?grip.radius-.026:pitch*.968;
        const radius=fly?.029:Math.min(.052,.064*pitch);
        const band=(i:number)=>wheel.localToWorld(new Vector3(Math.cos(i*2*Math.PI/count)*rad,
          Math.sin(i*2*Math.PI/count)*rad,fly?0:.103-radius));
        for(let i=0;i<count;i++)capsule(band(i),band(i+1),radius*root.scale.x,root);
      });
    }
    for(const shelf of shelves()){
      const {position,angle,half,link}=shelf;
      const collider=slab(position,angle,half.x,half.y,half.z);
      collider.setEnabled(!link.detached);
      boards.set(shelf,collider);
      timber.add(collider.handle);
    }
    for(const flight of bodies.values())install(flight);
  }
  function warm(){
    if(world||pending||disposed)return;
    pending=true;
    void load().then(prepare).catch(()=>{pending=false;runtime=undefined;});
  }
  function install(flight:Flight){
    if(!R||!world)return;
    const {part,velocity,spin}=flight,p=part.object.position;
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x,p.y,p.z)
      .setRotation(part.object.quaternion).setLinvel(velocity.x,velocity.y,velocity.z)
      .setAngvel(spin).setLinearDamping(.19).setAngularDamping(.74).setCcdEnabled(true));
    // Fit a convex hull to the actual tool, not a sphere around its longest axis.
    const cloud:number[]=[];
    for(const m of part.object.children){
      if(!(m instanceof Mesh))continue;
      const a=m.geometry.attributes.position;
      for(let j=0;j<a.count;j+=Math.max(1,Math.floor(a.count/150)))
        cloud.push(a.getX(j),a.getY(j),a.getZ(j));
    }
    const h=part.half;
    const hull=Float32Array.from(cloud);
    // Very thin round caps can tunnel through the stone cylinder with
    // tetrahedral hull contacts. Use the analytic rim on its short axis.
    const thin=Math.min(h.x,h.y,h.z);
    const cap=thin===h.y&&thin>.002&&thin<.006&&h.x>4*thin&&h.x<.046&&Math.abs(h.x-h.z)<.01*h.x;
    const shape=cap?R.ColliderDesc.cylinder(thin,(h.x+h.z)*.5):
      hull.length>12&&thin>.002?R.ColliderDesc.convexHull(hull):null;
    if(cap)flight.rim={radius:(h.x+h.z)*.5,depth:thin};
    else if(shape)flight.hull=hull;
    flight.body=body;
    const mass=flight.mass;
    const desc=(shape??R.ColliderDesc.cuboid(Math.max(h.x,.006),Math.max(h.y,.006),Math.max(h.z,.006)))
      .setMass(mass).setFriction(.71).setRestitution(.29);
    if(events)desc.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS|R.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(mass*22);
    flight.shape=world.createCollider(desc,body);
    flight.com.copy(body.localCom());
    moving.set(flight.shape.handle,flight);
  }
  const materialAt=(handle:number):Surface=>timber.has(handle)?'wood':
    metal.has(handle)||obstacles.has(handle)||moving.has(handle)?'metal':'stone';
  function support(part:PickedPart){
    const f=bodies.get(part),shape=f?.shape;
    if(!world||!shape)return f?.surface;
    // A spanner on a flagstone can also be touching a wooden plinth.
    // Lift-off is determined by the load-bearing contact, regardless of
    // which side contact happened to arrive last in the event queue.
    let normal=.25,bearing=f.surface;
    world.contactPairsWith(shape,other=>world!.contactPair(shape,other,(m,flipped)=>{
      if(!m.numSolverContacts())return;
      const y=(flipped?1:-1)*m.normal().y;
      if(y>normal){normal=y;bearing=materialAt(other.handle);}
    }));
    return bearing;
  }
  function collision(handle:number,other:number){
    const f=moving.get(handle),peer=moving.get(other);
    if(!f)return;
    // Attribute a pair of loose parts to just one moving body.
    if(peer && (peer.velocity.lengthSq()>f.velocity.lengthSq()||
       peer.velocity.lengthSq()===f.velocity.lengthSq()&&other<handle))return;
    f.pending.set(other,f.age);
  }
  const arm=new Vector3(),relative=new Vector3(),normal=new Vector3(),local=new Vector3();
  function pointVelocity(f:Flight,pt:Vector3){
    arm.copy(f.com).applyQuaternion(f.part.object.quaternion).add(f.part.object.position);
    arm.subVectors(pt,arm);
    return arm.crossVectors(f.spin,arm).add(f.velocity);
  }
  function extentAt(f:Flight,q:Quaternion){
    local.copy(axis).applyQuaternion(rotation.copy(q).invert());
    if(f.rim){
      const d=Math.abs(local.y);
      return d*f.rim.depth+Math.sqrt(Math.max(0,1-d*d))*f.rim.radius;
    }
    if(f.hull){
      // Axis-aligned bounds retain the true extremum even when the
      // decimated physics hull omitted a tooth or a thin raised lip.
      for(let i=0;i<3;i++)if(Math.abs(local.getComponent(i))>.999999)
        return f.part.half.getComponent(i);
      const a=f.hull;
      let depth=-Infinity;
      for(let i=0;i<a.length;i+=3)depth=Math.max(depth,-(local.x*a[i]+local.y*a[i+1]+local.z*a[i+2]));
      return depth;
    }
    const h=f.part.half;
    return Math.abs(local.x)*Math.max(.006,h.x)+Math.abs(local.y)*Math.max(.006,h.y)+Math.abs(local.z)*Math.max(.006,h.z);
  }
  function edgeAt(f:Flight,n:Vector3){
    const h=f.part.half;
    local.copy(n).applyQuaternion(rotation.copy(f.part.object.quaternion).invert());
    const flat=h.x<h.y&&h.x<h.z?local.x:h.y<h.z?local.y:local.z;
    return Math.sqrt(Math.max(0,1-flat*flat));
  }
  const rotation=new Quaternion(),rotationForStep=new Quaternion(),changeInVelocity=new Vector3();
  // Called after the solve, before ANY scene transform or velocity is
  // advanced. Rapier can announce a new pair one step before its impulse.
  function listen(f:Flight){
    if(!world||!f.shape||!f.body||f.body.isSleeping())return;
    if(!f.pending.size&&(f.velocity.y>=-.31||f.age-f.lastSupport<=.038))return;
    const v=f.body.linvel(),p=f.part.object.position;
    const dv=changeInVelocity.set(v.x-f.velocity.x,v.y-f.velocity.y+9.81*step,v.z-f.velocity.z);
    let best:{pt:Vector3;speed:number;surface:Surface;hit:Collision;score:number}|undefined;
    for(const [handle,start] of f.pending){
      const other=world.getCollider(handle);
      if(!other){f.pending.delete(handle);continue;}
      const peer=moving.get(handle),surface=materialAt(handle);
      let solved=false,found=false;
      const sample=(pt:Vector3,impulse:number)=>{
        found=true;
        const change=dv.dot(normal);
        if(impulse<=0&&change<.055)return;
        solved=true;
        // CCD witnesses can lie inside a slab by the end of a fast step.
        // For a horizontal face its plane is known exactly at construction.
        const top=tops.get(handle);
        if(top!==undefined&&normal.y>.98)pt.y=top;
        relative.copy(pointVelocity(f,pt));
        if(peer)relative.sub(pointVelocity(peer,pt));
        else relative.y-=9.81*step*.5;
        const speed=-relative.dot(normal);
        if(speed<.31)return;
        const mass=peer?f.mass*peer.mass/(f.mass+peer.mass):f.mass;
        // Clearance of the lowest edge at the last apex above the
        // actual surface witness. A side swipe has no fall-height proxy.
        const height=normal.y>.4?Math.max(0,f.apex-extentAt(f,f.apexRotation)-pt.y):0;
        const hit={mass,height,impulse:Math.max(impulse,mass*change),edge:edgeAt(f,normal),
          slip:Math.sqrt(Math.max(0,relative.lengthSq()-speed*speed))};
        const score=speed*Math.sqrt(hit.impulse);
        if(!best||score>best.score)best={pt,speed,surface,hit,score};
      };
      world.contactPair(f.shape,other,(m,flipped)=>{
        normal.copy(m.normal()).multiplyScalar(flipped?1:-1);
        let impulse=0;
        for(let i=0;i<m.numContacts();i++)impulse+=m.contactImpulse(i);
        for(let i=0;i<m.numContacts();i++){
          const b=flipped?m.localContactPoint1(i):m.localContactPoint2(i);
          if(b)sample(new Vector3().copy(b).applyQuaternion(rotation.copy(other.rotation()))
            .add(other.translation()),impulse);
        }
        if(!found&&m.numSolverContacts())sample(new Vector3().copy(m.solverContactPoint(0)),impulse);
      });
      // A complete CCD bounce may leave no manifold at the end of this step.
      if(!found&&dv.lengthSq()>.01){
        const c=f.shape.contactCollider(other,.16);
        if(c){normal.copy(c.normal2);sample(new Vector3().copy(c.point2),0);}
      }
      if(solved||f.age-start>=3*step)f.pending.delete(handle);
    }
    // A transient seam can resolve in a CCD substep without a surviving
    // manifold. Require an actual upward impulse and a crossing of the
    // known tread before recovering the landing. Never infer a side hit.
    if(f.velocity.y<-.31&&dv.y>.27&&f.age-f.lastSupport>.038){
      const floor=floorAt(Math.hypot(p.x,p.z-towerCenter.z));
      const gap=p.y-extentAt(f,f.part.object.quaternion)-floor;
      if(Math.abs(gap)<.015-step*f.velocity.y&&(!best||best.surface==='stone'&&best.speed<-.65*f.velocity.y)){
        const pt=p.clone().setY(floor);
        relative.copy(pointVelocity(f,pt));
        const speed=-relative.y+9.81*step*.5;
        if(speed>.31)best={pt,surface:'stone',speed,score:speed,hit:{mass:f.mass,
          height:Math.max(0,f.apex-extentAt(f,f.apexRotation)-floor),impulse:f.mass*dv.y,
          edge:edgeAt(f,axis),slip:Math.hypot(relative.x,relative.z)}};
      }
    }
    if(!best)return;
    const {pt,speed,surface,hit}=best;
    const separated=f.age-f.lastSupport>.038;
    if(f.age-f.lastImpact>.032&&(surface!==f.surface||separated)){
      contact?.(f.part,surface,speed,pt,hit);
      f.lastImpact=f.age;
    }
    f.surface=surface;
  }
  function stop(part:PickedPart){
    const flight=bodies.get(part);
    if(flight?.shape)moving.delete(flight.shape.handle);
    if(flight?.body)world?.removeRigidBody(flight.body);
    bodies.delete(part);
  }
  function toss(part:PickedPart,velocity:Vector3,spin:Vector3,thrown=true){
    stop(part);
    const flight={part,velocity:velocity.clone().clampLength(0,9),spin:spin.clone().clampLength(0,16),
      age:0,lastImpact:-1,lastSupport:-1,apex:part.object.position.y,apexRotation:part.object.quaternion.clone(),com:new Vector3(),
      mass:MathUtils.clamp(part.half.length()**2*9,.045,12),pending:new Map<number,number>(),grounded:false,struck:false,thrown:thrown&&velocity.lengthSq()>3.8};
    bodies.set(part,flight);
    if(world)install(flight);else warm();
  }
  function integrate(f:Flight){
    const {part,body,shape}=f;
    const p=part.object.position;
    f.age+=step;
    if(!world||!body||!shape){
      // Also usable while the first asynchronous WASM import is in flight.
      f.velocity.y-=9.81*step;
      p.addScaledVector(f.velocity,step);
      const floor=floorAt(Math.hypot(p.x,p.z-towerCenter.z));
      const y=floor+extentAt(f,part.object.quaternion);
      f.apex=Math.max(f.apex,p.y);
      if(p.y<y){
        p.y=y;
        f.surface='stone';
        if(f.velocity.y<-.31&&f.age-f.lastSupport>.038){
          const speed=-f.velocity.y;
          contact?.(part,'stone',speed,p.clone().setY(floor),{height:Math.max(0,f.apex-y),
            mass:f.mass,impulse:1.22*f.mass*speed,edge:edgeAt(f,axis),slip:Math.hypot(f.velocity.x,f.velocity.z)});
          f.lastImpact=f.age;
        }
        f.lastSupport=f.age;f.apex=y;
        f.velocity.y=Math.abs(f.velocity.y)*.27;
        f.velocity.multiplyScalar(.82);
      }
      return;
    }
    if(body.isSleeping())return;
    const x=body.translation(),r=body.rotation();
    // A thin convex part can cross a tread completely in a CCD substep.
    // The centre cannot physically enter solid stone. Correct only that
    // crossing, leaving edge and grazing contacts to the manifold solver.
    if(f.velocity.y<-.31){
      const radius=Math.hypot(x.x,x.z-towerCenter.z);
      const floor=layout==='floor'?0:floorAt(radius);
      if(radius<12.6&&x.y<floor&&p.y>=floor&&body.linvel().y<=0){
        const pt=new Vector3(x.x,floor,x.z);
        relative.copy(pointVelocity(f,pt));
        const speed=-relative.y+9.81*step*.5;
        const lift=-f.velocity.y*.22;
        if(contact&&speed>.31&&f.age-f.lastImpact>.045&&f.age-f.lastSupport>.038){
          contact(part,'stone',speed,pt,{mass:f.mass,impulse:f.mass*(lift-f.velocity.y),
            height:Math.max(0,f.apex-extentAt(f,f.apexRotation)-floor),edge:edgeAt(f,axis),
            slip:Math.hypot(relative.x,relative.z)});
          f.lastImpact=f.age;
        }
        f.surface='stone';
        x.y=floor+extentAt(f,rotationForStep.copy(r));
        body.setTranslation(x,true);
        body.setLinvel({x:f.velocity.x*.82,y:lift,z:f.velocity.z*.82},true);
        body.setAngvel(f.spin,true);
      }
    }
    p.set(x.x,x.y,x.z);
    part.object.quaternion.set(r.x,r.y,r.z,r.w);
    if(f.thrown&&!f.struck&&f.age>.08&&f.velocity.lengthSq()>3.8)world.contactPairsWith(shape,other=>{
      const rig=obstacles.get(other.handle);
      if(rig&&f.age>.12)world!.contactPair(shape,other,manifold=>{
        for(let i=0;!f.struck&&i<manifold.numSolverContacts();i++){
          const pt=manifold.solverContactPoint(i);
          f.struck=strike(rig,new Vector3(pt.x,pt.y,pt.z));
        }
      });
    });
    const v=body.linvel();
    f.spin.copy(body.angvel());
    const supported=v.y-f.velocity.y+9.81*step>.049;
    if(supported)f.lastSupport=f.age;
    if(supported||p.y>f.apex){f.apex=p.y;f.apexRotation.copy(part.object.quaternion);}
    if(f.velocity.y<-1.15&&v.y>-.21&&p.y<floorAt(Math.hypot(x.x,x.z-towerCenter.z))+.22){
      wetHit(p);
      f.grounded=true;
    }
    f.velocity.set(v.x,v.y,v.z);
    if(p.y<-.8||p.y>16||Math.hypot(p.x,p.z-towerCenter.z)>14){
      stop(part);
      part.restore();
    }
  }
  return {
    warm,stop,toss,
    surface:support,
    fall(part:PickedPart){
      // Nothing holds the fitting at its old coordinates while WASM loads.
      // A small outward tip clears the lip of the original housing.
      const tip=part.rest.clone().sub(towerCenter).setY(0).normalize();
      if(part.root.name==='Pattern stores and steam manifold')tip.negate();
      const spin=new Vector3().crossVectors(axis,tip).multiplyScalar(.62);
      toss(part,tip.multiplyScalar(.19).setY(-.18),spin,false);
    },
    tick(dt:number){
      if(bodies.size===0)return;
      for(const [board,shape] of boards){
        if(shape.isEnabled()===board.link.detached){
          shape.setEnabled(!board.link.detached);
          if(board.link.detached)for(const f of bodies.values())f.body?.wakeUp();
        }
      }
      elapsed+=Math.min(.08,dt);
      while(elapsed>=step){
        world?.step(events);
        events?.drainCollisionEvents((a,b,started)=>{
          if(started){collision(a,b);collision(b,a);}
        });
        // CCD and adjoining slabs can retain a broad-phase pair across
        // separation. Reconsider it only after an unloaded flight interval.
        events?.drainContactForceEvents(e=>{
          const a=e.collider1(),b=e.collider2();
          const first=moving.get(a),second=moving.get(b);
          if(first&&first.age-first.lastSupport>.038)collision(a,b);
          if(second&&second.age-second.lastSupport>.038)collision(b,a);
        });
        if(events)for(const f of bodies.values())listen(f);
        for(const f of bodies.values())integrate(f);
        elapsed-=step;
      }
    },
    count(){return bodies.size;},
    ready(){return !!world;},
    dispose(){
      disposed=true;
      bodies.clear();
      moving.clear();
      events?.free();
      events=undefined;
      obstacles.clear();metal.clear();timber.clear();tops.clear();
      boards.clear();
      world?.free();
      world=undefined;
    }
  };
}
