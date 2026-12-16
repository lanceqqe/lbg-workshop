import type { Role } from './rounds';
import { bootUpper } from './boot-upper';
import { fabric } from './textiles';
import { tailoredHand } from './glove-last';
import { textureMaterial } from './material-maps';
import { MathUtils, BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Mesh, TubeGeometry, TorusGeometry, Vector3, type Object3D } from 'three';
import { batchDetails, finish, group, place } from './parts';

const bell=(n:number)=>Math.exp(-n*n);
const cord=finish(0xb68858,.01,.79);
const welt=finish(0x231b19,.03,.74);
const grommet=finish(0xae8054,.61,.41);
const grain=finish(0x50342b,.03,.61);

// Cross-sections of a left/right work boot. The two ground contacts at
// -74 and +226 mm are also the heel-strike and toe-off pivots used by IK.
export function boot(foot:Object3D,side:number,worker:Object3D,id:Role) {
  const ankle=worker.worldToLocal(foot.getWorldPosition(new Vector3()));
  const last=group(foot,side*.005,-ankle.y,0);
  last.name='Welted boot';
  const columns=56,smooth=MathUtils.smoothstep;
  // A rounded toe box, narrower waist and higher instep on the inside.
  function point([y,width,rear,toe]:number[],a:number){
    const c=Math.cos(a),s=Math.sin(a);
    const z=(rear+toe+(toe-rear)*c)*.5;
    const foot=1-smooth(y,.058,.118);
    const arch=bell((z-.045)/.051),fore=bell((z-.151)/.066);
    const vamp=smooth(y,.021,.047)*(1-smooth(y,.076,.113));
    const stretch=.0026*Math.cos(88*z+3*s*side)*vamp*bell((z-.118)/.038);
    const taper=1+foot*(.019*c+.108*fore-.123*arch+.049*arch*side*s);
    const offset=-side*.0048*foot*smooth(z,.09,.221);
    const bevel=(1-smooth(y,.004,.021))*.012*arch*smooth(z,.003,.022)*(1-smooth(z,.062,.124));
    return new Vector3(width*s*taper+offset,y+bevel+stretch+
      vamp*(.0075*arch-.0043*side*s*fore),z);
  }
  function sew(rows:number[][],material:typeof grain,name:string){
    const vertices:number[]=[],indices:number[]=[],uv:number[]=[];
    for(const [i,row] of rows.entries())for(let n=0;n<=columns;n++){
      const v=point(row,2*Math.PI*n/columns);
      vertices.push(v.x,v.y,v.z);
      uv.push(n/columns,row[0]/.17);
      const k=i*(columns+1)+n,j=k+1;
      if(i&&n<columns)indices.push(k-columns-1,j-columns-1,k,k,j-columns-1,j);
    }
    const geo=new BufferGeometry();
    geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
    geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
    geo.setIndex(indices);geo.computeVertexNormals();
    place(last,new Mesh(geo,material)).name=name;
  }
  sew([[0,0,.043,.043],[0,.061,-.074,.226],[.002,.063,-.075,.228],[.009,.064,-.076,.229],
    [.014,.064,-.076,.229],[.016,.063,-.075,.228],[.019,.063,-.075,.228],[.020,.061,-.073,.226]],welt,'Outsole');
  const {holes,lacePoint,position}=bootUpper(last,id,side,point);
  fabric(grain,'hide',1.64,.63,.89);
  sew([[.016,.063,-.075,.228],[.019,.065,-.076,.229],[.022,.065,-.076,.229],
    [.023,.064,-.075,.228],[.023,.060,-.071,.224]],grain,'Leather welt');
  sew([[.145,.058,-.064,.081],[.148,.062,-.068,.086],[.15,.063,-.069,.087],
    [.151,.061,-.067,.085],[.153,.062,-.068,.086],[.155,.063,-.069,.087],
    [.161,.0635,-.069,.087],[.163,.062,-.0675,.085],[.165,.063,-.068,.086],
    [.168,.062,-.067,.085],[.17,.059,-.065,.083],
    [.17,.054,-.058,.076],[.168,.051,-.055,.073],[.156,.05,-.054,.071]],grain,'Rolled boot collar');
  function seam(points:Vector3[],radius:number,material:typeof grain,steps=24){
    const line=new CatmullRomCurve3(points);
    place(last,new Mesh(new TubeGeometry(line,steps,radius,6),material));
  }
  // The heel seam and lacing sit on the counter and stays. The thread
  // passes up through the grommet before crossing the tongue.
  for(const sign of [-1,1]){
    seam(Array.from({length:15},(_,j)=>position(1.05+j,Math.PI+.083*sign,j<6?2.16:.98)),.00145,grain);
    for(let i=0;i<holes;i++){
      const p=lacePoint(i,sign,2.77);
      const n=lacePoint(i,sign,4.14).sub(p).normalize();
      const ring=place(last,new Mesh(new TorusGeometry(.00428,.00119,6,14),grommet));
      ring.position.copy(p);
      ring.quaternion.setFromUnitVectors(new Vector3(0,0,1),n);
      if(i<holes-1)seam(Array.from({length:11},(_,j)=>{
        const u=j/10;
        return lacePoint(i+u,sign*(1-2*u),3.7+(2.6+2.22*sign)*Math.sin(Math.PI*u));
      }),.00201,welt,18);
    }
    const ends=[lacePoint(holes-1,sign,3),lacePoint(holes-1,sign*.77,5.6),
      lacePoint(holes-1.11,sign*.12,5.1),lacePoint(holes-1.17,-sign*.43,5.98),
      lacePoint(holes-.91,-sign*.6,5.04),lacePoint(holes-.71,-sign*.23,5.4),
      lacePoint(holes-1,sign*.16,7.27),lacePoint(holes-1.67,sign*.41,6.1)];
    seam(ends,.00179,welt,32);
  }
  // Individually set welt stitches follow the sole around the toe only.
  const row=[.0232,.0633,-.075,.228];
  for(let k=-13;k<=13;k++){
    const a=k*.057;
    seam([point(row,a-.019),point(row,a).add(new Vector3(0,.00048,0)),point(row,a+.019)],.00058,cord,3);
  }
  for(let k=0;k<52;k++){
    const a=2*Math.PI*k/52;
    const p=(u:number,w:number)=>point([.153,.0626+w,-.0686-w,.0866+w],a+u);
    seam([p(-.041,0),p(0,.00033),p(.041,0)],.00052,cord,3);
  }
  batchDetails(last,2);
}

const suede=textureMaterial(finish(0xffffff,.025,.78),'leather',2,1.3,.011);
suede.vertexColors=true;
suede.name='Cut glove leather';

export function grippingGlove(parent:Object3D,worker:Object3D,side:number,r:number){
  fabric(suede,'hide',1,1,.76);
  const shell=group(parent);
  shell.scale.set(1/worker.scale.x,1/worker.scale.y,1/worker.scale.z);
  const leather=group(shell);
  const grip=tailoredHand(leather,side,r*1000,suede);
  const offset=new Vector3(),across=new Vector3(1,0,0);
  return (roll:number,lag:number,load:number,free=0,loose=0,drift=0)=>{
    // Pronation relaxes on release. Rotate about the wrist, not the grip.
    leather.rotation.set(-roll,drift,-side*loose*1.12,'XYZ');
    offset.set(0,.016,-.083);
    leather.position.copy(offset).applyAxisAngle(across,-roll)
      .sub(offset.applyQuaternion(leather.quaternion));
    const release=(r===.021?.92:.27)*(1-load);
    grip(MathUtils.clamp(release-.44*lag,0,1),MathUtils.clamp(release+.37*lag,0,1),free,
      MathUtils.smoothstep(loose,0,.74));
  };
}
