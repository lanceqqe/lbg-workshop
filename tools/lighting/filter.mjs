// The map stores square-root encoded radiance. Average in linear space,
// preserving breaks in visibility, the four different floors and bright metal.
export function filterLight(file) {
  const [signature,nx,ny,nz,views,width,floor]=new Uint32Array(file.buffer,file.byteOffset,8);
  const band=nx*ny*nz;
  if(signature!==0x4c475431||file.length!==32+4*(6*band+floor*floor+width*width/2*views))
    throw new Error('Unrecognised lighting volume');
  const src=file.subarray(32),out=Buffer.from(file),dest=out.subarray(32);
  const weight=Array.from({length:256},(_,i)=>1/(1+(i/15)**2));
  function filter(start,xCount,yCount,zCount,mode) {
    const isVolume=mode===0,isGround=mode===1;
    const offsets=[],radius=isGround?2:1;
    for(let k=isVolume?-1:0;k<=(isVolume?1:0);k++)for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){
      const d2=i*i+j*j+k*k;
      if(d2>(isVolume?1:isGround?5:2)||!d2)continue;
      offsets.push({i,j,k,w:Math.exp(-d2*(isVolume?1.31:isGround?.59:1.04))});
    }
    const row=xCount*yCount;
    const tier=isGround?Uint8Array.from({length:row},(_,i)=>{
      const r=25.2*Math.hypot((i%floor+.5)/floor-.5,(Math.floor(i/floor)+.5)/floor-.5);
      return r<4.12?0:r<6.28?1:r<8.52?2:r<12.6?3:4;
    }):null;
    let base=start;
    for(let z=0;z<zCount;z++)for(let y=0;y<yCount;y++)for(let x=0;x<xCount;x++,base+=4){
      const a=src[base],b=src[base+1],c=src[base+2],o=src[base+3];
      let r=a*a,g=b*b,h=c*c,visibility=o,sum=1;
      for(const {i,j,k,w} of offsets){
        if(y+j<0||y+j>=yCount||z+k<0||z+k>=zCount)continue;
        let dx=i;
        if(x+i<0||x+i>=xCount){
          if(isVolume||isGround)continue;
          dx+=i<0?xCount:-xCount;
        }
        const offset=j*xCount+dx;
        if(tier&&tier[y*xCount+x]!==tier[y*xCount+x+offset])continue;
        const s=base+4*(k*row+offset),vo=src[s+3],ar=src[s],bg=src[s+1],ch=src[s+2];
        const diff=Math.max(Math.abs(a-ar),Math.abs(b-bg),Math.abs(c-ch));
        const coeff=w*weight[Math.abs(o-vo)]*weight[diff];
        r+=coeff*ar*ar;g+=coeff*bg*bg;h+=coeff*ch*ch;visibility+=coeff*vo;sum+=coeff;
      }
      dest[base]=Math.round(Math.sqrt(r/sum));
      dest[base+1]=Math.round(Math.sqrt(g/sum));
      dest[base+2]=Math.round(Math.sqrt(h/sum));
      dest[base+3]=Math.round(visibility/sum);
    }
  }
  for(let i=0;i<6;i++)filter(i*band*4,nx,ny,nz,0);
  filter(6*band*4,floor,floor,1,1);
  filter(4*(6*band+floor*floor),width,width/2,views,2);
  // Let WebGL filter panorama texels as linear radiance, including mip
  // generation. Averaging square roots before squaring used to make a
  // bright lancet almost disappear as metal roughness increased.
  const srgb=Uint8Array.from({length:256},(_,code)=>{
    const x=(code/255)**2;
    return Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));
  });
  for(let i=4*(6*band+floor*floor);i<dest.length;i+=4){
    dest[i]=srgb[dest[i]];dest[i+1]=srgb[dest[i+1]];dest[i+2]=srgb[dest[i+2]];
  }
  out.writeUInt32LE(out.readUInt32LE(28)|0x10000,28); // panorama transfer flag above the bounce count
  return out;
}
