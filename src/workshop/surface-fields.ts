export type Surface = 'stone' | 'cast-iron' | 'wool' | 'tweed' | 'leather';

const clamp = (value: number) => Math.max(0, Math.min(1, value));

// Tile coordinates and interpolation weights repeat on both axes. Compute
// them once per row/column rather than for every texel of a 2048² map.
function randomField(cells:number,random:()=>number,resolution:number){
  const values=Float64Array.from({length:cells*cells},random);
  const start=new Uint16Array(resolution),end=new Uint16Array(resolution);
  const weight=new Float64Array(resolution);
  for(let i=0;i<resolution;i++){
    const t=i/resolution*cells;
    start[i]=Math.floor(t);end[i]=(start[i]+1)%cells;
    const f=t-start[i];
    weight[i]=f*f*(3-2*f);
  }
  return (x:number,y:number)=>{
    const l=start[x],r=end[x],t=start[y]*cells,b=end[y]*cells,dx=weight[x],dy=weight[y];
    return (values[t+l]*(1-dx)+values[t+r]*dx)*(1-dy)
      +(values[b+l]*(1-dx)+values[b+r]*dx)*dy;
  };
}

// Relief changes only the normal map. Retain one byte of height per texel
// and share the original colour and roughness across every relief setting.
export function tileData(kind:Surface,resolution:number){
  let seed = 12091;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const broad = randomField(5,random,resolution);
  const middle = randomField(17,random,resolution);
  const fine = randomField(64,random,resolution);
  const pits=kind==='stone'?randomField(311,random,resolution):undefined;
  const inclusions=kind==='stone'?randomField(103,random,resolution):undefined;
  const size=resolution*resolution;
  const linear=Uint8Array.from({length:256},(_,v)=>Math.round(255*(v<11?v/(255*12.92):((v/255+.055)/1.055)**2.4)));
  const colour=new Uint8Array(size*4),finish=new Uint8Array(size*4),heights=new Uint8Array(size);

  for (let y = 0; y < resolution; y++) {
    for (let x = 0; x < resolution; x++) {
      const u = x / resolution;
      const v = y / resolution;
      const cloud = broad(x,y);
      const mottling = middle(x,y);
      const grit = fine(x,y);
      const pores = random();
      let gray = .69 + cloud * .2 + mottling * .09;
      let height = .45 + grit * .24 + pores * .075;
      let roughness = .68 + mottling * .27;

      if (kind === 'stone') {
        const row = Math.floor(v * 4);
        const horizontal = (u * 4 + row % 2 * .5) % 1;
        const vertical = v * 4 % 1;
        const edge = Math.min(horizontal, 1 - horizontal, vertical, 1 - vertical);
        const pore=pits!(x,y),strata=inclusions!(x,y);
        const seam=(grit-.5)*.012+(pore-.5)*.009+(mottling-.5)*.008;
        const joint = clamp((edge+seam)/.019);
        const vein=Math.abs(Math.sin(2*Math.PI*(u*2+v*3+cloud+.17*mottling+.033*grit)));
        const line=clamp(1-vein/.061);
        const fracture=Math.abs(Math.sin(2*Math.PI*(v*5-u*2+.31*cloud+.19*mottling+.022*grit+.015*strata+.009*pore)));
        const crack=clamp(1-fracture/.046)*clamp((strata+.42*mottling-.32)*2.1)*clamp((cloud-.37)*5);
        const spall=clamp((.143-pore)*8)*clamp((.42-grit)*6);
        const chip=clamp((.45-pore)*4)*clamp((.059-edge)*19);
        gray = (.59 + cloud * .23 + mottling * .17 + grit * .06+line*.11) * (.29 + .71 * joint);
        gray+=.036*(pores-.5)+.095*(pore-.5)+.066*(strata-.5)-.055*clamp((.15-mottling)*12)
          -.105*crack-.114*spall-.115*chip;
        height = (.53+grit*.14+pore*.052+strata*.039+pores*.009-.009*line-.033*crack-.058*spall-.12*chip)
          * (.42 + .58 * joint);
        roughness = .794+.05*mottling+.036*pore+.067*crack+.08*spall+(1-joint)*.18;
      } else if (kind === 'cast-iron') {
        const oxidation = clamp((cloud * .64 + mottling * .36 - .52) * 3);
        gray = .72 + .2 * grit - .24 * oxidation;
        height += (mottling - .5) * .22 - (pores > .975 ? .16 : 0);
        roughness = .42 + oxidation * .47 + grit * .10;
      } else if (kind === 'tweed') {
        // Alternating twill direction with a pair of narrow woven overchecks.
        const zig = Math.abs((u*8)%2-1);
        const twill = .5+.5*Math.cos(Math.PI*2*(v*36+zig*3));
        const stripe = Math.max(0,1-Math.abs(u*4-Math.round(u*4)) * 24);
        const cross = Math.max(0,1-Math.abs(v*4-Math.round(v*4)) * 32);
        gray = .54+.14*cloud+.08*grit+.106*twill+.12*pores+.12*stripe+.068*cross;
        height = .28+.21*twill+.14*pores+.10*grit+.1*stripe;
        roughness = .78+.19*grit;
      } else if (kind === 'wool') {
        const warp = Math.sin(u * Math.PI * 64);
        const weft = Math.sin(v * Math.PI * 64);
        const yarn = .5 + .5 * warp * weft;
        gray = .63 + cloud * .11 + yarn * .16 + pores * .08;
        height = .25 + yarn * .46 + grit * .17;
        roughness = .82 + grit * .15;
      } else {
        const grain = grit ** 3;
        gray = .57 + .19 * cloud + .17 * mottling + .10 * grain;
        height = .37 + grain * .45 + pores * .09;
        roughness = .53 + mottling * .30;
      }

      const pixel=y*resolution+x,i=pixel*4;
      colour[i]=colour[i+1]=colour[i+2]=Math.round(clamp(gray)*255);
      heights[pixel]=Math.round(clamp(height)*255);
      finish[i+1]=Math.round(clamp(roughness)*255);
      finish[i]=kind==='stone'||kind==='cast-iron'?Math.floor(255*cloud):finish[i+1];
      finish[i+2]=kind==='stone'||kind==='cast-iron'?Math.floor(255*mottling):finish[i+1];
      colour[i+3]=255;
      // Keep slate relief in the spare alpha channel. No extra texture unit.
      finish[i+3]=kind==='stone'?heights[pixel]:linear[colour[i]];
    }
  }
  return {colour,finish,heights};
}

export function makeNormals(heights:Uint8Array,resolution:number,scale:number){
  const data=new Uint8Array(4*heights.length);
  for(let y=0;y<resolution;y++){
    const row=y*resolution,above=y?row-resolution:heights.length-resolution;
    const below=y===resolution-1?0:row+resolution;
    for(let x=0;x<resolution;x++){
      const left=x?x-1:resolution-1,right=x===resolution-1?0:x+1;
      const dx=(heights[row+left]/255-heights[row+right]/255)*scale;
      const dy=(heights[above+x]/255-heights[below+x]/255)*scale;
      const inverse=1/Math.sqrt(dx*dx+dy*dy+1);
      const i=(row+x)*4;
      data[i]=Math.round(127.5*(1+dx*inverse));
      data[i+1]=Math.round(127.5*(1+dy*inverse));
      data[i+2]=Math.round(127.5*(1+inverse));
      data[i+3]=255;
    }
  }
  return data;
}

export const slateSize=2048,slateDepth=.039;
export function slateData(){
  const {colour,finish,heights}=tileData('stone',slateSize);
  const normals=makeNormals(heights,slateSize,slateDepth*slateSize*.119);
  return {colour,finish,normals};
}
