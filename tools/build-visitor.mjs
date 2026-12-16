// The visitor edition is a separate, static export. It shares the live
// workshop, motion and lighting, without the portfolio or archive routes.
import { build } from 'vite';
import { readFile,writeFile,mkdir,copyFile,readdir,stat } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const dest=resolve(root,'sites/clockwork-after-hours/dist');
const stills=resolve(process.env.STILL_OUTPUT??join(root,'public/media'));
const ruTitle='Механическая мастерская', enTitle='The Mechanical Workshop';
const ruDesc='Десять механизмов мастерской под стеклянным куполом, от монетного пресса до токарного станка.';
const enDesc='Ten machines beneath the workshop’s glass dome, from the coin press to the lathe.';
const gears=['Один оборот большой шестерни — два оборота малой.','One turn of the large gear turns the small gear twice.'];
// Static descriptions go directly into the HTML. An optional second pair
// replaces the same paragraph only while the controls are available.
const text=[
  ['about','Мастерская','Workshop',
    ['В центре зала под куполом видны шестерни главного привода.','The gears of the main drive sit beneath the dome at the centre of the hall.'],
    ['Листайте вниз и крутите шестерни прямо в зале.','Scroll through the hall and drag the gears to turn them.']],
  ['manifesto','Чеканка','Coin press',
    ['Под штампом выстроились круглые заготовки. Справа лежит готовая медаль.','Round blanks line up beneath the die. A finished medal lies on the right.'],
    ['Поверните маховик и проследите, как опускается штамп.','Turn the flywheel and watch the die descend.']],
  ['capabilities','Намотка','Coil winder',
    ['Медная проволока уложена на катушке виток к витку.','Copper wire wraps around the spool in even turns.'],
    ['Проволока ложится на катушку виток за витком.','Watch the guide lay each turn of wire on the spool.']],
  ['stack','Подача','Flow',
    ['В трёх стеклянных трубках над насосом видны поплавки.','Floats sit inside three glass tubes above the pump.'],
    ['Проследите за пузырьками в трубах и поплавками над насосом.','Follow the bubbles in the pipes and the floats above the pump.']],
  ['process','Прокат','Rolling mill',
    ['Раскалённая заготовка проходит между валками.','The rollers draw the hot metal through the mill.']],
  ['work','Часовой ход','Clockwork'],
  ['security','Давление','Pressure',
    ['Рядом с маховиком насоса стоят три манометра.','Three pressure gauges stand beside the pump flywheel.'],
    ['Поверните маховик насоса. Его поршень ходит независимо от главного вала.','Turn the pump flywheel. Its piston moves independently of the main shaft.']],
  ['team','Печать','Letterpress',
    ['Из-под вала выходит лист с оттисками шестерён.','A sheet printed with gears emerges from under the roller.'],
    ['Потяните лист и проследите, как вращается вал.','Pull the paper and watch the roller turn.']],
  ['metrics','Регулятор','Governor',
    ['Рядом с грузами регулятора перо касается бумажной ленты на барабане.','Beside the governor weights, a pen rests against the paper on the drum.'],
    ['Следите за грузами на валу и за пером самописца.','Watch the spinning weights and the pen on the recording drum.']],
  ['contact','Токарный станок','Lathe',
    ['Заготовка закреплена между центрами станка.','The workpiece is held between the centres of the lathe.'],
    ['Соберите деталь или прогуляйтесь по галерее.','Make a part or take a walk around the gallery.']],
];
const words=[
  ['.skip-main','Skip to content'],['.skip-intro','Skip intro'],['.return-bench','← Back'],
  ['.eyebrow','Day shift'],['#about .action','To the lathe'],
  ['.inspect-bench','To the bench'],['.work-sign .case-kind','Gear train'],
  ['.work-sign .case-text',gears[1]],
];
for(const [id,,title,still,live] of text){
  words.push(['#'+id+'-title',title]);
  if(still)words.push(['#'+id+' .intro',still[1],...(live?[live]:[])]);
}
function visitorHTML(html){
  html=html.replace(/<meta name="description"[^>]+>/,'<meta name="description" content="'+ruDesc+'">')
    .replace(/<title>.*?<\/title>/,'<title>'+ruTitle+'</title>')
    .replace(/\s*<a class="nav-contact".*?<\/a>/,'')
    .replace('Инженерная команда','Дневная смена')
    .replace('<h1 id="about-title" lang="en">','<h1 id="about-title">')
    .replace('href="#work">Смотреть работы','href="#contact">К станку')
    .replace('Проект в разработке','Зубчатая передача')
    .replace(/<h3 id="work-project">.*?<\/h3>/,'<h3 id="work-project">28 ∶ 14</h3>')
    .replace(/<p class="case-text">.*?<\/p>/,'<p class="case-text">'+gears[0]+'</p>')
    .replace(/<(ul|ol) class="scene-list">[\s\S]*?<\/\1>/g,'<p class="intro"></p>')
    .replace(/<a class="action" href="https:.*?<\/a>/,'<p class="intro"></p>');
  for(const [id,title,,still] of text){
    const tag=id==='about'?'h1':'h2';
    const start='<'+tag+' id="'+id+'-title">';
    assert.ok(html.includes(start),id);
    const raw=html.slice(html.indexOf(start),html.indexOf('</section>',html.indexOf(start)));
    const copy=raw.replace(/^(<h[12][^>]*>).*?(<span>\.<\/span>)/,'$1'+title+'$2')
      .replace(/<p class="intro">.*?<\/p>/,'<p class="intro">'+(still?.[0]??'')+'</p>');
    html=html.replace(raw,copy);
  }
  return html;
}

const visitor={
  name:'anonymous-workshop',
  enforce:'pre',
  transformIndexHtml:{order:'pre',handler:visitorHTML},
  transform(code,id){
    if(id.endsWith('/src/site/main.ts'))return code
      .replace("import { followLocalBuild } from './preview';",'')
      .replace(/const archiveMode =[\s\S]+?(?=const language=setupLanguage)/,'const archiveMode=false;\n')
      .replace(/const archive = archiveMode .*;/,'const archive = undefined;')
      .replace('мастерскую LBG','мастерскую');
    if(id.endsWith('/src/site/language.ts'))return code
      .replace('lbg.language','hall.language')
      .replace(/  function list\([\s\S]+?(?=  const controller)/,words.map(args=>'  text('+args.map(arg=>JSON.stringify(arg)).join(',')+');').join('\n')+'\n')
      .replace(/words\(originalTitle,.*\);/,'words(originalTitle,'+JSON.stringify(enTitle)+');')
      .replace(/words\(originalDescription,.*\);/,'words(originalDescription,'+JSON.stringify(enDesc)+');')
      .replace("words('О команде','About')","words('Вход','Entrance')");
    if(id.endsWith('/src/site/style.css'))return code+`
      html:not([data-cascade]) .blast-controls { display:none!important; }
      html[data-profile]:not([data-profile=static]) .scene-copy h2 {text-wrap:balance;}
      html[data-profile]:not([data-profile=static]) .scene-copy .intro {text-wrap:pretty;}
      html[data-profile]:not([data-profile=static]) #work h2 {font-size:37px;}
      html[data-profile]:not([data-profile=static]) #about h1 {font-size:45px;}
      html[data-profile]:not([data-profile=static]) #contact .intro {font-size:21px;}
      html[data-profile=static] h1 {font-size:clamp(2rem,7.5vw,4.6rem);}
      html[data-profile=static] .scene-copy {overflow-wrap:anywhere;}
    `;
  },
};
await build({root,configFile:false,publicDir:false,plugins:[visitor],logLevel:'warn',build:{outDir:dest,emptyOutDir:true,sourcemap:false}});
const media=join(dest,'media');
await mkdir(media,{recursive:true});
for(const [id] of text)await copyFile(join(stills,id+'.webp'),join(media,id+'.webp'));
await writeFile(join(media,'mark.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="13" fill="#121619"/>
<g fill="none" stroke="#dcaf76"><circle cx="32" cy="32" r="20" stroke-width="9"/>
<circle cx="32" cy="32" r="24" stroke-dasharray="6.28 6.28" stroke-width="8"/>
<circle cx="32" cy="32" r="6" stroke-width="4"/><path stroke-width="4" d="M32 13v13m0 12v13M13 32h13m12 0h13"/></g></svg>`);
let bytes=0;
for(const file of await readdir(dest,{recursive:true})){
  const path=join(dest,file);
  if(!(await stat(path)).isFile())continue;
  const data=await readFile(path);bytes+=data.length;
  assert.ok(!/(archive-|\.map$|mechanic\.glb|portraits|complexions|glove|\.DS_Store)/i.test(file),file);
  if(/\.(css|js|html|svg)$/.test(file)){
    const content=data.toString('utf8');
    assert.doesNotMatch(content,/\blbg\b|\bl b g\b|let.s build|t\.me\/|telegram|veter66|лбг|связаться|проект в разработке|нашей команды|\/Users\/lance/i,file);
    if(file==='index.html'){
      assert.ok(!/href="https?:|nav-contact/.test(content));
      assert.equal((content.match(/<section /g)??[]).length,10);
    }
  }
}
console.log('Verified visitor export, '+(bytes/1048576).toFixed(2)+' MiB.');
