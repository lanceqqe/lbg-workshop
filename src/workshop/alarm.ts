import { AmbientLight, MathUtils, Sprite, type PerspectiveCamera, type PointLight, type Scene } from 'three';
import { lampHalo } from './gallery';
import { batchRigid, box, brass, cylinder, dark, finish, group, place } from './parts';
import { radial, towerCenter, towerRadius } from './views';

// Fixed red lanterns over the gallery mains. Cast the moving reflection with
// the idle inspection lamp so the number of point lights never changes.
export function makeAlarm(scene:Scene, camera:PerspectiveCamera, spill:PointLight) {
  const assembly=group(scene);
  assembly.name='Gallery · emergency lanterns';
  const housings=group(assembly), halos=group(assembly);
  const glass=finish(0x581b12,.15,.28);
  glass.emissive.setHex(0xff1104);
  glass.emissiveIntensity=0;
  const halo=lampHalo();
  halo.color.setHex(0xff281b);
  halos.visible=false;
  for(let i=0;i<28;i+=2){
    const angle=(i+.5)*Math.PI/14;
    const centre=radial(angle,towerRadius-.51,4.085);
    const base=group(housings,centre.x,centre.y,centre.z);
    base.rotation.y=angle+Math.PI;
    cylinder(base,.056,.13,dark,0,-.144,0,12);
    cylinder(base,.091,.172,glass,0,0,0,20);
    for(const side of [-1,1]){
      cylinder(base,.108,.031,brass,0,side*.096,0,20);
      cylinder(base,.082,.02,dark,0,side*.118,0,16);
      box(base,.009,.171,.013,brass,side*.058,0,.071);
    }
    const glow=place(halos,new Sprite(halo));
    glow.position.copy(radial(angle,towerRadius-.64,centre.y));
    glow.scale.setScalar(1.17);
  }
  batchRigid(housings);
  const reflected=new AmbientLight(0xff0c04,0);
  assembly.add(reflected);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const normal=spill.color.clone();
  let active=false, last=0;
  function stop(){
    if(!active)return;
    active=false;
    glass.emissiveIntensity=reflected.intensity=spill.intensity=0;
    spill.color.copy(normal);spill.distance=1.14;
    halos.visible=false;
  }
  function tick(){
    const clock=scene.userData.cascadeClock as number|undefined;
    const age=Number(scene.userData.ruinTime??0);
    if(clock===undefined && (!active||!scene.userData.ruined||age>=4.1)){stop();return;}
    active=true;
    if(clock!==undefined)last=clock;
    const phase=(last+age)*4.65;
    const power=MathUtils.smoothstep(last,0,.38)*(1-MathUtils.smoothstep(age,.6,4.1));
    const intensity=power*(reduced.matches?.52:.085+.915*(.5-.5*Math.cos(phase))**2);
    glass.emissiveIntensity=intensity*8.4;
    halos.visible=true;
    halo.opacity=.06+intensity*.931;
    reflected.intensity=.66*intensity;
    const a=Math.atan2(camera.position.x,camera.position.z-towerCenter.z)+(reduced.matches?0:.31*Math.sin(phase));
    const r=MathUtils.clamp(Math.hypot(camera.position.x,camera.position.z-towerCenter.z)-1.8,3.2,10.1);
    spill.position.set(r*Math.sin(a),4.31,towerCenter.z+r*Math.cos(a));
    spill.color.setHex(0xff1106);
    spill.distance=10.5;
    spill.intensity=(age>0?13:42)*intensity;
  }
  return {tick,stop};
}
