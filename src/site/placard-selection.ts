// A mobile browser normally supplies its own word selection and handles.
// Some touch-enabled desktop engines only fire a context menu. Fill that
// gap without capturing an ordinary scroll or replacing a native range.
function caret(panel:HTMLElement,x:number,y:number){
  const position=document.caretPositionFromPoint?.(x,y);
  const range=position?null:document.caretRangeFromPoint?.(x,y);
  const node=position?.offsetNode??range?.startContainer;
  const offset=position?.offset??range?.startOffset;
  if(!(node instanceof Text)||offset===undefined||!panel.contains(node)||
     node.parentElement?.closest('button,a,[aria-hidden=true]'))return;
  return {node,offset};
}

export function selectableType(panel:HTMLElement,signal:AbortSignal){
  let timer=0,active=false;
  let origin:ReturnType<typeof caret>;
  let x=0,y=0;
  const stop=()=>{
    clearTimeout(timer);
    active=false;origin=undefined;
  };
  panel.addEventListener('touchstart',event=>{
    stop();
    if(event.touches.length!==1||document.documentElement.dataset.profile!=='full'||
       !(event.target instanceof Element)||event.target.closest('button,a')||
       !event.target.closest('h1,h2,h3,p,li,.eyebrow'))return;
    x=event.touches[0].clientX;y=event.touches[0].clientY;
    const initial=caret(panel,x,y);
    if(!initial)return;
    const {node,offset}=initial;
    timer=window.setTimeout(()=>{
      const selection=getSelection();
      if(!selection||document.hidden||!panel.contains(node)||offset>node.length||
         !panel.matches('[data-placard=active],[data-projected]')||
         !selection.isCollapsed&&selection.rangeCount&&selection.getRangeAt(0).isPointInRange(node,offset))return;
      if(typeof Intl.Segmenter!=='function')return;
      const words=new Intl.Segmenter(document.documentElement.lang,{granularity:'word'}).segment(node.data);
      const at=words.containing(offset);
      const before=words.containing(offset-1);
      const word=at?.isWordLike?at:before?.isWordLike?before:at?.segment.trim()?at:before;
      if(!word?.segment.trim())return;
      const end=word.index+word.segment.length;
      const r=document.createRange();
      r.setStart(node,word.index);r.setEnd(node,end);
      if(!Array.from(r.getClientRects()).some(b=>x>=b.left-3&&x<=b.right+3&&y>=b.top-3&&y<=b.bottom+3))return;
      selection.removeAllRanges();selection.addRange(r);
      active=true;
      origin=initial;
    },620);
  },{signal,passive:true});
  panel.addEventListener('touchmove',event=>{
    if(event.touches.length!==1){stop();return}
    const {clientX,clientY}=event.touches[0];
    if(!active||!origin){
      if(Math.hypot(clientX-x,clientY-y)>8)stop();
      return;
    }
    if(event.cancelable)event.preventDefault();
    const end=caret(panel,clientX,clientY);
    if(end&&panel.contains(origin.node)&&origin.offset<=origin.node.length)
      getSelection()?.setBaseAndExtent(origin.node,origin.offset,end.node,end.offset);
  },{signal,passive:false});
  panel.addEventListener('touchend',event=>{
    if(active&&event.cancelable)event.preventDefault();
    stop();
  },{signal,passive:false});
  panel.addEventListener('touchcancel',stop,{signal});
  signal.addEventListener('abort',stop,{once:true});
}
