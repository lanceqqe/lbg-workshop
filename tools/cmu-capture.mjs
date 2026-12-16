// CMU Graphics Lab ASF/AMC. Distances in metres, Y up, 120 measurements/s.
import {Vector3,Quaternion,Euler} from 'three';
import {readFileSync} from 'node:fs';
export function  readMotion(asf,amc){
  const skeleton=readFileSync(asf,'utf8').replaceAll('\r','');
  const motion=readFileSync(amc,'utf8').replaceAll('\r','');
  const quat=([x=0,y=0,z=0])=>new Quaternion().setFromEuler(new Euler(x*Math.PI/180,y*Math.PI/180,z*Math.PI/180,'ZYX'));
  const bones={};
  for(const block of skeleton.split(':bonedata')[1].split(':hierarchy')[0].split(/\bbegin\b/).slice(1)){
    const get=k=>block.match(new RegExp('\\b'+k+' +([^\\n]+)'))?.[1].trim().split(/\s+/)??[];
    bones[get('name')[0]]={axis:quat(get('axis')),dir:new Vector3(...get('direction').map(Number)).multiplyScalar(+get('length')*.056444),keys:get('dof')};
  }
  const hierarchy=skeleton.split(':hierarchy')[1].trim().split('\n').slice(1,-1).map(line=>line.trim().split(/\s+/));
  return motion.split(/^\d+\s*$/m).slice(1).map(block=>{
    const data={};
    for(const line of block.trim().split('\n')){const [key,...vals]=line.split(/\s+/);data[key]=vals.map(Number)}
    const pos={root:new Vector3(...data.root).multiplyScalar(.056444)},rot={root:quat(data.root.slice(3))};
    for(const [parent,...children] of hierarchy)for(const name of children){
      const {axis,dir,keys}=bones[name];
      const local=quat(['rx','ry','rz'].map(key=>data[name]?.[keys.indexOf(key)]??0));
      rot[name]=rot[parent].clone().multiply(axis).multiply(local).multiply(axis.clone().invert());
      pos[name]=dir.clone().applyQuaternion(rot[name]).add(pos[parent]);
    }
    const chest=new Euler().setFromQuaternion(rot.thorax,'YXZ');
    return {pos,root:data.root.slice(3),chest:[chest.x,chest.y,chest.z]};
  });
}
