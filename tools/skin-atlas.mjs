// Bake just the variation of the face and ear islands in the two CC0
// MakeHuman Community packs. The broad undertone comes from the game.
// Run with the paths to skins01_cc0.zip and skins02_cc0.zip, respectively.
// Requires ImageMagick 7 and unzip. Neither archive ships with the website.
import {execFileSync} from 'node:child_process';
import {writeFileSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const packs=process.argv.slice(2);
assert.equal(packs.length,2,'Pass skins01_cc0.zip skins02_cc0.zip');
const unzip=(pack,path)=>execFileSync('unzip',['-p',pack,path],{maxBuffer:24<<20});
const license=packs.map(zip=>JSON.parse(unzip(zip,'packs/*.json')));
const resources=[
  [2,'onlytheghosts_old_eurasian_male','old_eurasian_male_diffuse.png'],
  [1,'toigo_light_skin_female_freckles','young_lightskinned_female_diffuse_freckles.png'],
  [2,'mindfront_skin_male_african_middleage','skin_male_african_middleage.png'],
  [2,'toigo_light_skin_male_bronze','young_lightskinned_male_diffuse_Bronze.png'],
  [1,'onlytheghosts_young_eurasian_female','young_eurasian_female_diffuse.png'],
  [2,'toigo_light_skin_male_freckles','young_lightskinned_male_diffuse_Freckles.png'],
];
const width=576,height=768,atlas=Buffer.alloc(3*width*height*6);
const image=(input,args)=>execFileSync('magick',args,{input,maxBuffer:24<<20});
for(const [i,[pack,author,filename]] of resources.entries()){
  assert.equal(license[pack-1][author].license,'CC0',author);
  const bytes=unzip(packs[pack-1],'skins/'+author+'/'+filename);
  const size=width+'x'+height;
  const skin=image(bytes,['png:-','-crop',size+'+1472+674','+repage','-depth','8','rgb:-']);
  assert.equal(skin.length,3*width*height);
  const blur=image(skin,['-size',size,'-depth','8','rgb:-','-blur','0x12','rgb:-']);
  const ref=[0,0,0];
  for(let y=322;y<446;y++)for(let x=129;x<201;x++){
    for(let d=0;d<3;d++)ref[d]+=blur[(y*width+x)*3+d]/(124*72);
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let d=0;d<3;d++){
    const k=(y*width+x)*3+d;
    const detail=(skin[k]-blur[k])/(36+blur[k]);
    const zone=(blur[k]-ref[d])/(60+ref[d]);
    // Neutral grey at 128. Suppress lighting baked into an albedo while
    // retaining local pigmentation and fine expression lines.
    const texture=128+176*detail+55*zone;
    const row=y+(i>2?height:0),col=x+i%3*width;
    atlas[(row*3*width+col)*3+d]=Math.round(Math.max(19,Math.min(236,texture)));
  }
}
const dest=fileURLToPath(new URL('../public/media/complexions.webp',import.meta.url));
const map=image(atlas,['-size',3*width+'x'+2*height,'-depth','8','rgb:-','-quality','94','-define','webp:method=6','webp:-']);
if(readFileSyncSafe(dest)?.equals(map))console.log('Face atlas up to date.');
else writeFileSync(dest,map);
function readFileSyncSafe(path){
  try{return readFileSync(path)}catch(err){if(err.code!=='ENOENT')throw err;}
}
console.log('Six face regions:',map.length,'bytes');
