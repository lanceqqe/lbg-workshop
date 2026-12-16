import { MathUtils, type Mesh } from 'three';
import type { Role } from './rounds';

const ease=MathUtils.smoothstep;
const bell=(n:number)=>Math.exp(-n*n);

// Millimetres in the binocular frame. Hold the globe centres and the
// hat contact ring fixed while changing the bone structure below them.
export const eye={x:32.88,y:1659.3,z:135.9,r:12.06};
export const profiles={
  // Bizygomatic width, masseter, cheek fat, mandible length, chin, nasal
  // dorsum, tip, ala, brow, mouth size, lip height, corner, ear, age.
  1:{zyg:1,jaw:2,pad:-1.6,length:1.5,chin:1,bridge:2.6,tip:2.4,ala:1.09,brow:3.3,mouth:.93,lip:21,corner:-1.6,ear:1.08,age:1},
  2:{zyg:-1.2,jaw:-2.5,pad:1.63,length:-4.2,chin:-1.1,bridge:-2.9,tip:-4.4,ala:.92,brow:-.5,mouth:1,lip:29,corner:1.3,ear:.94,age:.14},
  4:{zyg:3.3,jaw:4.5,pad:3.4,length:-2,chin:2,bridge:-4.8,tip:-1.9,ala:1.24,brow:1.1,mouth:1.12,lip:26,corner:1.1,ear:.97,age:.52},
  5:{zyg:.2,jaw:-1.8,pad:.5,length:3.6,chin:2.4,bridge:1.3,tip:1.75,ala:.92,brow:2,mouth:1.01,lip:23,corner:.41,ear:1.01,age:.39},
  7:{zyg:2,jaw:-1,pad:4.4,length:-6.5,chin:-3,bridge:-4.1,tip:-3.8,ala:1.03,brow:-1.2,mouth:.945,lip:26.3,corner:1.3,ear:.97,age:.2},
  9:{zyg:-2.3,jaw:1.5,pad:-2.9,length:5.3,chin:4,bridge:3.5,tip:3.1,ala:.91,brow:3.8,mouth:1,lip:19,corner:-.5,ear:1.04,age:.7},
};

