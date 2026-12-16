import {execFileSync} from 'node:child_process';
import {gunzipSync,gzipSync} from 'node:zlib';

// Offline bakes only. Both paths produce ordinary gzip for DecompressionStream.
export function compressVolume(bytes) {
  let packed;
  try {
    packed=execFileSync('libdeflate-gzip',['-12','-c'],{
      input:bytes,maxBuffer:bytes.length*2+65536,
    });
  } catch (error) {
    if(error.code!=='ENOENT')throw error;
    return gzipSync(bytes,{level:9});
  }
  if(!gunzipSync(packed).equals(bytes))throw Error('Volume compression failed verification');
  return packed;
}
