import { mount, type Mount } from './parts-index';
import { CatmullRomCurve3, Mesh, TubeGeometry, Vector3, type Material, type Object3D } from 'three';
import { curvedSection } from './flagstones';
import { turned } from './foundry';
import { brass, box, cylinder, group, place } from './parts';
import { radial, terraces, towerCenter } from './views';

const tau=Math.PI*2;
export type RailSection={angle:number;level:number;span:number};
export const railSections=new WeakMap<Mount,RailSection>();
export const railProfile={offset:.13,height:.827,opening:.18};

// Each run starts and ends on the jamb of a stair. Subdivide the remaining
// arc, so there is never a chord across an opening or an orphaned end post.
export function makeBalustrade(bays:Object3D[],stairs:number[][],lite:boolean,
  iron:Material,bronze:Material,grip:Material){
  for(const level of [2,3]){
    const radius=terraces[level].inner+railProfile.offset,h=terraces[level].floor;
    const gaps=stairs[level].map(a=>(a+tau)%tau).sort((a,b)=>a-b);
    const sector=(a:number)=>bays[Math.floor(((a+tau)%tau)*bays.length/tau)];
    const frame=(a:number,y:number)=>{
      const p=radial(a,radius,h+y);
      const n=group(sector(a),p.x,p.y,p.z);
      n.rotation.y=a;
      return n;
    };
    function post(a:number,end:boolean){
      const base=frame(a,0);
      const size=end?1.21:1;
      base.scale.set(size,1,size);
      cylinder(base,.082,.025,iron,0,.0125,0,8);
      cylinder(base,.066,.038,bronze,0,.044,0,8);
      if(!lite){
        for(const side of [-1,1]){
          const bracket=group(base,0,.767,.043*side);
          box(bracket,.086,.034,.013,bronze);
          cylinder(bracket,.008,.018,iron,0,-.001,.004*side,6).rotation.x=Math.PI/2;
        }
        cylinder(base,.063,.006,iron,0,.843,0,8);
      }
      if(!lite)for(let k=0;k<4;k++)
        cylinder(base,.008,.009,brass,.068*Math.sin(k*Math.PI/2),.029,.068*Math.cos(k*Math.PI/2),6);
      const outline=lite?[[.052,.057],[.042,.185],[.027,.239],[.024,.662],[.047,.72],[.04,.795]]:
        [[.057,.052],[.057,.063],[.049,.076],[.046,.145],[.036,.19],[.034,.215],
          [.043,.224],[.043,.239],[.031,.252],[.025,.335],[.026,.568],[.033,.639],
          [.044,.666],[.045,.694],[.034,.703],[.032,.724],[.049,.75],[.049,.78]];
      turned(base,outline,iron,0,0,0,lite?12:20);
      for(const [y,r] of [[.101,.051],[.229,.045],[.408,.036],[.682,.047],[.744,.046]]){
        cylinder(base,r,.015,bronze,0,y,0,lite?12:18);
      }
      turned(base,[[.045,.746],[.059,.763],[.061,.778],[.06,.819],[.045,.839],[.026,.848],[0,.848]],
        bronze,0,0,0,lite?14:22);
      if(end){
        turned(base,[[.026,.842],[.039,.86],[.033,.879],[.044,.895],[.041,.922],[.029,.943],[.018,.954],[0,.974]],
          grip,0,0,0,lite?14:22);
        cylinder(base,.049,.008,brass,0,.897,0,18);
      }else cylinder(base,.023,.013,grip,0,.851,0,8);
      railSections.set(mount('Rail · post',null,base),{angle:a,level,span:0});
    }
    function run(start:number,end:number,index:number){
      const a=(start+end)/2,sweep=end-start,l=radius*sweep;
      const arc=group(sector(a),0,h,towerCenter.z);
      const members=[arc];
      arc.rotation.y=a;
      const channel=(profile:number[][],surface:Material)=>{
        place(arc,new Mesh(curvedSection(radius,sweep,profile,lite?7:13),surface));
      };
      channel([[-.028,.751],[-.038,.763],[-.038,.782],[-.029,.795],
        [.029,.795],[.038,.782],[.038,.763],[.028,.751],[-.028,.751]],iron);
      channel([[-.034,.782],[-.042,.792],[-.042,.801],[-.037,.812],[-.028,.82],
        [-.015,.825],[0,railProfile.height],[.015,.825],[.028,.82],[.037,.812],[.042,.801],
        [.042,.792],[.034,.782]],grip);
      for(const y of [.107,.406]){
        channel([[-.014,y-.014],[-.018,y-.008],[-.018,y+.01],[-.014,y+.014],
          [.014,y+.014],[.018,y+.01],[.018,y-.01],[.014,y-.014],[-.014,y-.014]],iron);
      }
      // Forge the tracery directly on the cylinder. Endpoints of the rods,
      // pointed arches and the lower volutes all meet in the same section.
      const offset=(x:number,y:number)=>new Vector3(radius*Math.sin(x/radius),y,radius*Math.cos(x/radius));
      const rod=(path:number[][],r:number,m:Material,steps:number)=>{
        const curve=new CatmullRomCurve3(path.map(([x,y])=>offset(x,y)));
        place(arc,new Mesh(new TubeGeometry(curve,steps,r,lite?5:8),m));
      };
      const divisions=l>1.55?4:3;
      for(let j=1;j<divisions;j++){
        const upright=frame(start+sweep*j/divisions,.43);
        members.push(upright);
        box(upright,.019,.646,.025,iron);
        cylinder(upright,.019,.031,bronze,0,-.024,0,8);
        if(!lite)for(const y of [-.281,.281])cylinder(upright,.017,.024,bronze,0,y,0,8);
      }
      for(let j=0;j<divisions;j++){
        const w=l/(2*divisions),x=-l/2+(2*j+1)*w;
        for(const s of [-1,1]){
          rod([[x+s*w,.436],[x+s*w*.94,.534],[x+s*w*.69,.618],[x+s*w*.26,.693],[x,.751]],
            .0093,iron,lite?7:13);
          if(lite)continue;
          const sign=(j+index)%2===0?1:-1;
          const curl=[[.98,.275],[.64,.211],[.38,.118],[.21,.041],[.03,.024],[.008,.102],[.19,.119],[.199,.081]]
            .map(([u,v])=>[x+s*u*w,sign>0?.11+v:.399-v]);
          rod(curl,.0083,bronze,25);
          const [tip,alt]=curl.at(-1)!;
          const bud=frame(a+tip/radius,alt);
          members.push(bud);
          cylinder(bud,.0121,.018,bronze,0,0,0,8).rotation.x=Math.PI/2;
          cylinder(bud,.007,.021,brass,0,0,0,8).rotation.x=Math.PI/2;
        }
        if(!lite){
          const stud=frame(start+(j+.5)*sweep/divisions,.731);
          members.push(stud);
          cylinder(stud,.017,.044,brass,0,0,0,8);
          box(stud,.034,.034,.02,bronze,0,-.029).rotation.z=Math.PI/4;
        }
      }
      railSections.set(mount('Rail · panel',null,...members),{angle:a,level,span:sweep});
    }
    for(let i=0;i<gaps.length;i++){
      const left=gaps[i]+railProfile.opening,right=(gaps[i+1]??gaps[0]+tau)-railProfile.opening;
      const count=Math.max(1,Math.round((right-left)*radius/(lite?1.93:1.39)));
      const step=(right-left)/count;
      for(let j=0;j<=count;j++){
        const a=left+step*j;
        post(a,j===0||j===count);
        if(j<count)run(a,a+step,j+i);
      }
    }
  }
}