export function sculptFace(face:Mesh,id:Role){
  const f=profiles[id],p=face.geometry.attributes.position;
  const landmark=p.clone(),female=id===2;
  const bias=({1:-.76,2:.69,4:-1.1,5:.89,7:.76,9:-.85})[id];
  const mouthY=female?-67.66:-71.35;
  const neckWidth=({1:49,2:42,4:55,5:47,7:45,9:49})[id];
  const browTilt=({1:-.091,2:.049,4:.028,5:-.034,7:.111,9:-.051})[id];
  const lidDrop=({1:-.94,2:-.24,4:.31,5:-.24,7:-.53,9:-.55})[id];
  const width=({1:.968,2:.983,4:1.014,5:.956,7:.951,9:.936})[id];
  for(let i=0;i<p.count;i++){
    const u=p.getX(i),x=Math.abs(u),y=p.getY(i),z=p.getZ(i);
    const s=Math.tanh(u*.16),front=ease(z,-62,-6);
    const dx=x-eye.x;
    const orbit=(1-ease(Math.abs(dx),11,22))*(1-ease(Math.abs(y),6,15))*ease(z,-11,2);
    // Fiducials live on the original surface. Pigment, brow poses and
    // pursing all refer to the same rolling vermilion border.
    const edge=ease(x,8,27);
    const seam=mouthY-(female?1.28:1.66)*edge+.26*bell((x-11)/4);
    let lv=y;
    if(y< -9){
      if(y>=-41)lv=-9+(y+9)*47/32;
      else if(y>=seam)lv=-56+(y+41)*(-40.55+.00255*x*x)/(seam+41);
      else lv=-96.55+.00255*x*x+(y-seam)*1.13;
    }
    const maskY=y+(lv-y)*ease(z,-40,14)*(1-ease(x,40,73));
    const maskZ=eye.z+z+(z< -50?(-50-z)*.19:0);
    landmark.setXYZ(i,u*.001,(1659+maskY)*.001,maskZ*.001);

    // Keep the occipital volume under the crown. Taper only at the temples.
    // The ear is a complete helix, antihelix and lobe, not a projected card.
    const auricle=ease(x,62,75)*ease(z,-129,-88)*(1-ease(z,-59,-38))*(1-ease(Math.abs(y+18),35,56));
    const earHeight=bell((y+30)/39)*auricle;
    let px=u*(1+(width-1)*ease(x,34,72)*(1-orbit));
    let py=y+auricle*((y+13)*(f.ear-1)-2.4*f.age+.91*s);
    const skull=ease(-z,89,145);
    let pz=z+eye.z+Math.max(0,-46-z)*(female?.142:.196)*(1-.83*skull);
    px+=s*(2.25*(f.ear-1)*auricle+earHeight*(1.7*s*bias-2.1));
    pz+=auricle*(1.2+1.6*s*bias);

    // Mandibular ramus, chin pad and cheek planes are independent. Offsets
    // follow the wrap of the cheeks well past the nasolabial sulcus.
    const jaw=bell((x-51)/23)*bell((y+83)/31)*ease(z,-95,-48);
    const jawline=bell((y+97+.28*x)/38)*ease(z,-92,-25);
    const chin=bell(x/28)*bell((y+103)/17)*front;
    const cheek=bell((x-51)/21)*bell((y+27+.24*(x-39))/17)*ease(z,-41,0);
    const pad=bell((x-44)/21)*bell((y+56)/24)*ease(z,-45,6);
    const peak=bell((x-43)/19)*bell((y+23+.21*dx)/13)*front;
    const hollow=bell((x-53)/16)*bell((y+52+.38*(x-49))/16)*front;
    px+=s*(f.jaw*jaw+f.zyg*cheek+.65*f.pad*pad-.8*hollow);
    py-=f.length*jawline+(f.age*2.7-.41*s*bias)*pad;
    pz+=f.chin*chin+f.pad*pad+(.84+.42*f.zyg)*cheek+(female?.6:1.6)*peak-1.3*hollow;
    pz-=(1.2+.65*f.age)*bell(x/16)*bell((y+89)/4)*front;
    pz-=(female?.09:id===5?.98:.37)*bell(u/3.3)*bell((y+101)/6)*front;
    const jowl=bell((x-34)/12)*bell((y+88)/18)*front;
    const hollowTemple=bell((x-66)/12)*bell((y-9)/18)*ease(z,-81,-29);
    px+=s*(2.94*f.age*jowl-1.8*f.age*hollowTemple);
    py-=4.13*f.age*jowl;
    pz+=1.38*f.age*jowl;
    const cheekSlope=bell((y+56)/29)*bell((x-59)/12)*ease(z,-63,-15);
    px+=s*cheekSlope*(id===7?4.7:female?1.56:id===4?3.7:id===9?-.38:.86);
    const temple=bell((y-47)/38)*ease(z,-93,15);
    pz+=temple*(id===7?3.1:id===2?2.45:id===1?-2.5:id===9?-4.1:-1.1);
    const chinSide=bell((x-22)/17)*bell((y+108)/19)*front;
    px+=s*chinSide*(female?-1.5:id===7?-1.1:id===4?2.85:id===9?1.69:.38);
    py+=chinSide*(id===7?2.38:1.36);
    // Arched cartilage, rounded alae and a separate philtrum.
    const bridge=bell(x/11.2)*bell((y+15)/21)*ease(z,5,21);
    const tip=bell(x/13)*bell((y+34)/12.6)*ease(z,13,35);
    const wing=bell((x-12)/9)*bell((y+37)/9)*ease(z,8,24);
    const nose=bell((y+35)/20)*ease(z,13,32)*(1-ease(x,16,30));
    px+=u*(f.ala-1)*nose+(tip+.37*bridge)*bias*1.72;
    py+=tip*(id===2?.55:id===1?-3.15:id===7?1.27:id===9?-2.1:-.82)+.46*s*wing;
    pz+=f.bridge*bridge+f.tip*tip+1.4*wing;
    const bulb=bell(x/9.3)*bell((y+34.5)/6.7)*ease(z,24,36);
    px+=u*bulb*(id===1?.37:id===7?.21:id===9?-.085:.079);
    pz+=bulb*(id===1?1.91:id===7?1.3:id===9?.36:.87);
    pz+=.28*(bell((x-4.1+.093*(y+53))/2.3)-.42*bell(x/3.5))*bell((y+54)/7.6)*front;
    // Supraorbital ridge and lower lid. The central rim stays fitted
    // to the cornea so the iris never pushes through a cheek on a glance.
    const ridge=bell((x-27)/24)*bell((y-15-.085*dx)/8.6)*front;
    const trough=bell((x-30)/18)*bell((y+12.7-.021*dx*dx)/2.5)*front;
    const bag=bell((x-34)/16)*bell((y+10.4-.016*dx*dx)/3.1)*front;
    pz+=(1-orbit)*(1.17+f.brow)*ridge
      +(.093+.65*f.age)*(-1.06*trough+.92*bag)*ease(-y,5,9);
    const lidArc=7.6-.015*dx*dx+.06*dx+browTilt*dx;
    const lidSlope=bell(dx/14.3)*front;
    const foldUp=bell((y-lidArc)/1.53)*lidSlope;
    const hood=bell((y-lidArc-2.6)/2.9)*lidSlope;
    pz+=(.29+.48*f.age)*(-foldUp+1.33*hood);
    const sclera=(female?0:1.09)+browTilt*dx+lidDrop*ease(y,-2,4);
    py+=orbit*sclera;
    // Slide both lid margins around the fixed eye rather than flattening
    // them into the globe when the upper lid is lowered.
    // Bound the derivative of the arc near the equator. Directly
    // subtracting two sphere intersections pinches the lower eyelid
    // into a crescent where one of the rays becomes tangent.
    const ball=12.92**2-dx*dx-(y+.5*sclera)**2;
    const ride=-sclera*(y+.5*sclera)/Math.sqrt(Math.max(38,ball));
    pz+=orbit*ride*ease(z,1,7)*(1-ease(Math.abs(dx),8,12))*(1-ease(Math.abs(y),5.2,9.8));
    py+=(1-orbit)*(.87*bias*s-.79*f.age)*ridge;

    // The mouth sits in the dental arch. Keep the two lip rolls intact.
    const oral=front*bell((y-mouthY)/18)*(1-ease(x,18,42));
    const corner=bell((x-23)/9)*bell((y-seam)/10)*front;
    const lips=bell((y-seam)/9)*bell(x/24)*front;
    const fullness=id===1?-.22:id===4?.23:id===7?.08:id===9?-.17:0;
    px+=(f.mouth-1)*u*oral;
    py+=(f.lip-96.55-mouthY)*oral+corner*(f.corner+.72*bias*s)+(y-seam)*fullness*lips;
    const crest=bell((x-6.2)/4.3)-.45*bell(x/3.5);
    const vermilion=bell((y-seam)/3.3)*bell(x/22)*front;
    py+=vermilion*(.52*crest-.39*(y-seam));
    pz+=.44*crest*bell((y-seam-3.1)/3.6)*lips;
    pz+=fullness*8*lips-1.52*corner+(female?-2.3:id===9?-2.4:-1.55)*oral;
    // Sculpt both banks of the smile line with a slight left/right bias.
    const line=x-18.2+.365*(y+44)+.005*(y+57)**2+.61*bias*s;
    const fold=bell((y+60)/21)*front;
    pz+=(.22+f.age*.73)*fold*(1.56*bell((line-5)/6.3)-1.07*bell(line/2.6));
    // Short, broken creases cross the brow plane and radiate from the
    // outer canthus. The oldest operators also have a lower cheek fold.
    if(f.age>.25&&front>.1){
      const offset=dx-13, drift=.51*Math.sin(u*.238)+.77*Math.sin(u*.095+.34*id);
      const browY=y-34+.0031*x*x+drift+1.15*s*bias;
      const browLine=bell(browY/1.82)+.72*bell((browY-7.5)/1.73)+.57*bell((browY+5.4)/1.82);
      const out=y+.12*offset-.5*drift;
      const feet=bell((out-.25*offset-1.1)/1.3)+bell((out+.23*offset+3.1)/1.36);
      pz-=f.age*f.age*front*(.78*browLine*bell(x/37)*ease(y,16,24)
        +.73*feet*bell((offset-10)/8)*ease(offset,0,6));
      const lower=x-26+.26*(y+79);
      pz-=f.age*front*bell((y+83)/12)*bell(lower/3.1);
    }
    const furrow=bell((x-5+.16*(y-18))/2.4)*bell((y-19)/10)*front;
    pz-=f.age*.87*furrow;
    const lowerArc=y+15.2-.011*dx*dx-.041*dx;
    const cheekFold=bell(lowerArc/2.1)*bell((dx-3)/16);
    pz-=f.age*f.age*.58*cheekFold*front;

    // Continue the neck into the existing stand collar. Only compress the
    // trapezius, preserving the under-chin shelf and the throat in profile.
    const back=1-ease(z,-81,-27);
    const neck=ease(-y,120-39*back,155-6*back);
    if(neck>0){
      const theta=Math.atan2(z+111,u);
      const strap=bell((Math.abs(theta-Math.PI/2)-.76-.005*(y+130))/.126);
      const throat=bell(x/12)*bell((y+146)/13)*front;
      const span=neckWidth+1.76*strap;
      px+=neck*(span*Math.cos(theta)-px);
      pz+=neck*(34+(span+3.1)*Math.sin(theta)+3.6*throat-pz);
      py-=neck*ease(-y,129,169)*32.5;
      py+=ease(-y,157,165.5)*(-202+.16*(170+y)-py);
    }
    p.setXYZ(i,px*.001,(eye.y+py)*.001,pz*.001);
  }
  face.geometry.setAttribute('landmark',landmark);
  face.geometry.computeVertexNormals();
}
