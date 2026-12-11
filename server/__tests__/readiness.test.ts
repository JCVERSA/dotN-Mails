import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../db';
import { loadServerConfig } from '../config';
import { buildServerApp } from '../app';
import { createSession } from '../session';
import { classifySessionFailure, SessionRecovery } from '../../src/lib/sessionRecovery';

const flush = () => new Promise(resolve => setImmediate(resolve));
test('session failures distinguish lock, account failures and login; concurrent reconciliation ignores stale results', async () => {
  assert.equal(classifySessionFailure(423,'session_locked'),'locked');
  assert.equal(classifySessionFailure(401,'unauthenticated'),'unauthenticated');
  assert.equal(classifySessionFailure(401,'gmail_unauthorized'),null);
  assert.equal(classifySessionFailure(401,'account_session_expired'),null);
  assert.equal(classifySessionFailure(401,'unknown'), 'unauthenticated');
  const recovery = new SessionRecovery(); const seen:string[]=[];
  let first!: (value:{authenticated:boolean;locked:boolean})=>void;
  let second!: (value:{authenticated:boolean;locked:boolean})=>void;
  recovery.fail('locked',()=>new Promise(r=>{first=r}),v=>seen.push(v));
  recovery.fail('unauthenticated',()=>new Promise(r=>{second=r}),v=>seen.push(v));
  second({authenticated:true,locked:true}); await flush();
  first({authenticated:false,locked:false}); await flush();
  assert.deepEqual(seen,['locked','locked','locked']);
  recovery.fail('unauthenticated', async()=>({authenticated:false,locked:false}),v=>seen.push(v));
  await flush(); assert.equal(seen.at(-1),'unauthenticated');
});

test('auto-lock choices persist, require session and CSRF, and enforce server inactivity independently of polling', async () => {
  const dir=mkdtempSync(path.join(os.tmpdir(),'dotv-test-')); const file=path.join(dir,'db.sqlite');
  const config=loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'});
  const db=openDatabase(file); const app=await buildServerApp({config,db}); const session=createSession(db);
  const cookie=`dotv_session=${session.rawSessionToken}`; const headers={cookie,'x-csrf-token':session.rawCsrfToken};
  try {
    assert.equal((await app.inject({method:'GET',url:'/api/settings/auto-lock'})).statusCode,401);
    assert.equal((await app.inject({method:'GET',url:'/api/settings/auto-lock',headers})).json().autoLockMinutes,15);
    assert.equal((await app.inject({method:'PUT',url:'/api/settings/auto-lock',headers:{cookie},payload:{autoLockMinutes:5}})).statusCode,403);
    for (const value of [-1,1,16,31,'5',null]) assert.equal((await app.inject({method:'PUT',url:'/api/settings/auto-lock',headers,payload:{autoLockMinutes:value}})).statusCode,400);
    assert.equal((await app.inject({method:'PUT',url:'/api/settings/auto-lock',headers,payload:{autoLockMinutes:5,extra:true}})).statusCode,400);
    assert.equal((await app.inject({method:'PUT',url:'/api/settings/auto-lock',headers,payload:{autoLockMinutes:5}})).statusCode,200);
    const ago=new Date(Date.now()-4*60_000).toISOString(); db.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').run(ago,session.session.id);
    assert.equal((await app.inject({method:'POST',url:'/api/activity',headers:{cookie},payload:{}})).statusCode,403);
    db.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').run(ago,session.session.id);
    await app.inject({method:'GET',url:'/api/health',headers});
    await app.inject({method:'GET',url:'/api/messages',headers:{...headers,'x-background-request':'true'}});
    assert.equal((db.prepare('SELECT last_seen_at FROM sessions WHERE id=?').get(session.session.id) as any).last_seen_at,ago);
    db.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').run(new Date(Date.now()-6*60_000).toISOString(),session.session.id);
    assert.equal((await app.inject({method:'GET',url:'/api/messages',headers})).statusCode,423);
    assert.equal((await app.inject({method:'PUT',url:'/api/settings/auto-lock',headers,payload:{autoLockMinutes:0}})).statusCode,423);
    await app.close(); db.close();
    const reopened=openDatabase(file); try {assert.equal(JSON.parse((reopened.prepare('SELECT data FROM settings WHERE id=1').get() as any).data).autoLockMinutes,5); assert.equal(reopened.pragma('journal_mode',{simple:true}),'wal');} finally {reopened.close();}
  } finally { if(db.open) {await app.close();db.close();} rmSync(dir,{recursive:true,force:true}); }
});

