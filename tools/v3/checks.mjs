// Each acceptance test starts in its own process. Keep each failure log on
// reruns, including test arguments and the edition(s) being exercised.
import {spawn} from 'node:child_process';
import {mkdir,readFile,open} from 'node:fs/promises';
import {once} from 'node:events';
import {output,dev,preview,guest,json} from './lab.mjs';
import assert from 'node:assert/strict';
const out=await output(),statusFile=out+'/status.json';
const old=JSON.parse(await readFile('art/review/day-shift-v2/checks/status.json','utf8'));
const tests={
  'workshop':['--capture'],'day-route':[out+'/day-route'],visitor:[],placards:[],reverse:[],drag:[],handling:[],
  power:[],circuits:[out+'/circuits.json'],circulation:[],mountings:[out+'/mountings.json'],linkage:['--full'],
  'steam-main':[out+'/steam-main.json'],pilots:[out+'/glasses'],'workshop-sound':['--gallery'],transport:[],
  film:[],'render-browser':[out+'/render-browser'],webkit:[out+'/render-browser'],firefox:[out+'/render-browser'],
  'render-memory':[out+'/render-memory.json'],
  routing:[out+'/routing.json'],'night-shift':[],winding:[],'tool-shadows':[out+'/tool-shadows'],panels:[out+'/panels.json'],lathe:[],winder:[],
  tower:['--parts'],transfer:[],'optical-motion':[out+'/motion'],interaction:[],
  'stack-support':[out+'/stack-support'],reservoirs:[out+'/reservoirs.json'],daylight:[out+'/daylight.json'],
  'scroll-stops':[],acoustics:[],breakdown:[],'breakdown-restore':['--restore-first'],'all-sound':[],
};
const map={webkit:'render-browser',firefox:'render-browser','all-sound':'workshop-sound','breakdown-restore':'breakdown'};
const ref={pilots:'pilot','steam-main':'final-steam','workshop-sound':'sound','render-memory':'memory','optical-motion':'motion'};
let status={};
try{status=JSON.parse(await readFile(statusFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
await mkdir(out+'/logs',{recursive:true});
const selection=process.argv.slice(3);
const jobs=selection.length?selection:Object.keys(tests);
let failed=0;
for(const key of jobs){
 assert(key in tests,key);
 const script=map[key]??key;
 const args=['tools/check-'+script+'.mjs',...tests[key]];
 const revision=(status[key]?.attempt??0)+1;
 const log='logs/'+key+'-'+revision+'.log';
 const fh=await open(out+'/'+log,'w');
 const vars={DEV_URL:dev,BASE_URL:preview,VISITOR_URL:guest,PREVIEW_URL:preview,GUEST_URL:guest,
   REVIEW_DIR:out+'/'+key,CHROME_CHANNEL:process.env.CHROME_CHANNEL??'chromium'};
 if(script==='render-browser')vars.BROWSER=key==='render-browser'?'chromium':key;
 if(key==='render-memory')Object.assign(vars,{CHECK_RELEASE:'1',SOAK_SECONDS:'120'});
 await mkdir(vars.REVIEW_DIR,{recursive:true});
 const entry={command:'node '+args.join(' '),reference:old[ref[key]??key]?.command,env:vars,
   attempt:revision,log,start:new Date().toISOString(),prior:status[key]?[...(status[key].prior??[]),
   {log:status[key].log,code:status[key].code,seconds:status[key].seconds}]:[]};
 const start=Date.now();
 console.log(entry.start,key);
 status[key]=entry;await json(statusFile,status);
 const child=spawn(process.execPath,args,{env:{...process.env,...vars},stdio:['ignore',fh.fd,fh.fd]});
 const [code,signal]=await once(child,'close');await fh.close();
 Object.assign(entry,{seconds:(Date.now()-start)/1000,code,signal});
 await json(statusFile,status);
 if(code!==0){failed++;console.error(key,'failed',code,(await readFile(out+'/'+log,'utf8')).slice(-830))}
 else console.log(key,'ok',entry.seconds);
}
process.exitCode=failed?1:0;
