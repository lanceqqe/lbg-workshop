// A short-lived job owns its worker. A blocked worker (for example a
// worker-src policy on a host page) falls back to the same calculation.
export function background<T,R>(create:()=>Worker,request:T,finish:(response:R|null)=>void){
  let worker:Worker|undefined,done=false;
  let release!:()=>void;
  const ready=new Promise<void>(resolve=>{release=resolve;});
  const stop=()=>{
    done=true;
    worker?.terminate();
    worker=undefined;
    release();
  };
  const complete=(response:R|null)=>{
    if(done)return;
    try{finish(response);}finally{stop();}
  };
  try{
    worker=create();
    worker.onmessage=event=>complete(event.data);
    worker.onerror=event=>{event.preventDefault();complete(null);};
    worker.onmessageerror=()=>complete(null);
    worker.postMessage(request);
  }catch{complete(null);}
  return {ready,stop};
}