test('exception logs and error responses omit query, cookies, request bodies and error messages', async () => {
  const db=openDatabase(':memory:'); const stream=new PassThrough(); let log=''; stream.on('data',c=>{log+=c.toString()});
  const app=await buildServerApp({config:loadServerConfig({NODE_ENV:'test'}),db,logStream:stream});
  app.post('/test-log',async()=>{throw new Error('SECRET_EXCEPTION');});
  try {
    const res=await app.inject({method:'POST',url:'/test-log?code=SECRET_CODE&q=SECRET_QUERY',headers:{cookie:'session=SECRET_COOKIE','x-csrf-token':'SECRET_CSRF'},payload:{body:'SECRET_BODY'}});
    await flush(); assert.equal(res.statusCode,500); assert.match(log,/request_failed/);
    assert.doesNotMatch(log+res.body,/SECRET_|code=|\?q=/);
  } finally {await app.close();db.close();}
});

test('cache pruning and SQLite online backup preserve accounts, tokens and independent local preferences', async () => {
  const {pruneMessageCache}=await import('../db'); const {upsertConnectedAccount}=await import('../accountsRepo');
  const dir=mkdtempSync(path.join(os.tmpdir(),'dotv-backup-')); const file=path.join(dir,'db.sqlite'); const backup=path.join(dir,'backup.sqlite');
  const db=openDatabase(file); const config=loadServerConfig({NODE_ENV:'test'});
  const account=upsertConnectedAccount(db,config.encryptionKey,{email:'owner@gmail.com',accessToken:'secret-a',refreshToken:'secret-b',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  try {
    const insert=db.prepare("INSERT INTO messages(account_id,id,thread_id,internal_date,synced_at) VALUES(?,?,?,?,?)");
    for(let i=0;i<5;i++)insert.run(account.id,`m${i}`,`m${i}`,`2024-01-0${i+1}T00:00:00.000Z`,'2024-01-01T00:00:00.000Z');
    db.prepare('INSERT INTO message_local_state(account_id,message_id,is_read,is_starred,updated_at) VALUES(?,?,?,?,?)').run(account.id,'m0',1,1,'2024-01-01');
    db.prepare('INSERT INTO message_local_state(account_id,message_id,is_read,is_starred,updated_at) VALUES(?,?,?,?,?)').run(account.id,'m1',1,0,'2024-01-01');
    const before=db.prepare('SELECT access_token_enc,refresh_token_enc FROM accounts WHERE id=?').get(account.id);
    assert.equal(pruneMessageCache(db,account.id,2),2);
    assert.deepEqual(db.prepare('SELECT id FROM messages ORDER BY id').all().map((r:any)=>r.id),['m0','m3','m4']);
    assert.equal((db.prepare('SELECT count(*) n FROM message_local_state').get() as any).n,2);
    assert.deepEqual(db.prepare('SELECT access_token_enc,refresh_token_enc FROM accounts WHERE id=?').get(account.id),before);
    await db.backup(backup);
    const restored=openDatabase(backup); try {
      assert.equal((restored.prepare('PRAGMA integrity_check').get() as any).integrity_check,'ok');
      assert.deepEqual(restored.prepare('SELECT access_token_enc,refresh_token_enc FROM accounts WHERE id=?').get(account.id),before);
      assert.equal((restored.prepare('SELECT count(*) n FROM message_local_state').get() as any).n,2);
    } finally {restored.close();}
  } finally {db.close(); rmSync(dir,{recursive:true,force:true});}
});

test('failed or fallback sync never triggers retention, while successful incremental sync does', async () => {
  const {upsertConnectedAccount}=await import('../accountsRepo');
  const config=loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'}); const db=openDatabase(':memory:');
  const account=upsertConnectedAccount(db,config.encryptionKey,{email:'owner@gmail.com',accessToken:'a',refreshToken:'b',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  const insert=db.prepare("INSERT INTO messages(account_id,id,thread_id,internal_date,synced_at) VALUES(?,?,?,?,?)");
  db.transaction(()=>{for(let i=0;i<2002;i++)insert.run(account.id,`m${i}`,`m${i}`,'2024-01-01T00:00:00.000Z','2024-01-01T00:00:00.000Z');})();
  db.prepare('INSERT INTO sync_state(account_id,history_id) VALUES(?,?)').run(account.id,'100');
  let mode:'fail'|'fallback'|'ok'='fail';
  const fetcher:typeof fetch=async input=>{const url=new URL(String(input));
    if(url.pathname.endsWith('/history')) return mode==='fail' ? new Response('{}',{status:503}) : mode==='fallback' ? new Response('{}',{status:404}) : Response.json({historyId:'101',history:[]});
    if(url.pathname.endsWith('/profile'))return Response.json({historyId:'100'});
    if(url.pathname.endsWith('/messages'))return Response.json({messages:[]});
    throw Error('unexpected mock route');};
  const app=await buildServerApp({config,db,gmailFetch:fetcher});const sess=createSession(db);const headers={cookie:`dotv_session=${sess.rawSessionToken}`,'x-csrf-token':sess.rawCsrfToken};
  const count=()=> (db.prepare('SELECT count(*) n FROM messages').get() as any).n;
  const sync=()=>app.inject({method:'POST',url:'/api/sync',headers,payload:{accountId:account.id}});
  try {assert.equal((await sync()).json().results[0].ok,false);assert.equal(count(),2002);
    mode='fallback';assert.equal((await sync()).json().results[0].ok,true);assert.equal(count(),2002);
    mode='ok';assert.equal((await sync()).json().results[0].ok,true);assert.equal(count(),2000);
  } finally {await app.close();db.close();}
});

test('evicted paginated search entries are refetched instead of silently omitted', async () => {
  const {upsertConnectedAccount}=await import('../accountsRepo');
  const config=loadServerConfig({NODE_ENV:'test'});const db=openDatabase(':memory:');
  const account=upsertConnectedAccount(db,config.encryptionKey,{email:'owner@gmail.com',accessToken:'a',refreshToken:'b',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  let unavailable=false;
  const fetcher:typeof fetch=async input=>{const url=new URL(String(input));
    if(url.pathname.endsWith('/messages'))return Response.json({messages:[{id:'one'},{id:'two'}]});
    const id=url.pathname.split('/').pop();if(unavailable&&id==='two')return new Response('{}',{status:503});
    return Response.json({id,threadId:id,internalDate:id==='one'?'1800000000000':'1700000000000',payload:{headers:[]}});};
  const app=await buildServerApp({config,db,gmailFetch:fetcher});const sess=createSession(db);const headers={cookie:`dotv_session=${sess.rawSessionToken}`};
  try {
    const first=(await app.inject({method:'GET',url:'/api/search?q=hello&limit=1',headers})).json();assert.equal(first.messages[0].id,'one');
    db.prepare('DELETE FROM messages WHERE account_id=? AND id=?').run(account.id,'two');unavailable=true;
    const url=`/api/search?q=hello&limit=1&cursor=${encodeURIComponent(first.nextCursor)}`;
    const failed=(await app.inject({method:'GET',url,headers})).json(); assert.deepEqual(failed.failedAccounts,[account.id]); assert(failed.nextCursor);
    unavailable=false;const recovered=(await app.inject({method:'GET',url:`/api/search?q=hello&limit=1&cursor=${encodeURIComponent(failed.nextCursor)}`,headers})).json();
    assert.equal(recovered.messages[0].id,'two');assert.equal(recovered.nextCursor,null);
  } finally {await app.close();db.close();}
});
