// The rig tests explicitly opt into the original shift. There is no import
// from the site to this adapter or to the character loading pipeline.
import { SkinnedMesh, Sphere, Vector3, type Group, type PerspectiveCamera } from 'three';
import { makeWorkshop as assemble } from '../src/workshop/workshop';
import { makeRiggedWorkerFactory } from '../src/workshop/worker-rig';
import { makeBenchMechanism as assembleBench, type Trade } from '../src/workshop/bench-mechanism';
import { phaseAt } from '../src/workshop/shift';
import { homePosition } from '../src/workshop/rounds';
import { panelReading } from '../src/workshop/inspection';

export function makeBenchMechanism(parent:Group,id:Trade,lite:boolean) {
  return assembleBench(parent,id,lite,phaseAt,true);
}

export function makeWorkshop(camera:PerspectiveCamera,lite:boolean,asset:Group) {
  const worker=makeRiggedWorkerFactory(asset);
  const workshop=assemble(camera,lite,{
    clock:phaseAt,
    equip(station,id,machine){
      if(machine)return worker(station,...homePosition(machine.id),machine.heading,id%3,machine);
      if(id===5)return worker(station,...homePosition(5),1.32,3);
      if(id===3||id===6){
        const role=id===3?4:5;
        const needle=station.getObjectByName('Test reading '+role)!;
        return time=>{needle.rotation.z=1.38-panelReading(role,time)*(role===4?2.16:1.38)};
      }
    },
  });
  // Skinned bounds cannot be computed reliably from the rig's bind pose.
  workshop.scene.traverse(node=>{
    if(!(node instanceof SkinnedMesh))return;
    if(Array.isArray(node.material))node.boundingSphere=new Sphere(new Vector3(0,.914,.06),1.08);
    else if(node.material.name==='Skin')node.boundingSphere=new Sphere(new Vector3(0,1.56,.116),.562);
    else node.boundingSphere=new Sphere(new Vector3(0,1.261,.09),.684);
    if(!lite&&(Array.isArray(node.material)||node.material.name==='Skin'))node.layers.enable(1);
  });
  return workshop;
}
