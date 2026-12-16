import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Points, PointsMaterial, Vector3, type Object3D, type Scene,
} from 'three';
import { transmits, type Grip } from './manual-drive';

// Opposing travel loads a spring before the pawl starts skipping teeth.
// Rate limiting keeps a single fast swipe from instantly breaking the drive.
// Load belongs to the station and bleeds away between attempts.
export function makeFeedStop(scene:Scene){
  const loads=new Map<Object3D,{
    grip:Grip;point:Vector3;pending:number;load:number;quiet:number;knocks:number;
  }>();
  const geometry=new BufferGeometry();
  const particles=new BufferAttribute(new Float32Array(19*3),3);
  geometry.setAttribute('position',particles);
  const hot=new PointsMaterial({size:.014,color:0xff9936,blending:AdditiveBlending,
    transparent:true,depthWrite:false,toneMapped:false});
  const sparks=new Points(geometry,hot);
  sparks.visible=false;sparks.frustumCulled=false;
  sparks.name='Feed stop · sparks';
  scene.add(sparks);
  let elapsed=0;
  function reset(){
    for(const s of loads.values())s.grip.hub.shudder(0);
    loads.clear();
    sparks.visible=false;
  }
  return {
    resist(root:Object3D,grip:Grip,radians:number,point:Vector3){
      if(!transmits(root,grip)||scene.userData.lineDamaged||scene.userData.cascade||radians<=0)return;
      let s=loads.get(root);
      if(!s){
        s={grip,point:new Vector3(),pending:0,load:0,quiet:0,knocks:0};
        loads.set(root,s);
      }
      if(s.grip.hub!==grip.hub)s.grip.hub.shudder(0);
      s.grip=grip;s.point.copy(point);
      s.pending=Math.min(2.35,s.pending+radians);
      s.quiet=0;
    },
    unload(root:Object3D,radians:number){
      const s=loads.get(root);
      if(!s)return;
      // A corrective stroke takes pressure off the pawl immediately.
      // Remove pending resistance first, then unload the spring.
      const relief=radians*1.7;
      s.load=Math.max(0,s.load-Math.max(0,relief-s.pending)/6.6);
      s.pending=Math.max(0,s.pending-relief);
      if(s.load===0&&s.pending===0){
        s.grip.hub.shudder(0);
        loads.delete(root);
      }
    },
    load(root:Object3D){return loads.get(root)?.load??0;},
    tick(dt:number,jam:(root:Object3D,point:Vector3)=>void){
      elapsed+=dt;
      sparks.visible=false;
      for(const [root,s] of loads){
        if(root.userData.damaged){
          s.grip.hub.shudder(0);
          loads.delete(root);
          continue;
        }
        const step=Math.min(s.pending,dt*6.2);
        s.pending-=step;
        s.quiet=step>0?0:s.quiet+dt;
        s.load+=step/6.6;
        if(s.quiet>.44)s.load-=dt*.206;
        const force=Math.max(0,1-s.quiet*4)*Math.max(0,s.load-.13);
        s.grip.hub.shudder(force*(.118*Math.sin(41*elapsed)+.054*Math.sin(79*elapsed)));
        if(s.load<=0){
          loads.delete(root);
          continue;
        }
        if(s.load>=1){
          // The workpiece can already be over the outfeed tray. Its drive
          // is where friction heats the bearing and produces smoke.
          jam(root,s.grip.node.getWorldPosition(s.point));
          reset();
          break;
        }
        if(force<.22)continue;
        if(s.load>.39+s.knocks*.22){
          s.knocks++;
          scene.userData.impact?.('strain',s.point);
        }
        sparks.visible=true;sparks.position.copy(s.point);
        hot.opacity=Math.min(1,force*1.61);
        for(let i=0;i<particles.count;i++){
          const t=(elapsed*3.7+i*.618)%1,a=i*2.4+Math.floor(elapsed*3.7+i*.618);
          const r=t*(.136+.28*force);
          particles.setXYZ(i,r*Math.cos(a),(.28+.13*Math.sin(i))*t-.53*t*t,r*Math.sin(a));
        }
        particles.needsUpdate=true;
      }
    },
    reset,
    dispose(){reset();sparks.removeFromParent();hot.dispose();geometry.dispose();},
  };
}
