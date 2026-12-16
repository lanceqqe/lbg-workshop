import { ExtrudeGeometry, Mesh, Shape, TorusGeometry, type Material, type Object3D } from 'three';
import { casting, screw, turned } from './foundry';
import { batchRigid, cylinder, dark, finish, group, place, ring, steel } from './parts';

// The six webs flare into both the boss and the rim. They share the
// wheel's shaft frame, including the collets and retaining screws.
export function handwheel(parent:Object3D,alloy:Material,lite:boolean) {
  const grip=group(parent,-1.31,1.684,1.249);
  grip.name='Tower · valve';
  const face=finish(0xc29d6b,.89,.28);
  const iron=finish(0x454947,.83,.44);
  const trim=finish(0x75502d,.83,.39);
  const rim=place(grip,new Mesh(new TorusGeometry(.197,.0265,lite?12:36,lite?72:164),alloy));
  rim.name='Valve · gunmetal rim';
  ring(grip,.1755,.0067,trim,0,0,.003);
  if(!lite) {
    for(const z of [-.018,.018])ring(grip,.216,.0017,face,0,0,z);
    ring(grip,.190,.0017,trim,0,0,.0252);
  }
  const web=new Shape();
  web.moveTo(-.028,.034);
  web.bezierCurveTo(-.011,.08,-.008,.137,-.025,.18);
  web.lineTo(.027,.18);
  web.bezierCurveTo(.011,.146,.014,.078,.028,.034);
  web.closePath();
  const shape=new ExtrudeGeometry(web,{depth:.021,curveSegments:lite?4:14,
    bevelSize:.0034,bevelThickness:.0042,bevelSegments:lite?1:4});
  for(let i=0;i<6;i++) {
    const rib=group(grip);
    rib.rotation.z=i*Math.PI/3;
    place(rib,new Mesh(shape,trim),0,0,-.0105);
    casting(rib,.009,.121,.008,.0038,alloy,0,.115,.0145);
    casting(rib,.047,.021,.036,.007,alloy,0,.170);
    if(!lite){
      casting(rib,.016,.028,.042,.006,trim,0,.053);
      screw(rib,0,.166,.018,.006,i*.67);
      cylinder(rib,.006,.003,face,0,.061,.022,10).rotation.x=Math.PI/2;
    }
  }
  turned(grip,[[0,-.045],[.040,-.045],[.045,-.035],[.046,-.024],[.054,-.02],
    [.055,-.014],[.055,.019],[.053,.025],[.046,.029],[.039,.031],[0,.031]],iron)
    .rotation.x=Math.PI/2;
  for(const [r,w,z] of [[.052,.004,.022],[.040,.0028,.03],[.030,.002,.033]])
    ring(grip,r,w,alloy,0,0,z);
  cylinder(grip,.029,.022,face,0,0,.042,6).rotation.x=Math.PI/2;
  cylinder(grip,.016,.025,dark,0,0,.043,28).rotation.x=Math.PI/2;
  screw(grip,0,0,.056,.011,.47);
  const body=group(parent,-1.31,1.684,.96);
  turned(body,[[.048,-.365],[.082,-.34],[.082,-.113],[.091,-.099],[.092,-.041],[.084,-.026],[.071,-.011],
    [.069,.027],[.052,.045],[.045,.065],[.034,.081],[.031,.107],[.026,.107],[.026,-.365],[.048,-.365]],iron).rotation.x=Math.PI/2;
  for(const z of [-.085,-.037,.007,.062])ring(body,z<0?.089:z<.031?.065:.046,.007,alloy,0,0,z);
  // Drill the packing nut and leave running clearance for the sliding stem.
  turned(body,[[.028,.063],[.049,.063],[.049,.098],[.028,.098],[.028,.063]],face,0,0,0,8).rotation.x=Math.PI/2;
  turned(grip,[[.027,-.059],[.037,-.059],[.039,-.045],[.027,-.045],[.027,-.059]],iron).rotation.x=Math.PI/2;
  batchRigid(grip);
  batchRigid(body);
  const stem=group(parent,-1.31,1.684,1.145);
  stem.name='Tower · threaded valve stem';
  cylinder(stem,.024,.166,steel,0,0,-.025).rotation.x=Math.PI/2;
  if(!lite)for(let k=0;k<8;k++)ring(stem,.024,.003,alloy,0,0,k*.008-.036).rotation.y=.105;
  batchRigid(stem);
  return {grip,stem};
}
