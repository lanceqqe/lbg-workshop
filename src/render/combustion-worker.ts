import { unpackGas,type GasKind } from './combustion-data';

self.onmessage=async(event:MessageEvent<{url:string;kind:GasKind}>)=>{
  for(const cache of ['default','reload'] as const){
    try{
      const response=await fetch(event.data.url,{cache});
      if(!response.ok||!response.body)throw Error('Missing gas sequence');
      const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
      const pixels=unpackGas(await new Response(stream).arrayBuffer(),event.data.kind);
      self.postMessage(pixels,{transfer:[pixels.buffer]});
      return;
    }catch{
      if(cache==='reload')self.postMessage(null);
    }
  }
};
