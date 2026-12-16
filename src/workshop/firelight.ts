import { Color,PointLight,Vector3,type Object3D,type Scene } from 'three';

// Reassign existing local bulbs to the affected machines. A light stays
// with its bearing instead of jumping to the hottest point in the room.
// Three's PBR materials therefore keep their original light/shadow layout.
export function fireLights(scene:Scene){
  const slots:ReturnType<typeof slot>[]=[];
  function slot(light:PointLight){
    return {
      light,owner:null as Object3D|null,
      home:light.position.clone(),colour:light.color.clone(),initial:light.intensity,range:light.distance,
      centre:new Vector3(),flux:new Color(),total:0,reach:0,
    };
  }
  scene.traverse(n=>{
    if(n instanceof PointLight&&/^(Bench light \d+|Moving bench rim|Work bench · cool rim|Tower · crown light)$/.test(n.name))
      slots.push(slot(n));
  });
  const assignments=new Map<Object3D,typeof slots[number]|undefined>();
  function assign(root:Object3D){
    const tower=root.name==='central-engine';
    const own=tower?'Tower · crown light':'Bench light '+(Number(root.name.slice(8))-1);
    const item=slots.find(s=>!s.owner&&s.light.name===own)??(!tower?
      slots.find(s=>!s.owner&&s.light.name.endsWith('rim'))??
      slots.find(s=>!s.owner&&s.light.name.startsWith('Bench light ')):undefined);
    assignments.set(root,item);
    if(item){
      item.owner=root;
      item.home.copy(item.light.position);item.colour.copy(item.light.color);
      item.initial=item.light.intensity;item.range=item.light.distance;
    }
    return item;
  }
  return {
    begin(){
      for(const s of slots){
        s.total=s.reach=0;
        s.centre.setScalar(0);s.flux.setRGB(0,0,0);
      }
    },
    add(root:Object3D,position:Vector3,power:number,temperature:number,range:number){
      if(power<.002)return;
      const s=assignments.has(root)?assignments.get(root):assign(root);
      if(!s)return;
      s.total+=power;
      s.reach=Math.max(s.reach,range);
      s.centre.addScaledVector(position,power);
      s.flux.r+=power;
      s.flux.g+=power*(.064+.286*temperature);
      s.flux.b+=power*(.006+.042*temperature*temperature);
    },
    apply(){
      for(const s of slots)if(s.owner){
        const light=s.light;
        light.intensity=s.total;
        if(!s.total)continue;
        light.color.copy(s.flux).multiplyScalar(1/s.total);
        light.position.copy(s.centre).multiplyScalar(1/s.total);
        if(light.parent!==scene)light.parent?.worldToLocal(light.position);
        light.distance=s.reach;
      }
    },
    reset(){
      for(const s of slots)if(s.owner){
        s.owner=null;
        s.light.position.copy(s.home);s.light.color.copy(s.colour);
        s.light.intensity=s.initial;s.light.distance=s.range;
      }
      assignments.clear();
    },
  };
}
