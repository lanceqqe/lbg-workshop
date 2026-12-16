import { dressJoinery } from './joinery';
import { fitInterlock } from './interlock';
import { shareSurfaces } from './material-maps';
import { buildCastings } from './parts';
import { limitLampRanges } from '../render/local-light';
import { dressMetal } from "./metal";
import { circulation } from './circulation';
import { makeMotes } from './motes';
import { workshopReflections } from './reflections';
import { AmbientLight, Fog, HemisphereLight, Mesh, Scene } from 'three';
import { makeCentralMachine } from './central-machine';
import { makeStations, type StationOptions } from './stations';
import { makeTower } from './tower';
import { daylight } from './daylight';
import { wetReturns } from '../render/water';
import { fitLineShaft } from './line-shaft';

export function makeRoom(lite: boolean, options?: StationOptions & { paving?:Parameters<typeof shareSurfaces>[1] }) {
  return buildCastings(!lite,()=>shareSurfaces(()=>assembleRoom(lite,options),options?.paving));
}

function assembleRoom(lite:boolean,options?:StationOptions){
  const scene = new Scene();
  scene.environment = workshopReflections();
  scene.environmentIntensity = lite?.49:.394;
  // In the live workshop extinction is integrated once along the view
  // ray. Three's distance fog would attenuate the same window twice.
  if(lite)scene.fog = new Fog(0x465b6b,8,34.5);
  scene.userData.glazing=!lite;
  scene.add(new HemisphereLight(daylight.diffuse,0x6c584a,lite?.61:.418),
    new AmbientLight(daylight.diffuse,lite?.076:.054));
  const sky = makeTower(scene,lite);
  fitInterlock(scene);
  const dust = makeMotes(scene,lite);
  const engine = makeCentralMachine(scene, lite);
  const { animateStations:stations, workBenchStation } = makeStations(scene, lite, options);
  const flow = circulation(scene,lite);
  const line=fitLineShaft(scene,lite);
  wetReturns(scene,line.branches.map(b=>b.run.returnRun.at(-1)!));
  const animateSky = (time:number) => {scene.userData.airTime=time;sky(time);dust(time);};
  const animateStations=(time:number,position:number,ready:number)=>{
    stations(line.advance(time),position,ready,time);
    line.display(time);
  };
  if(!lite)dressJoinery(scene);
  dressMetal(scene,lite);
  if(!lite)limitLampRanges(scene);
  const animateMachine = (time:number,focus:number)=>{
    const shaft=line.advance(time);
    engine(shaft,focus,time);
    flow(shaft,time);
  };
  // At ceiling height a shadow texel spans centimetres. Keep the full silhouette
  // for the bench lamp, but omit screws and trim from the roof pass.
  if (!lite) scene.traverse(node => {
    if(!(node instanceof Mesh)||node.material.transparent)return;
    // The load-bearing ironwork has to interrupt the same projected rays
    // that draw the lead on the floor. The coloured panes are in the map.
    const structural=/^(Hall · (columns and trusses|crown|walls and sills)|Pattern stores|Line · )/.test(node.parent?.name??'');
    if(structural||node.userData.armillary){
      node.receiveShadow=node.castShadow=true;
    }
    if(!node.castShadow)return;
    if(node.userData.inlay)return;
    const geometry = node.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (node.userData.armillary||node.parent?.name==='Flywheel'||geometry.boundingSphere!.radius * node.scale.length() / Math.sqrt(3) > .315) node.layers.enable(1);
  });
  return { scene, animateSky, animateMachine, animateStations, workBenchStation };
}
