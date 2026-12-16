import type { Scene } from 'three';
import { onLanguageChange, words } from '../site/language';

export const handModes=['look','turn','move'] as const;
type HandMode=typeof handModes[number];
export const handLabel=(mode:HandMode)=>mode==='turn'?words('Крутить','Turn'):
  mode==='move'?words('Снять','Remove'):words('Обзор','Look');

// On the route, look means native scrolling. Arm a single pointer BEFORE
// pointerdown: changing touch-action while a pan is under way is too late.
// The walk has its own persistent selector and owns touchMode while walking.
export function stationHand(scene:Scene,announce:(text:string)=>void,clear:()=>void){
  const root=document.documentElement;
  const bar=document.createElement('div');
  bar.className='station-hand';
  bar.hidden=true;
  const turn=document.createElement('button'),move=document.createElement('button');
  turn.type=move.type='button';
  turn.className='station-turn';move.className='station-remove';
  bar.append(turn,move);
  const coarse=matchMedia('(any-pointer: coarse)');
  const touch=()=>coarse.matches||navigator.maxTouchPoints>0;
  let mode:HandMode='look';
  function label(){
    const armed=mode!=='look';
    turn.textContent=armed?words('Листать','Scroll'):handLabel('turn');
    turn.title=armed?words('Вернуться к прокрутке','Return to scrolling'):
      words('Повернуть привод или подать бумагу','Turn a drive or feed the paper');
    turn.setAttribute('aria-expanded',String(armed));
    move.hidden=!armed;
    move.textContent=handLabel('move');
    move.setAttribute('aria-pressed',String(mode==='move'));
    if(armed)announce(mode==='move'?
      words('Потяните деталь для снятия. Отпустите, чтобы снова листать.',
        'Pull a part to remove it. Release to scroll again.'):
      words('Ведите по ободу или тяните лист. Отпустите, чтобы снова листать.',
        'Drag a rim or pull the paper. Release to scroll again.'));
  }
  function choose(next:HandMode){
    if(mode===next)return;
    mode=next;
    if(next==='look'){
      delete root.dataset.stationHand;
      delete scene.userData.touchMode;
      clear();
    }else{
      scene.userData.touchMode=next;
      root.dataset.stationHand=next;
    }
    label();
  }
  turn.onclick=()=>choose(mode==='look'?'turn':'look');
  move.onclick=()=>choose(mode==='move'?'turn':'move');
  const off=onLanguageChange(label);
  const reset=()=>choose('look');
  return {
    bar,touch,reset,
    armed:()=>mode!=='look',
    update(ready:boolean){
      const hidden=!ready||!touch()||!!scene.userData.walking||!!scene.userData.crafting;
      if(hidden)reset();
      if(bar.hidden!==hidden)bar.hidden=hidden;
    },
    dispose(){reset();off();bar.remove();},
  };
}
