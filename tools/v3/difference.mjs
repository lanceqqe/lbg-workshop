// Compare fixed cameras with one isolated shader/renderer change.
// Read sRGB differences after browser decode. Use LOSSLESS=1 for PNGs.
import {launch,json} from './lab.mjs';
import {readdir,readFile} from 'node:fs/promises';
const base=process.argv[2];
const key=process.argv[3]??'glint',control=process.argv[4]??'no-drop';
const source=process.argv[5]??'normal';
const ext=process.env.LOSSLESS==='1'?'.png':'.jpg';
const browser=await launch(),rows=[];
try{
 const page=await browser.newPage();
 for(const file of (await readdir(base+'/'+key+'-'+source)).filter(f=>f.endsWith(ext))){
   const data=await Promise.all([source,control].map(async variant=>
     'data:image/'+(ext==='.png'?'png':'jpeg')+';base64,'+(await readFile(base+'/'+key+'-'+variant+'/'+file)).toString('base64')));
   const stats=await page.evaluate(async arr=>{
     const [a,b]=await Promise.all(arr.map(async url=>{
       const blob=await (await fetch(url)).blob(),img=await createImageBitmap(blob);
       const ctx=new OffscreenCanvas(img.width,img.height).getContext('2d');
       ctx.drawImage(img,0,0);return ctx.getImageData(0,0,img.width,img.height).data;
     }));
     let count=0,delta=0,peak=0,bright=0;
     for(let i=0;i<a.length;i+=4){
       const error=Math.abs(.2126*(a[i]-b[i])+.7152*(a[i+1]-b[i+1])+.0722*(a[i+2]-b[i+2]));
       if(error>4)count++;if(error>12)bright++;delta+=error;peak=Math.max(peak,error);
     }
     return {mean:4*delta/a.length,above4:count,above12:bright,peak};
   },data);
   rows.push({file,...stats});
 }
 if(!rows.length)throw Error('No image pairs');
 await json(base+'/'+key+'.json',rows);console.table(rows);
}finally{await browser.close()}
