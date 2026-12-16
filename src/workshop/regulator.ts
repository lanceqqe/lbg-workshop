import { ManualDrive } from './manual-drive';
import { CatmullRomCurve3, LatheGeometry, Mesh, TubeGeometry, Vector2, Vector3, type Object3D } from 'three';
import { batchDetails, box, cylinder, finish, group, place, ring } from './parts';
import { textureMaterial } from './material-maps';
import { pressureDial } from './instrument';

export function makeRegulator(base:Object3D) {
  const bronze=textureMaterial(finish(0xe4a967,.78,.46),'cast-iron',3,1,.005);
  const enamel=textureMaterial(finish(0x315655,.53,.6),'cast-iron',2,1,.008);
  const nickel=finish(0x9daba7,.78,.28);
  const black=finish(0x171818,.32,.58);
  const copper=finish(0xb36036,.77,.34);
  const rubbedBrass=finish(0xc29d68,.84,.38);
  const darkBrass=finish(0x59402a,.67,.59);
  const half=Math.PI/2;
  function turn(parent:Object3D,profile:number[][],mat:typeof bronze,x:number,y:number,z:number) {
    const geom=new LatheGeometry(profile.map(([r,h])=>new Vector2(r,h)),48);
    return place(parent,new Mesh(geom,mat),x,y,z);
  }
  function line(points:number[][],radius:number) {
    const path=new CatmullRomCurve3(points.map(([x,y,z])=>new Vector3(x,y,z)));
    place(base,new Mesh(new TubeGeometry(path,32,radius,9,false),copper));
  }
  // Stepped casting, recessed feet and a narrow brass datum strip.
  box(base,.177,.013,.56,black,0,.0065);
  box(base,.171,.027,.551,enamel,0,.025);
  box(base,.161,.005,.544,bronze,0,.04);
  box(base,.152,.006,.535,black,0,.045);
  for(const side of [-1,1]) {
    const z=side*.195;
    turn(base,[[0,.047],[.067,.047],[.071,.05],[.071,.056],[.064,.059],[.061,.067],
      [.061,.087],[.067,.091],[.067,.099],[.062,.102],[0,.102]],enamel,0,0,z);
    for(const h of [.056,.093,.101]) ring(base,.067,.0026,bronze,0,h,z).rotation.x=half;
    turn(base,[[0,.101],[.062,.101],[.062,.106],[.057,.11],[.024,.11],[.021,.115],[0,.115]],bronze,0,0,z);
    // The collar has a polished shoulder and a dark oil groove around the screw.
    ring(base,.0585,.0011,rubbedBrass,0,.1081,z).rotation.x=half;
    ring(base,.024,.00145,darkBrass,0,.113,z).rotation.x=half;
    for(let i=0;i<36;i++) {
      const a=i*Math.PI/18;
      box(base,.00125,.0014,i%3?.006:.012,black,.049*Math.sin(a),.1102,z+.049*Math.cos(a)).rotation.y=a;
      if(i%6===0) {
        const x=.036*Math.sin(a), depth=z+.036*Math.cos(a);
        cylinder(base,.0048,.002,nickel,x,.111,depth,12);
        box(base,.007,.0009,.0013,black,x,.112,depth).rotation.y=a+.4;
      }
      if(i%3===0) box(base,.004,.028,.008,enamel,.062*Math.sin(a),.075,z+.062*Math.cos(a)).rotation.y=a;
    }
    for(const x of [-.066,.066]) {
      cylinder(base,.009,.004,nickel,x,.049,side*.252);
      cylinder(base,.0065,.007,bronze,x,.053,side*.252,6);
    }
    box(base,.119,.03,.029,enamel,0,.062,side*.114);
    for(const x of [-.047,.047]) cylinder(base,.008,.009,bronze,x,.081,side*.114,6);
    line([[side*.046,.083,.15],[side*.078,.079,.116],[side*.078,.074,-.116],[side*.046,.083,-.15]],.0045);
  }
  cylinder(base,.019,.274,nickel,0,.085).rotation.x=half;
  for(let i=-4;i<=4;i++) {
    cylinder(base,.032,.01,i%2?enamel:bronze,0,.085,i*.022).rotation.x=half;
    ring(base,.031,.0018,nickel,0,.085,i*.022+.004);
  }
  // The gauge stands behind the stationary hand, clear of the travelling sign.
  const post=.048, depth=-.296;
  line([[.052,.083,-.15],[post+.043,.092,-.235],[post,.147,depth],[post,.344,depth]],.011);
  for(const h of [.144,.17,.298,.322]) cylinder(base,.018,.015,bronze,post,h,depth,8);
  const gauge=group(base,post,.384,depth);
  gauge.rotation.y=-.16;
  gauge.rotation.x=-.09;
  cylinder(gauge,.073,.046,enamel).rotation.x=half;
  ring(gauge,.071,.006,bronze,0,0,.024);
  ring(gauge,.062,.002,nickel,0,0,.027);
  cylinder(gauge,.062,.004,pressureDial(true),0,0,.024,56).rotation.x=half;
  const needle=group(gauge,0,0,.032);
  needle.name='Regulator · needle';
  const check=new ManualDrive('spring',2.12).bind(needle).bind(gauge,1,'z',.062);
  box(needle,.003,.061,.002,black,0,.018);
  cylinder(needle,.007,.005,bronze,0,0,.002).rotation.x=half;
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4;
    cylinder(gauge,.0024,.003,nickel,.071*Math.cos(a),.071*Math.sin(a),.030,8).rotation.x=half;
  }
  batchDetails(gauge,0);
  batchDetails(base,0);
  return {gauge,needle,animate(t:number,load:number){
    needle.rotation.z=check.read(.31-.96*load+(.004+.012*load)*Math.sin(13*t));
  }};
}
