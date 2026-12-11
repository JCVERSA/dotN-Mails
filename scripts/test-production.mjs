// Isolated offline-credential smoke test. Run after npm run build; npm ci may
// require registry access and local headers for the native SQLite dependency.
import {mkdtemp, cp, rm, access, mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import {once} from 'node:events';
const dir=await mkdtemp(path.join(os.tmpdir(),'dotv-prod-'));
let server;
const run=async(command,args,options={})=>{const p=spawn(command,args,{cwd:dir,stdio:'inherit',...options});const [code]=await once(p,'exit');if(code!==0)throw new Error(`${command} failed: ${code}`);};
try {
  await mkdir(path.join(dir,'build'));
  for (const file of ['package.json','package-lock.json','dist','build/server.cjs']) await cp(path.resolve(file),path.join(dir,file),{recursive:true});
  await run('npm',['ci','--omit=dev','--no-audit','--no-fund']);
  let hasTsx=true; try {await access(path.join(dir,'node_modules/tsx'));} catch {hasTsx=false;} if(hasTsx)throw Error('tsx installed in production tree');
  const port=Number(process.env.SMOKE_PORT || 38762);
  const env={...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),APP_URL:'https://smoke.invalid',SQLITE_DB_PATH:path.join(dir,'data','test.db'),ENCRYPTION_KEY:'11'.repeat(32),SESSION_SECRET:'s'.repeat(40),GOOGLE_CLIENT_ID:'offline-smoke-client',GOOGLE_CLIENT_SECRET:'offline-smoke-secret',OWNER_GOOGLE_EMAIL:'offline-smoke@invalid.test'};
  server=spawn('npm',['start'],{cwd:dir,env,stdio:'ignore',detached:true});
  let ready=false; for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok){ready=true;break;}}catch{} if(server.exitCode!==null)break;await new Promise(r=>setTimeout(r,100));}
  if(!ready) throw Error('Production server did not start');
  const response=await fetch(`http://127.0.0.1:${port}/`);const html=await response.text();const asset=html.match(/src="([^"]+\.js)"/);
  if(!response.ok||!asset||!(await fetch(`http://127.0.0.1:${port}${asset[1]}`)).ok)throw Error('SPA or JS asset unavailable');
  await access(path.join(dir,'data','test.db'));
  console.log('PASS production-only npm start: tsx absent; health, SPA and JS asset served; SQLite created');
} finally {
  if(server && server.exitCode===null){const exited=once(server,'exit');process.kill(-server.pid,'SIGTERM');await exited;}
  await rm(dir,{recursive:true,force:true});
}
