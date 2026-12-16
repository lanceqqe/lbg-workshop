import { Color, Float32BufferAttribute, LatheGeometry, Mesh, Vector2, type MeshStandardMaterial } from 'three';
import { finish } from './parts';
import { sew } from './sewing';
import { fabric } from './textiles';

const {sin,cos,PI}=Math;
const bell=(n:number)=>Math.exp(-n*n);
const wax=finish(0xffffff);
const hide=finish(0xffffff);
wax.name='Linen topstitch';
hide.name='Worn elbow patches and turned cuffs';

// Two turned lips, a dark rebate and a domed centre. Share the casting,
// but seat each individual button on the moving normal of its own cuff.
const profile=[[0,-1.7,.3],[4,-1.6,.41],[5.62,-.51,.7],[6.06,.36,1],
  [6.08,1.3,.81],[5.76,1.91,1.21],[5.12,2.1,1.04],[4.63,1.85,.64],
  [4.25,1.32,.29],[3.93,1.67,.66],[3.56,2,1.15],[1.84,2.67,.94],[0,2.91,1.09]];
const button=new LatheGeometry(profile.map(([r,d])=>new Vector2(r*.001,d*.001)),28);
const patina:number[]=[];
for(let i=0;i<button.attributes.position.count;i++){
  const row=i%profile.length;
  const worn=profile[row][2]*(row===4&&Math.floor(i/profile.length)%2?.56:1);
  patina.push(worn,worn,worn*(row===8?.55:1));
}
button.setAttribute('color',new Float32BufferAttribute(patina,3));
const oldGold=finish(0xc38b49,.69,.34),horn=finish(0xc09061,.08,.51),bronze=finish(0x9c6634,.63,.39);
for(const m of [oldGold,horn,bronze])m.vertexColors=true;
export function cuffButton(trade:number){
  const pin=new Mesh(button,trade===2?horn:trade===7||trade===4?bronze:oldGold);
  if(trade===2)pin.scale.setScalar(.87);
  return pin;
}

type Cut={a:number;start:number;end:number;roll:number;cols:number;rows:number;cutRows:number};

