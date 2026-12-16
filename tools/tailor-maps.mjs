// Rebuild the three local textile swatches. Requires Node and ImageMagick 7.
// Downloads can be kept outside the project. No network access at runtime.
// Sources are the CC0, OpenGL, 1k JPG sets from polyhaven.com/a/<id>.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const cache=process.argv[2]??join(tmpdir(),'lbg-workwear'),output='public/media/cloth';
for(const path of [cache,output])mkdirSync(path,{recursive:true});
const sets=[
  ['poly_wool_herringbone','worsted',201,24,222,10,1.82,
    '5c0981092ba0129d5951720ea23d50c2','a6371d03b033a1c20e1c2758136ac757','9f85f667517ee9c7f3cc85214058a7d8'],
  ['rough_linen','linen',213,25,216,14,1.85,
    '663db789fb075462b685c1f740e58930','3350269a2e9c472aa406bd3cc1eaf2c8','a380b24cc43cff88c39510305ebf0020'],
  ['brown_leather','hide',195,24,162,28,1.55,
    '080b3bf1372766ff2c7ff121ed07b5e8','b63ae0121a415c23d74eed0b07fc6065','0f3a0148c8d2d25fbeca67e64e79bca0'],
];

function stretch(bytes,centre,contrast,lo,hi){
  let sum=0,squares=0;
  for(const x of bytes){sum+=x;squares+=x*x}
  const mean=sum/bytes.length;
  const gain=contrast/Math.sqrt(squares/bytes.length-mean*mean);
  for(let i=0;i<bytes.length;i++)
    bytes[i]=Math.round(Math.max(lo,Math.min(hi,centre+gain*(bytes[i]-mean))));
}

for(const [id,file,grey,contrast,rough,variation,depth,...md5] of sets){
  for(const [i,tag,suffix,size,quality] of [[0,'Diffuse','diff',1024,84],[1,'nor_gl','nor_gl',1024,84],[2,'Rough','rough',512,70]]){
    const src=join(cache,id+'-'+tag+'.jpg');
    if(!existsSync(src))execFileSync('curl',['--fail','--location','--silent','--show-error','--retry','2',
      'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+id+'/'+id+'_'+suffix+'_1k.jpg','-o',src]);
    if(createHash('md5').update(readFileSync(src)).digest('hex')!==md5[i])throw Error('Different scan: '+src);
    const layout=i===1?'rgb:-':'gray:-';
    const pixels=execFileSync('magick',[src,'-resize',size+'x'+size+'!','-depth','8',layout],{maxBuffer:5e6});
    if(i===1){
      // Centre the measured normals before adding strength. A constant
      // residual slope would put a highlight along every mirrored seam.
      let red=0,green=0;
      for(let j=0;j<pixels.length;j+=3){red+=pixels[j];green+=pixels[j+1]}
      red/=size**2;green/=size**2;
      for(let j=0;j<pixels.length;j+=3){
        const x=depth*(pixels[j]-red)/127,y=depth*(pixels[j+1]-green)/127;
        const k=127.5/Math.hypot(x,y,1);
        pixels[j]=Math.round(127.5+k*x);pixels[j+1]=Math.round(127.5+k*y);pixels[j+2]=Math.round(127.5+k);
      }
    }else if(!i)stretch(pixels,grey,contrast,77,255);
    else stretch(pixels,rough,variation,file==='hide'?91:168,250);
    const path=join(output,file+['','-normal','-roughness'][i]+'.webp');
    execFileSync('magick',['-size',size+'x'+size,'-depth','8',layout,'-strip','-quality',String(quality),
      '-define','webp:method=6','-define','webp:use-sharp-yuv=true',path],{input:pixels});
    console.log(path);
  }
}
