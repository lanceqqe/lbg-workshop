// Untimed readback is deliberately outside the release benchmark.
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
export function movie(path,fps=30,crf=15,threads=3){
 const encoder=spawn('ffmpeg',['-y','-hide_banner','-loglevel','error','-f','image2pipe',
   '-framerate',String(fps),'-vcodec','mjpeg','-i','-','-an',
   '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
   '-c:v','libx264','-preset','fast','-threads',String(threads),'-crf',String(crf),'-colorspace','bt709',
   '-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart',path],
   {stdio:['pipe','ignore','inherit']});
 const closed=once(encoder,'close');
 let count=0;
 return {
   async frame(raw){if(!encoder.stdin.write(raw))await once(encoder.stdin,'drain');count++;},
   async finish(){
     encoder.stdin.end();
     assert.equal((await closed)[0],0);
     const result=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries',
       'stream=codec_type,codec_name,nb_frames,r_frame_rate,duration,width,height','-of','json',path]));
     const [info]=result.streams;
     assert.equal(result.streams.length,1);assert.equal(info.codec_type,'video');
     assert.equal(+info.nb_frames,count);assert.equal(info.r_frame_rate,fps+'/1');
     return info;
   },
   cancel(){if(!encoder.stdin.writableEnded)encoder.stdin.end();},
 };
}
