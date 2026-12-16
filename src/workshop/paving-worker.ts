import { slateData } from './surface-fields';

self.onmessage=()=>{
  const result=slateData();
  self.postMessage(result,{transfer:[result.colour.buffer,result.finish.buffer,result.normals.buffer]});
};
