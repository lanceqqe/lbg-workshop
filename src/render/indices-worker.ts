import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { shorten, type IndexSource } from './index-stream';

self.onmessage=async(event:MessageEvent<IndexSource[]>)=>{
  if(!MeshoptSimplifier.supported){self.postMessage(null);return;}
  try{
    await MeshoptSimplifier.ready;
    const result=event.data.map(shorten);
    self.postMessage(result,{transfer:result.flatMap(r=>r?r.map(level=>level.indices.buffer):[])});
  }catch{
    self.postMessage(null);
  }
};
