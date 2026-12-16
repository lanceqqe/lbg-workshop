import { words } from './language';

// Keep the main thread free to prepare the first workshop frame.
export function windClock(){
  const dial=document.createElement('div');
  dial.className='winding';
  dial.setAttribute('role','status');
  dial.innerHTML='<canvas aria-hidden="true"></canvas><span>'+words('Загрузка мастерской','Loading the workshop')+'</span>';
  const face=dial.querySelector('canvas')!;
  face.width=face.height=Math.min(640,Math.ceil(320*devicePixelRatio));
  document.body.prepend(dial);
  let worker:Worker|undefined;
  try{
    const surface=face.transferControlToOffscreen();
    worker=new Worker(new URL('./winding-worker.ts',import.meta.url),{type:'module'});
    worker.postMessage(surface,[surface]);
    worker.onerror=()=>face.remove();
  }catch{
    face.remove();
  }
  return {remove(){worker?.terminate();dial.remove();}};
}

export function askForGlasses(begin:()=>void){
  const button=document.createElement('button');
  button.type='button';
  button.className='wear-glasses';
  button.innerHTML=`<span><svg width="44" height="22" viewBox="0 0 44 22" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
    <circle cx="11" cy="12" r="8.5"/><circle cx="33" cy="12" r="8.5"/><path d="M19 10Q22 7 25 10M1 6L5 1M43 6L39 1"/>
  </svg>${words('Надеть очки','Put on goggles')}</span>`;
  button.addEventListener('click',begin,{once:true});
  document.body.prepend(button);
  return button;
}
