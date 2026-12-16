// Reuse the unmodified source snapshot for independent diagnostic passes.
// Vite gets a private dependency cache. No rebuild replaces either preview.
import {createServer} from 'vite';
import {realpath,mkdtemp,mkdir,readdir,symlink,rm} from 'node:fs/promises';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
const [archive,script,...args]=process.argv.slice(2);
if(!archive||!script)throw Error('Supply snapshot and script');
const root=await realpath(await mkdtemp(join(tmpdir(),'anntask-source-')));
let server;
try{
 execFileSync('tar',['-xzf',resolve(archive),'-C',root]);
 await mkdir(join(root,'node_modules'));
 for(const d of await readdir('node_modules'))if(!d.startsWith('.'))
   await symlink(resolve('node_modules',d),join(root,'node_modules',d));
 server=await createServer({root,server:{host:'127.0.0.1',port:0,hmr:false,
   fs:{allow:[root,resolve('node_modules')]}},logLevel:'error'});
 await server.listen();
 const base=server.resolvedUrls.local[0];
 console.log('Isolated source',base);
 const child=spawn(process.execPath,[script,...args],{stdio:'inherit',env:{...process.env,DEV_URL:base,BASE_URL:base}});
 const [status]=await once(child,'close');process.exitCode=status??1;
}finally{await server?.close();await rm(root,{force:true,recursive:true})}
