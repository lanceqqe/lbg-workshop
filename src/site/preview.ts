// A Vite preview tab can outlive dist/. Only monitor the local workshop preview.
export function followLocalBuild(){
  if(!import.meta.env.PROD || !['localhost','127.0.0.1'].includes(location.hostname)
    || location.port!=='4173') return;
  const entry='script[type="module"][src]';
  const current=document.querySelector(entry)?.getAttribute('src');
  let busy=false;
  async function check(){
    const {craft,walk,ruined,cascade}=document.documentElement.dataset;
    if(busy || document.hidden || !current || craft || walk || ruined || cascade)return;
    busy=true;
    try{
      const response=await fetch(location.pathname,{cache:'no-store'});
      if(!response.ok)return;
      const html=new DOMParser().parseFromString(await response.text(),'text/html');
      const next=html.querySelector(entry)?.getAttribute('src');
      if(!next || next===current || !next.startsWith('/assets/'))return;
      const asset=await fetch(next,{method:'HEAD',cache:'no-store'});
      if(asset.ok && asset.headers.get('content-type')?.includes('javascript')) location.reload();
    }catch{
      // The server or its output directory may briefly disappear during a rebuild.
    }finally{busy=false;}
  }
  document.addEventListener('visibilitychange',check);
  window.addEventListener('focus',check);
  window.setInterval(check,8000);
}
