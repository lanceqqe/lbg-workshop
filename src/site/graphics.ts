// Choose once per visit. Rotating the device or connecting a mouse must
// not recreate the scene. Safari on iPad can identify itself as a Mac.
export function useCompactRenderer(){
  return /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints>1 && navigator.platform==='MacIntel') ||
    matchMedia('(pointer: coarse) and (hover: none)').matches;
}

// A terminated browser process cannot run pagehide. In the same tab,
// break a crash/reload loop by showing the stills on the next load only.
export function startupGuard(){
  const key='lbg.workshop.starting:'+location.pathname;
  let timer:number|undefined;
  function clear(){
    clearTimeout(timer);
    try{sessionStorage.removeItem(key);}catch{ /* Storage may be disabled. */ }
  }
  function arm(){
    clearTimeout(timer);
    try{sessionStorage.setItem(key,String(Date.now()));}catch{return;}
    timer=window.setTimeout(clear,15_000);
  }
  let interrupted=false;
  try{
    const stamp=Number(sessionStorage.getItem(key));
    interrupted=stamp>0 && Date.now()-stamp<60_000;
  }catch{ /* Keep the compact renderer without the restart guard. */ }
  clear();
  return {interrupted,arm,clear};
}
