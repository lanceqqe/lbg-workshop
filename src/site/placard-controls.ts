import type { PlacardLayout } from '../workshop/placards';
import { ruleFor } from '../workshop/placard-light';

// Choose the type and button sizes once per fitted board. The live projection
// also includes the lift and the viewer's parallax, so it cannot size the copy.
export function placardControls(panel:HTMLElement,index:number){
  const about=index===0,work=index===5;
  const hasAction=!!panel.querySelector('.action,.inspect-bench');
  const list=!!panel.querySelector('.scene-list');
  const w=360;
  const {mid,span,bar,h}=ruleFor(index,panel);
  let fitted:PlacardLayout|undefined,small=false,rail=false;

  return (transform:string,layout:PlacardLayout)=>{
    if(fitted!==layout){
      fitted=layout;
      small=layout.scale<.69;
      rail=hasAction&&(layout.scale<1.13||matchMedia('(any-pointer: coarse)').matches);
      panel.toggleAttribute('data-rail',rail);
      panel.toggleAttribute('data-inset',small);
      if(small)panel.style.setProperty('--insert-width',layout.insertWidth+'px');
    }
    if(!rail&&!small)return;
    const plane=new DOMMatrix(transform);
    const inverse=plane.inverse();
    function project(u:number,v:number){
      const p=plane.transformPoint({x:u*w,y:v*h});
      return {x:p.x/p.w,y:p.y/p.w};
    }
    // Follow the line of the engraved rule, retaining the full height of
    // each touch target. The emitted transform paints the real DOM control.
    function row(v:number){
      const a=project((mid-span)/w,v),b=project((mid+span)/w,v);
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,slope:(b.y-a.y)/(b.x-a.x)};
    }
    const anchor=(x:number,y:number,slope=0)=>inverse.multiply(new DOMMatrix([1,slope,0,1,x,y])).toString();
    if(small&&!about){
      const p=project(.5,list?.328:.44);
      panel.style.setProperty('--insert-pose',anchor(Math.max(layout.insertWidth/2+12,p.x),p.y));
    }
    if(!rail)return;

    const p=row(about?.846:work?.745:.695);
    let x=Math.max(p.x,work?82:about?137:110),y=p.y;
    if(about&&small){
      const text=row(.51);
      x=Math.max(text.x,layout.insertWidth/2+12);
      panel.style.setProperty('--insert-pose',anchor(x,text.y,text.slope));
      y=Math.max(y,text.y+72);
      // Include the visible lower edge of the lip in the layout box.
      const foot=(dx:number)=>{
        const q=inverse.transformPoint({x:x+dx,y:y+dx*p.slope+30});
        return q.y/q.w;
      };
      panel.style.setProperty('--with-lip',Math.ceil(Math.max(h,foot(-134),foot(134)))+'px');
    }else if(!about){
      y=Math.max(y,row(bar/h).y+30);
    }
    panel.style.setProperty('--rail-pose',anchor(x,y,p.slope));
    if(work){
      // The same latch can still be operated at the visible clock aperture.
      const dial=project(.785,.5);
      panel.style.setProperty('--clock-x',(dial.x-x)+'px');
      panel.style.setProperty('--clock-y',(dial.y-y-(dial.x-x)*p.slope)+'px');
      panel.style.setProperty('--clock-size',Math.max(44,Math.min(148,(project(.5,1).y-project(.5,0).y)*.46))+'px');
    }
  };
}