// Pin every piece of trim to the same triangles that flex at the elbow.
// Keep the tight underneath of the armhole free of raised details.
export function sleeveTrim(mesh:Mesh,wool:MeshStandardMaterial,trade:number,side:number,
    {a,start,end,roll,cols,rows,cutRows}:Cut){
  const guard=trade===4||trade===7;
  const patched=trade===5||trade===7;
  const linen=trade===2;
  const material=linen?fabric(wax,'linen',1,2,.56):fabric(hide,'hide',1.45,2.1,.82);
  const piece=sew(mesh,material,'Sleeve welts and reinforcement',cols,rows);
  const at=(u:number,d:number,z:number,color:number,shade=1)=>
    ({u:2*u-1,v:(d-start)/(end-start)*cutRows/rows,d:z,color,shade});
  const shade=new Color().copy(wool.color);
  const binding=guard?trade===4?0x683221:0x372533:shade.clone().multiplyScalar(.69).getHex();
  const thread=guard?0xb9975c:linen?0xecce9b:trade===9?0xd4a75d:0xc2a579;

  if(patched){
    // Full-grain reinforcement, biased to the outside of the bend. The
    // small return at the edge hides the cut even at grazing angles.
    const colour=trade===7?0x492c2a:0x5a392c;
    const ring=[.002,.11,.19,.28,.36,.44,.53,.61,.68,.74,.793,.84,.869,.891,.91,.94,.953,.978,.993,1,1.005];
    const radius=trade===7?.13:.151;
    const length=trade===7?.057:.065;
    const patch=(s:number,r:number)=>{
      const theta=2*PI*s;
      const x=r*cos(theta),y=r*sin(theta);
      const u=.5+side*.079+radius*x+side*.021*y;
      const d=a+.006+length*y-.006*x*side+.003*sin(4*theta)*r;
      const crease=bell((r-.895)/.029),rim=bell((r-.965)/.02);
      const z=2.27+.54*(1-r*r)+.38*rim-.72*crease-(r>.988?1.69*(r-.988)/.017:0);
      const wear=bell((x+.15)/.47)*bell((y-.24)/.54)+.42*bell((x-.51)/.32)*bell((y+.22)/.46);
      return {u,d,z,shade:.79+.72*wear-.36*crease+.57*rim+.08*cos(4*theta+3*r)};
    };
    piece.grid(92,ring.length-1,(s,t)=>{
      const {u,d,z,shade}=patch(s,ring[Math.round(t*(ring.length-1))]);
      return at(u,d,z,colour,shade);
    });
    // Individual short lengths of sunk thread instead of a dashed albedo.
    for(let i=0;i<64;i++){
      piece.grid(2,2,(s,t)=>{
        const {u,d,z}=patch((i+.12+.72*s)/64,.893+.020*(t-.5));
        return at(u,d,z+.59+.52*sin(PI*t),thread,(.67+.26*sin(PI*t))*(.76+.24*sin(PI*s)));
      });
    }
  }

  // The sleeve head is set into a pressed seam. Join it to the long
  // outside seam with the same bias as the nap of the wool.
  const cap=(u:number)=>.028+.022*cos(2*PI*u)+.0055*sin(2*PI*u);
  const full=linen||trade===7;
  piece.grid(cols*2,4,(u,t)=>{
    const row=Math.round(t*4);
    return at(u,cap(u)+.006*(t-.5),[.25,.78,1.31,1.22,.34][row],
      shade.getHex(),[.72,.59,1.04,1.21,.86][row]);
  },true);
  const bias=(d:number)=>.5+side*(.204+.014*sin(9*d+.89*trade));
  const seamStart=cap(bias(0))+.003;
  piece.grid(4,cutRows,(t,v)=>{
    const d=seamStart+(end-roll-seamStart)*v;
    const row=Math.round(t*4);
    return at(bias(d)+.014*(t-.5),d,[.22,.65,1.1,.76,.19][row],shade.getHex(),[.86,.52,1.18,1.11,.84][row]);
  },true);
  // An actual doubled cuff and placket with a rolled welt at each end.
  // A gauntlet has a broad leather sleeve between the two bindings.
  if(guard){
    piece.grid(cols*2,24,(u,t)=>{
      const pinch=bell((t-.108)/.047)+bell((t-.896)/.032);
      const r=sin(PI*t);
      return at(u,end-roll+t*roll,1.59+.42*r+.86*pinch,binding,.95-.25*pinch+.12*cos(5*PI*t));
    },true);
  }
  for(const [w,sign] of [[roll,1],[.005,-1]]){
    const edge=guard?1.5:0;
    piece.grid(cols*2,6,(u,t)=>{
      const row=Math.round(6*t);
      const piping=[.29,.89,1.52,1.68,1.45,.81,.21][row];
      const tone=[.45,.66,1.01,1.37,.92,.78,.62][row];
      return at(u,end-w+sign*.007*(t-.5),edge+piping,binding,tone);
    },sign===1);
    const count=guard?63:55;
    for(let k=0;k<count;k++){
      piece.grid(2,1,(s,t)=>{
        const u=(k+.13+.68*s)/count;
        return at(u,end-w+sign*(.0052+.001*t),edge+.61+.47*sin(PI*s),
          thread,(.71+.27*sin(PI*s))*(full?.84:.74));
      },sign===1);
    }
  }
  if(!linen){
    piece.grid(6,18,(t,v)=>{
      const dist=end-roll-.003+v*(roll-.001);
      const u=.5+side*(.136+.011*v);
      const row=Math.round(6*t);
      return at(u+.029*(t-.5),dist,(guard?2:0)+[.23,.54,1.22,1.86,1.4,.85,.26][row],
        binding,[.4,.59,1.03,1.38,1.16,.81,.42][row]);
    },true);
  }
  return piece.finishCut();
}
