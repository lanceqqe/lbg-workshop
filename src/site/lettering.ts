import { lampsFor, ruleFor, type Sight } from '../workshop/placard-light';
import { selectableType } from './placard-selection';

// Light the browser's own glyph alpha. There is no second text run, font
// rasterizer, projected image or set of independently positioned letters.
function casting(id:string,lights:number[],top:number){
  const highlights=lights.map((x,i)=>`
    <feSpecularLighting in="relief" surfaceScale="2.2" specularConstant="${.94/Math.sqrt(lights.length)}"
      specularExponent="12" lighting-color="#fff2bb" result="glint${i}">
      <fePointLight x="${x}" y="${-top}" z="17"/>
    </feSpecularLighting>
    <feComposite in="glint${i}" in2="SourceAlpha" operator="in" result="lamp${i}"/>`).join('');
  return `<filter id="${id}" x="-12%" y="-35%" width="124%" height="180%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation=".62" result="relief"/>
    <feOffset in="relief" dx=".5" dy="3.35" result="shadow"/>
    <feFlood flood-color="#080503" flood-opacity=".94"/>
    <feComposite in2="shadow" operator="in" result="contact"/>
    <feOffset in="SourceAlpha" dy="2.05" result="base"/>
    <feFlood flood-color="#51341d"/>
    <feComposite in2="base" operator="in" result="side"/>
    <feOffset in="SourceAlpha" dy="1" result="lower"/>
    <feFlood flood-color="#976032"/>
    <feComposite in2="lower" operator="in" result="rim"/>
    <feOffset in="SourceAlpha" dy="-1" result="upper"/>
    <feComposite in="SourceAlpha" in2="upper" operator="out" result="edge"/>
    <feFlood flood-color="#82502b" flood-opacity=".76"/>
    <feComposite in2="edge" operator="in" result="patina"/>
    <feComposite in="SourceAlpha" in2="lower" operator="out" result="lip"/>
    <feFlood flood-color="#ffe7a2" flood-opacity=".8"/>
    <feComposite in2="lip" operator="in" result="bevel"/>
    ${highlights}
    <feMerge>
      <feMergeNode in="contact"/><feMergeNode in="side"/><feMergeNode in="rim"/>
      <feMergeNode in="SourceGraphic"/><feMergeNode in="patina"/><feMergeNode in="bevel"/>
      ${lights.map((_,i)=>`<feMergeNode in="lamp${i}"/>`).join('')}
    </feMerge>
  </filter>`;
}

export function installLettering(panels:HTMLElement[],sign:HTMLElement,lite=false){
  const controller=new AbortController();
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  svg.style.cssText='position:absolute;width:0;height:0;pointer-events:none;user-select:none';
  const defs=document.createElementNS(svg.namespaceURI,'defs');
  svg.append(defs);
  const faces=[...panels,sign].map((panel,i)=>{
    const compact=panel===sign;
    const title=panel.querySelector<HTMLElement>('h1,h2,h3')!;
    const {mid,span,bar,h}=compact?{mid:180,span:94,bar:82,h:184}:ruleFor(i,panel);
    const width=i===5?186:324;
    const left=mid-width*.5;
    const lamps=lampsFor(i);
    const lights=compact?[mid-left]:lamps.map(({x})=>180+x*360/.884-left);
    const gap=compact?0:(lamps[0].y-.44)*h/.88;
    const id='cast-title-'+i;
    panel.dataset.relief='';
    selectableType(panel,controller.signal);
    panel.style.setProperty('--rule-width',2*span+'px');
    panel.style.setProperty('--rule-centre',mid+'px');
    panel.style.setProperty('--rule-y',bar+'px');
    panel.style.setProperty('--casting',lite?'none':'url(#'+id+')');
    panel.style.setProperty('--lamp-field',lights.map(x=>{
      const centre=compact?'var(--bench-light,162px)':x+'px';
      return `radial-gradient(ellipse ${Math.max(36,150/lights.length)}px 85% at calc(${centre} + var(--glint-x,0px)) calc(28% + var(--glint-y,0px)),#fff3ba82,transparent)`;
    }).join(','));
    if(!lite)defs.insertAdjacentHTML('beforeend',casting(id,lights,gap));
    const points=lite?[]:Array.from(defs.lastElementChild!.querySelectorAll('fePointLight'));
    return {panel,title,points,lights,left,gap,top:0,dx:NaN,dy:NaN};
  });
  document.body.append(svg);

  function light(index:number,eye?:Sight,lamp?:{x:number;y:number}){
    if(!eye)return;
    const f=faces[index];
    const dx=Math.round(420*Math.tanh(eye.x*(lamp?1.9:9.6)))/10;
    const dy=Math.round(140*Math.tanh(eye.y*(lamp?3.6:15)))/10;
    const x=lamp?Math.round((lamp.x-f.left)*10)/10:f.lights[0];
    const gap=lamp?Math.round(lamp.y*10)/10:f.gap;
    if(f.dx===dx&&f.dy===dy&&f.lights[0]===x&&f.gap===gap)return;
    if(f.lights[0]!==x){
      f.lights[0]=x;f.title.style.setProperty('--bench-light',x+'px');
    }
    f.gap=gap;
    f.dx=dx;f.dy=dy;
    f.panel.style.setProperty('--glint-x',dx+'px');
    f.panel.style.setProperty('--glint-y',dy+'px');
    for(const [i,p] of f.points.entries()){
      p.setAttribute('x',String(f.lights[i]+dx));
      p.setAttribute('y',String(-f.top-f.gap+dy));
    }
  }

  // Use measured inline widths at the live font size. This runs on font
  // and copy changes only, never while projecting a frame on scroll.
  function fit(){
    if(controller.signal.aborted||document.documentElement.dataset.profile!=='full')return;
    for(const {title} of faces)title.style.removeProperty('--fitted-size');
    const fits=faces.map(({title})=>{
      const font=parseFloat(getComputedStyle(title).fontSize);
      const width=title.clientWidth;
      // A centred, non-wrapping line overflows equally on both sides.
      const excess=Math.max(0,title.scrollWidth-width);
      return excess?Math.floor(10*font*(width-3)/(width+2*excess))/10:0;
    });
    fits.forEach((size,i)=>{if(size)faces[i].title.style.setProperty('--fitted-size',size+'px')});
    // The same lamp may illuminate one or two lines. Measure the actual
    // upper edge in enamel coordinates, independent of CSS perspective.
    for(const face of faces){
      const {title}=face;
      face.top=title.offsetTop-title.offsetHeight*.5;
    }
    for(const {points,top,gap,dy} of faces)for(const p of points)
      p.setAttribute('y',String(-top-gap+(dy||0)));
  }
  void document.fonts.ready.then(fit);
  window.addEventListener('resize',fit);
  return {light,fit,dispose(){
    controller.abort();
    window.removeEventListener('resize',fit);
    svg.remove();
    for(const f of faces)delete f.panel.dataset.relief;
  }};
}
