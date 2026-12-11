import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { MIGRATIONS, openDatabase, runMigrations } from '../db';
import { loadServerConfig } from '../config';
import { buildServerApp } from '../app';
import { decryptAccountTokens, getAccountByEmail, upsertConnectedAccount } from '../accountsRepo';
import { createSession, getValidSession, materializeSessionDeadlines, lockSessionById, unlockSessionById, deleteSessionById } from '../session';
import { GmailService } from '../gmailService';
import { assertReadonlyMailScopes, GMAIL_OAUTH_SCOPES, RealGoogleOAuthProvider, type GoogleOAuthProvider } from '../googleOAuth';

function deferred<T>() { let resolve!:(v:T)=>void; const promise=new Promise<T>(r=>{resolve=r});return {promise,resolve}; }
const config=()=>loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@synthetic.invalid',GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret'});
const account=(db:ReturnType<typeof openDatabase>, cfg:ReturnType<typeof config>, expired=false)=>upsertConnectedAccount(db,cfg.encryptionKey,{email:'owner@synthetic.invalid',accessToken:'access',refreshToken:'refresh',expiresInSeconds:expired?-1:3600,scopes:GMAIL_OAUTH_SCOPES});
const headers=(s:ReturnType<typeof createSession>)=>({cookie:`dotv_session=${s.rawSessionToken}`,'x-csrf-token':s.rawCsrfToken});

test('invalid, unsolicited, background and failed CSRF requests never extend activity; only valid heartbeat does',async()=>{
 const db=openDatabase(':memory:');const app=await buildServerApp({config:config(),db});const s=createSession(db);const h=headers(s);const ago=new Date(Date.now()-60_000).toISOString();
 const stamp=()=> (db.prepare('SELECT last_seen_at FROM sessions WHERE id=?').get(s.session.id) as any).last_seen_at;
 try {
  db.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').run(ago,s.session.id);
  for(const req of [
   {method:'GET' as const,url:'/api/accounts',headers:h},
   {method:'GET' as const,url:'/api/settings/auto-lock',headers:{...h,'sec-fetch-site':'cross-site'}},
   {method:'PUT' as const,url:'/api/settings/auto-lock',headers:{cookie:h.cookie},payload:{autoLockMinutes:5}},
   {method:'POST' as const,url:'/api/activity',headers:{cookie:h.cookie},payload:{}},
   {method:'POST' as const,url:'/api/activity',headers:{...h,'x-background-request':'true'},payload:{}},
  ]) {await app.inject(req);assert.equal(stamp(),ago);}
  assert.equal((await app.inject({method:'POST',url:'/api/activity',headers:h,payload:{}})).statusCode,200); assert.notEqual(stamp(),ago);
 } finally {await app.close();db.close();}
});

test('API responses including auth and errors carry no-store',async()=>{
 const db=openDatabase(':memory:');const app=await buildServerApp({config:config(),db});const s=createSession(db);
 try {for(const url of ['/api/health','/api/auth/me','/api/accounts','/api/messages','/api/search?q=test','/api/settings/auto-lock','/api/auth/google/start']) {
  const r=await app.inject({method:'GET',url,headers:headers(s)});assert.equal(r.headers['cache-control'],'no-store',url);
 } } finally {await app.close();db.close();}
});

test('strict scope policy rejects missing and broader permissions',()=>{
 assert.doesNotThrow(()=>assertReadonlyMailScopes(GMAIL_OAUTH_SCOPES));
 assert.doesNotThrow(()=>assertReadonlyMailScopes('openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/gmail.readonly'));
 for(const bad of ['', 'openid email',`${GMAIL_OAUTH_SCOPES} https://www.googleapis.com/auth/gmail.modify`,'https://mail.google.com/']) assert.throws(()=>assertReadonlyMailScopes(bad));
});

test('locking during connect callback prevents credential persistence',async()=>{
 const db=openDatabase(':memory:');const cfg=config();account(db,cfg);const s=createSession(db);const h=headers(s);const gate=deferred<void>(), started=deferred<void>();
 const provider:GoogleOAuthProvider={exchangeCode:async()=>{started.resolve();await gate.promise;return {accessToken:'a',refreshToken:'r',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'}},fetchVerifiedIdentity:async()=>({sub:'x',email:'other@synthetic.invalid',emailVerified:true}),refreshAccessToken:async()=>{throw Error('unexpected')},revokeToken:async()=>true};
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const start=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});const state=new URL(start.headers.location!).searchParams.get('state');
  const response=Promise.resolve(app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=synthetic&state=${encodeURIComponent(state!)}`,headers:h}));
  await started.promise;lockSessionById(db,s.session.id);gate.resolve();await response;
  assert.equal((db.prepare('SELECT count(*) n FROM accounts').get() as any).n,1);
 } finally {await app.close();db.close();}
});

test('logout while credential refresh is pending prevents token persistence',async()=>{
 const db=openDatabase(':memory:');const cfg=config();const a=account(db,cfg);const s=createSession(db);const h=headers(s);const gate=deferred<void>(),started=deferred<void>();
 const before=db.prepare('SELECT access_token_enc FROM accounts WHERE id=?').get(a.id);
 const provider:GoogleOAuthProvider={exchangeCode:async()=>{throw Error('unexpected')},fetchVerifiedIdentity:async()=>{throw Error('unexpected')},refreshAccessToken:async()=>{started.resolve();await gate.promise;return {accessToken:'new-access',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES}},revokeToken:async()=>true};
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const pending=Promise.resolve(app.inject({method:'POST',url:`/api/accounts/${a.id}/refresh`,headers:h}));await started.promise;deleteSessionById(db,s.session.id);gate.resolve();const response=await pending;
 assert.equal(response.statusCode,401);assert.deepEqual(db.prepare('SELECT access_token_enc FROM accounts WHERE id=?').get(a.id),before);
 } finally {await app.close();db.close();}
});

test('locking during Gmail fetch prevents message delivery',async()=>{
 const db=openDatabase(':memory:');const cfg=config();const a=account(db,cfg);const s=createSession(db);const gate=deferred<void>(),started=deferred<void>();
 db.prepare("INSERT INTO messages(account_id,id,thread_id,internal_date,synced_at) VALUES(?,?,?,?,?)").run(a.id,'abc','abc','2024-01-01','2024-01-01');
 const fetcher:typeof fetch=async()=>{started.resolve();await gate.promise;return Response.json({id:'abc',threadId:'abc',payload:{mimeType:'text/plain',body:{data:Buffer.from('synthetic confidential').toString('base64url')}}})};
 const app=await buildServerApp({config:cfg,db,gmailFetch:fetcher});
 try {const pending=Promise.resolve(app.inject({method:'GET',url:`/api/messages/${a.id}/abc`,headers:headers(s)}));await started.promise;lockSessionById(db,s.session.id);gate.resolve();const result=await pending;
 assert.equal(result.statusCode,423);assert.doesNotMatch(result.body,/synthetic confidential/);
 } finally {await app.close();db.close();}
});

test('Gmail transport limits concurrent upstream operations globally',async()=>{
 let active=0,max=0;const gates:Array<()=>void>=[];
 const fetcher:typeof fetch=async()=>{active++;max=Math.max(max,active);await new Promise<void>(r=>gates.push(r));active--;return Response.json({historyId:'1'});};
 const gmail=new GmailService(async()=> 'synthetic',fetcher);const tasks=Array.from({length:6},(_,i)=>gmail.profile(String(i)));
 while(gates.length<2) await new Promise(r=>setImmediate(r));assert.equal(max,2);
 for(let done=0;done<6;done++){while(!gates.length)await new Promise(r=>setImmediate(r));gates.shift()!();await new Promise(r=>setImmediate(r));}
 await Promise.all(tasks);assert.equal(max,2);
});

test('OAuth network calls have abort timeouts',async()=>{
 const oldFetch=globalThis.fetch, oldTimeout=AbortSignal.timeout;let signals=0;
 try {AbortSignal.timeout=()=>{const controller=new AbortController();setTimeout(()=>controller.abort(),5);return controller.signal;};globalThis.fetch=async(_input,init)=>{signals++;return await new Promise<Response>((_,reject)=>{init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')));});};
  const provider=new RealGoogleOAuthProvider('client','secret');
  await assert.rejects(provider.exchangeCode({code:'a',codeVerifier:'b',redirectUri:'https://synthetic.invalid'}));
  await assert.rejects(provider.refreshAccessToken('synthetic'));assert.equal(signals,2);
 } finally {globalThis.fetch=oldFetch;AbortSignal.timeout=oldTimeout;}
});

test('failed lock and logout do not claim success without server confirmation',async()=>{
 const {executeSecurityAction}=await import('../../src/lib/securityAction');
 const fail=async()=>{throw Error('network')};
 for(const action of ['lock','logout'] as const){
  assert.equal((await executeSecurityAction(action,{lock:fail,logout:fail,me:fail})).kind,'unconfirmed');
  assert.equal((await executeSecurityAction(action,{lock:fail,logout:fail,me:async()=>({authenticated:true,locked:false})})).kind,'unconfirmed');
  assert.equal((await executeSecurityAction(action,{lock:fail,logout:fail,me:async()=>({authenticated:false})})).kind,'logged_out');
 }
 assert.equal((await executeSecurityAction('lock',{lock:fail,logout:fail,me:async()=>({authenticated:true,locked:true})})).kind,'locked');
 assert.equal((await executeSecurityAction('logout',{lock:fail,logout:fail,me:async()=>({authenticated:true,locked:true})})).kind,'unconfirmed');
});

test('legacy unverified grants cannot be used or silently reused for refresh',async()=>{
 const db=openDatabase(':memory:');const cfg=config();const a=account(db,cfg);const s=createSession(db);
 db.prepare('UPDATE accounts SET scope_verified=0 WHERE id=?').run(a.id);
 let calls=0;const app=await buildServerApp({config:cfg,db,gmailFetch:async()=>{calls++;return Response.json({messages:[]})}});
 try {const listing=(await app.inject({method:'GET',url:'/api/accounts',headers:headers(s)})).json();assert.equal(listing[0].status,'session_expired');
 const search=(await app.inject({method:'GET',url:'/api/search?q=test',headers:headers(s)})).json();assert.deepEqual(search.failedAccounts,[a.id]);assert.equal(calls,0);
 } finally {await app.close();db.close();}
});

test('OAuth callback rejects broader granted scopes before storing any credentials',async()=>{
 const db=openDatabase(':memory:');const cfg=config();
 const provider:GoogleOAuthProvider={exchangeCode:async()=>({accessToken:'a',refreshToken:'r',expiresIn:3600,scope:`${GMAIL_OAUTH_SCOPES} https://www.googleapis.com/auth/gmail.modify`,idToken:'id'}),fetchVerifiedIdentity:async()=>({sub:'x',email:'owner@synthetic.invalid',emailVerified:true}),refreshAccessToken:async()=>{throw Error('unexpected')},revokeToken:async()=>true};
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const start=await app.inject({method:'GET',url:'/api/auth/google/start'});const target=new URL(start.headers.location!);assert.equal(target.searchParams.has('include_granted_scopes'),false);
 const state=target.searchParams.get('state');const res=await app.inject({method:'GET',url:`/api/auth/google/callback?code=synthetic&state=${encodeURIComponent(state!)}`});assert.equal(res.statusCode,401);assert.equal((db.prepare('SELECT count(*) n FROM accounts').get() as any).n,0);
 } finally {await app.close();db.close();}
});

test('concurrent lock and logout leave no usable authenticated session',async()=>{
 const db=openDatabase(':memory:');const app=await buildServerApp({config:config(),db});const s=createSession(db),h=headers(s);
 try {await Promise.all([app.inject({method:'POST',url:'/api/auth/lock',headers:h,payload:{}}),app.inject({method:'POST',url:'/api/auth/logout',headers:h})]);
 const result=await app.inject({method:'GET',url:'/api/accounts',headers:h});assert([401,423].includes(result.statusCode));
 } finally {await app.close();db.close();}
});

test('SQLite full rollback preserves credentials and preferences; raising the limit permits recovery',()=>{
 const db=openDatabase(':memory:');const cfg=config();const a=account(db,cfg);
 try {db.prepare('INSERT INTO message_local_state(account_id,message_id,is_read,is_starred,updated_at) VALUES(?,?,?,?,?)').run(a.id,'m',1,1,'2024-01-01');
 const before=db.prepare('SELECT access_token_enc,refresh_token_enc FROM accounts WHERE id=?').get(a.id);
 const pages=Number(db.pragma('page_count',{simple:true}));db.pragma(`max_page_count=${pages+1}`);
 assert.throws(()=>db.prepare("INSERT INTO messages(account_id,id,thread_id,subject,internal_date,synced_at) VALUES(?,?,?,?,?,?)").run(a.id,'large','large','x'.repeat(250000),'2024-01-01','2024-01-01'),/database or disk is full/i);
 assert.deepEqual(db.prepare('SELECT access_token_enc,refresh_token_enc FROM accounts WHERE id=?').get(a.id),before);
 assert.equal((db.prepare('SELECT count(*) n FROM message_local_state').get() as any).n,1);
 db.pragma(`max_page_count=${pages+100}`);
 db.prepare("INSERT INTO messages(account_id,id,thread_id,subject,internal_date,synced_at) VALUES(?,?,?,?,?,?)").run(a.id,'small','small','test','2024-01-01','2024-01-01');
 assert.equal((db.prepare('PRAGMA integrity_check').get() as any).integrity_check,'ok');
 } finally {db.close();}
});


test('lock then unlock during a pending search invalidates the old authorization epoch',async()=>{
 const db=openDatabase(':memory:');const cfg=config();account(db,cfg);const s=createSession(db);const gate=deferred<void>(),started=deferred<void>();
 const fetcher:typeof fetch=async()=>{started.resolve();await gate.promise;return Response.json({messages:[{id:'abc'}]})};
 const app=await buildServerApp({config:cfg,db,gmailFetch:fetcher});
 try {const pending=Promise.resolve(app.inject({method:'GET',url:'/api/search?q=test',headers:headers(s)}));await started.promise;lockSessionById(db,s.session.id);unlockSessionById(db,s.session.id);gate.resolve();const response=await pending;
 assert.equal(response.statusCode,401);assert.equal((db.prepare('SELECT count(*) n FROM messages').get() as any).n,0);
 } finally {await app.close();db.close();}
});

test('production configuration rejects non-HTTPS app URL',()=>{
 assert.throws(()=>loadServerConfig({NODE_ENV:'production',APP_URL:'http://synthetic.invalid'}),/HTTPS/);
});

function syntheticProvider(exchange?: GoogleOAuthProvider['exchangeCode']): GoogleOAuthProvider {
 return {exchangeCode:exchange ?? (async()=>({accessToken:'new',refreshToken:'new-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'})),fetchVerifiedIdentity:async()=>({sub:'owner',email:'owner@synthetic.invalid',emailVerified:true}),refreshAccessToken:async()=>{throw Error('unexpected')},revokeToken:async()=>true};
}
function stateFrom(location: string | undefined) {return new URL(location!).searchParams.get('state')!;}

test('OAuth state cannot cross a newer lock and unlock epoch', async()=>{
 const db=openDatabase(':memory:'),cfg=config();const a=account(db,cfg),s=createSession(db),h=headers(s);let exchanges=0;const app=await buildServerApp({config:cfg,db,oauthProvider:syntheticProvider(async()=>{exchanges++;return {accessToken:'new',refreshToken:'new-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'};})});
 const before=db.prepare('SELECT access_token_enc FROM accounts WHERE id=?').get(a.id);
 try {
  for(const [startUrl,callbackUrl] of [['/api/auth/accounts/connect/start','/api/auth/accounts/connect/callback'],[`/api/auth/accounts/${a.id}/reconnect/start`,'/api/auth/accounts/reconnect/callback']]) {
   const start=await app.inject({method:'GET',url:startUrl,headers:h});assert.equal(start.statusCode,302);
   const state=stateFrom(start.headers.location);lockSessionById(db,s.session.id);unlockSessionById(db,s.session.id);
   const cb=await app.inject({method:'GET',url:`${callbackUrl}?code=x&state=${encodeURIComponent(state)}`,headers:h});
   assert.ok(!cb.headers.location?.includes('auth=connected') && !cb.headers.location?.includes('auth=reconnected'));
   assert.equal((db.prepare('SELECT COUNT(*) n FROM accounts').get() as any).n,1);
   assert.deepEqual(db.prepare('SELECT access_token_enc FROM accounts WHERE id=?').get(a.id),before);assert.equal(exchanges,0);
  }
  lockSessionById(db,s.session.id);
  const start=await app.inject({method:'GET',url:'/api/auth/unlock/start',headers:h});const state=stateFrom(start.headers.location);
  lockSessionById(db,s.session.id);
  await app.inject({method:'GET',url:`/api/auth/unlock/callback?code=x&state=${encodeURIComponent(state)}`,headers:h});
  assert.equal((db.prepare('SELECT is_locked FROM sessions WHERE id=?').get(s.session.id) as any).is_locked,1);assert.equal(exchanges,0);
 } finally {await app.close();db.close();}
});

test('logout invalidates pending login before and during callback, but not a fresh owner login',async()=>{
 const db=openDatabase(':memory:'),cfg=config();account(db,cfg);const s=createSession(db),h=headers(s);const gate=deferred<void>(),started=deferred<void>();let gated=false;
 const provider=syntheticProvider(async()=>{if(gated){started.resolve();await gate.promise;}return {accessToken:'new',refreshToken:'new-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'};});
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {
  const start1=await app.inject({method:'GET',url:'/api/auth/google/start'});const state1=stateFrom(start1.headers.location);
  const start2=await app.inject({method:'GET',url:'/api/auth/google/start'});const state2=stateFrom(start2.headers.location);
  gated=true;const pending=Promise.resolve(app.inject({method:'GET',url:`/api/auth/google/callback?code=x&state=${encodeURIComponent(state2)}`}));await started.promise;
  assert.equal((await app.inject({method:'POST',url:'/api/auth/logout',headers:h})).statusCode,204);gate.resolve();await pending;gated=false;
  await app.inject({method:'GET',url:`/api/auth/google/callback?code=x&state=${encodeURIComponent(state1)}`});
  assert.equal((db.prepare('SELECT COUNT(*) n FROM sessions').get() as any).n,0);
  const fresh=await app.inject({method:'GET',url:'/api/auth/google/start'});const cb=await app.inject({method:'GET',url:`/api/auth/google/callback?code=x&state=${encodeURIComponent(stateFrom(fresh.headers.location))}`});
  assert.match(cb.headers.location!,/auth=authenticated/);assert.equal((db.prepare('SELECT COUNT(*) n FROM sessions').get() as any).n,1);
 } finally {await app.close();db.close();}
});

test('account removal API prevents delivery of a pending Gmail response',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();
 db.prepare('INSERT INTO messages(account_id,id,thread_id,internal_date,synced_at) VALUES(?,?,?,?,?)').run(a.id,'abc','abc','2024-01-01','2024-01-01');
 const gmailFetch:typeof fetch=async()=>{started.resolve();await gate.promise;return Response.json({id:'abc',payload:{mimeType:'text/plain',body:{data:Buffer.from('synthetic-private-marker').toString('base64url')}}});};
 const app=await buildServerApp({config:cfg,db,gmailFetch,oauthProvider:syntheticProvider()});
 try {const pending=Promise.resolve(app.inject({method:'GET',url:`/api/messages/${a.id}/abc`,headers:h}));await started.promise;
  assert.equal((await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h})).statusCode,204);gate.resolve();const result=await pending;
  assert.notEqual(result.statusCode,200);assert.doesNotMatch(result.body,/synthetic-private-marker/);assert.equal(db.prepare('SELECT 1 FROM accounts WHERE id=?').get(a.id),undefined);
 } finally {await app.close();db.close();}
});

test('account removal prevents pending sync from writing Gmail metadata or sync errors',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();
 const gmailFetch:typeof fetch=async()=>{started.resolve();await gate.promise;return Response.json({historyId:'1'});};
 const app=await buildServerApp({config:cfg,db,gmailFetch,oauthProvider:syntheticProvider()});
 try {const pending=Promise.resolve(app.inject({method:'POST',url:'/api/sync',headers:h,payload:{accountId:a.id}}));await started.promise;
  assert.equal((await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h})).statusCode,204);gate.resolve();const result=await pending;
  assert.notEqual(result.statusCode,200);assert.equal((db.prepare('SELECT COUNT(*) n FROM messages WHERE account_id=?').get(a.id) as any).n,0);assert.equal((db.prepare('SELECT COUNT(*) n FROM sync_state WHERE account_id=?').get(a.id) as any).n,0);
 } finally {await app.close();db.close();}
});

test('removing an account invalidates older login and connect for that identity only',async()=>{
 for (const intent of ['login','connect'] as const) for (const timing of ['before-callback','during-callback'] as const) {
  const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();
  let gated=timing==='during-callback';let identity='owner@synthetic.invalid';
  const provider=syntheticProvider(async()=>{if(gated){started.resolve();await gate.promise;}return {accessToken:'new',refreshToken:'new-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'};});
  provider.fetchVerifiedIdentity=async()=>({sub:'synthetic',email:identity,emailVerified:true});
  const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
  try {
   const startUrl=intent==='login'?'/api/auth/google/start':'/api/auth/accounts/connect/start';
   const callback=intent==='login'?'/api/auth/google/callback':'/api/auth/accounts/connect/callback';
   const start=await app.inject({method:'GET',url:startUrl,headers:h});const state=stateFrom(start.headers.location);
   let pending:Promise<Awaited<ReturnType<typeof app.inject>>> | undefined;
   if(gated){pending=Promise.resolve(app.inject({method:'GET',url:`${callback}?code=x&state=${encodeURIComponent(state)}`,headers:h}));await started.promise;}
   const removing=Promise.resolve(app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));
   if(pending){
    assert.deepEqual((await app.inject({method:'GET',url:'/api/accounts',headers:h})).json(),[]);
    gate.resolve();await pending;assert.equal((await removing).statusCode,204);
   }else {
    assert.equal((await removing).statusCode,204);
    await app.inject({method:'GET',url:`${callback}?code=x&state=${encodeURIComponent(state)}`,headers:h});
   }
   assert.equal(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('owner@synthetic.invalid'),undefined,`${intent} ${timing}`);
   gated=false;
   // A new intent after removal is allowed to reconnect the owner.
   const fresh=await app.inject({method:'GET',url:'/api/auth/google/start'});
   const freshResult=await app.inject({method:'GET',url:`/api/auth/google/callback?code=x&state=${encodeURIComponent(stateFrom(fresh.headers.location))}`});
   assert.match(freshResult.headers.location!,/auth=authenticated/);
   assert.ok(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('owner@synthetic.invalid'));
   // The old session remains usable; a different identity can be connected.
   identity='other@synthetic.invalid';
   const connect=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
   const result=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(connect.headers.location))}`,headers:h});
   assert.match(result.headers.location!,/auth=account_connected/);assert.ok(db.prepare('SELECT 1 FROM accounts WHERE email=?').get(identity));
  } finally {await app.close();db.close();}
 }
});

test('removing one account does not invalidate an older connect for a different identity',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s);
 const provider=syntheticProvider();provider.fetchVerifiedIdentity=async()=>({sub:'other',email:'other@synthetic.invalid',emailVerified:true});
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const start=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
  assert.equal((await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h})).statusCode,204);
  const cb=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h});
  assert.match(cb.headers.location!,/auth=account_connected/);assert.ok(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('other@synthetic.invalid'));
 } finally {await app.close();db.close();}
});

test('login materializes inactivity and expiry crossed during OAuth before accepting a fresh login',async()=>{
 for(const boundary of ['inactivity','expiry'] as const){
  const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),gate=deferred<void>(),started=deferred<void>();let gated=true;
  const provider=syntheticProvider(async()=>{if(gated){started.resolve();await gate.promise;}return {accessToken:'new',refreshToken:'new-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'};});
  const app=await buildServerApp({config:cfg,db,oauthProvider:provider});const before=db.prepare('SELECT access_token_enc FROM accounts WHERE id=?').get(a.id);
  try {const start=await app.inject({method:'GET',url:'/api/auth/google/start'});
   const pending=Promise.resolve(app.inject({method:'GET',url:`/api/auth/google/callback?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`}));await started.promise;
   if(boundary==='inactivity') db.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').run(new Date(Date.now()-16*60_000).toISOString(),s.session.id);
   else db.prepare('UPDATE sessions SET expires_at=? WHERE id=?').run(new Date(Date.now()-60_000).toISOString(),s.session.id);
   gate.resolve();const result=await pending;assert.notEqual(result.headers.location,'/?auth=authenticated');
   assert.deepEqual(db.prepare('SELECT access_token_enc FROM accounts WHERE id=?').get(a.id),before);
   const row=db.prepare('SELECT is_locked FROM sessions WHERE id=?').get(s.session.id) as {is_locked:number}|undefined;
   if(boundary==='inactivity') assert.equal(row?.is_locked,1);else assert.equal(row,undefined);
   gated=false;const fresh=await app.inject({method:'GET',url:'/api/auth/google/start'});
   const cb=await app.inject({method:'GET',url:`/api/auth/google/callback?code=x&state=${encodeURIComponent(stateFrom(fresh.headers.location))}`});assert.equal(cb.headers.location,'/?auth=authenticated');
  } finally {await app.close();db.close();}
 }
});

test('lock during best-effort revocation cannot leave the revoked account stored',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();
 const provider=syntheticProvider();provider.revokeToken=async()=>{started.resolve();await gate.promise;return true;};
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const pending=Promise.resolve(app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));await started.promise;
  assert.equal(db.prepare('SELECT 1 FROM accounts WHERE id=?').get(a.id),undefined);
  lockSessionById(db,s.session.id);gate.resolve();const result=await pending;
  assert.equal(result.statusCode,423);assert.equal(result.json().error.code,'account_removal_confirmed');assert.equal(db.prepare('SELECT 1 FROM accounts WHERE id=?').get(a.id),undefined);
 } finally {await app.close();db.close();}
});


test('migration 005 upgrades old states safely and rolls back if migration fails',()=>{
 for(const fail of [false,true]) {
  const db=new Database(':memory:');
  try {
   db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
   for(const migration of MIGRATIONS.filter(m=>m.version<=4)) db.transaction(()=>{db.exec(migration.up);db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(migration.version,migration.name,'2025-01-01');})();
   const insert=db.prepare('INSERT INTO oauth_states(state_hash,intent,code_verifier,redirect_uri,created_at,expires_at) VALUES(?,?,?,?,?,?)');
   for(const intent of ['login','connect_account','unlock']) insert.run(intent,intent,'v','https://synthetic.invalid','2025-01-01','2099-01-01');
   if(fail) db.exec('CREATE TABLE account_removal_epoch(id INTEGER)');
   if(fail){
    assert.throws(()=>runMigrations(db));
    assert.equal((db.prepare('SELECT COUNT(*) n FROM oauth_states').get() as any).n,3);
    assert.equal(db.prepare('SELECT 1 FROM schema_migrations WHERE version=5').get(),undefined);
    assert.equal((db.pragma('table_info(oauth_states)') as Array<{name:string}>).some(c=>c.name==='removal_epoch'),false);
   }else{
    runMigrations(db);assert.deepEqual(db.prepare('SELECT intent FROM oauth_states').all(),[{intent:'unlock'}]);
    assert.ok(db.prepare('SELECT 1 FROM schema_migrations WHERE version=5').get());
   }
  } finally {db.close();}
 }
});

test('delete confirms commit across a lock, rejects pre-commit locks, and retries without duplicate revocation',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();let revokes=0;
 const provider=syntheticProvider();provider.revokeToken=async()=>{revokes++;started.resolve();await gate.promise;return true;};
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {
  lockSessionById(db,s.session.id);
  const rejected=await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h});
  assert.equal(rejected.statusCode,423);assert.equal(rejected.json().error.code,'session_locked');assert.ok(db.prepare('SELECT 1 FROM accounts WHERE id=?').get(a.id));assert.equal(revokes,0);
  unlockSessionById(db,s.session.id);
  const pending=Promise.resolve(app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));await started.promise;
  lockSessionById(db,s.session.id);gate.resolve();const committed=await pending;
  assert.equal(committed.statusCode,423);assert.equal(committed.json().error.code,'account_removal_confirmed');
  assert.doesNotMatch(committed.body,/owner@|synthetic|access|refresh/);assert.equal(db.prepare('SELECT 1 FROM accounts WHERE id=?').get(a.id),undefined);
  unlockSessionById(db,s.session.id);
  const retry=await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h});assert.equal(retry.statusCode,204);assert.equal(revokes,1);
  assert.deepEqual((await app.inject({method:'GET',url:'/api/accounts',headers:h})).json(),[]);
 } finally {await app.close();db.close();}
});

test('account removal frontend reconciliation uses API recovery once and never removes unconfirmed state',async()=>{
 const api=await import('../../src/lib/api');const {executeAccountRemoval}=await import('../../src/lib/accountRemoval');
 const previousFetch=globalThis.fetch;let recoveries=0,reads=0,deletes=0;let status=423,code='account_removal_confirmed';
 api.setSessionFailureHandler(()=>{recoveries++;});
 globalThis.fetch=async()=>{deletes++;return status===204 ? new Response(null,{status:204}) : Response.json({error:{code,message:'Session is locked or expired.'}},{status});};
 const ops={remove:api.deleteAccount,list:async()=>{reads++;return [{id:'account'}];}};
 try {
  let accounts=['account','other'];const apply=(outcome:string)=>{if(outcome==='removed') accounts=accounts.filter(id=>id!=='account');};
  apply(await executeAccountRemoval('account',ops));assert.deepEqual(accounts,['other']);assert.equal(recoveries,1);assert.equal(reads,0);assert.equal(deletes,1);
  accounts=['account','other'];code='session_locked';apply(await executeAccountRemoval('account',ops));
  assert.deepEqual(accounts,['account','other']);assert.equal(recoveries,2);assert.equal(reads,0);assert.equal(deletes,2);
  status=204;apply(await executeAccountRemoval('account',ops));assert.deepEqual(accounts,['other']);assert.equal(recoveries,2);assert.equal(deletes,3);
  const ambiguous={remove:async()=>{throw {status:0};},list:async()=>[{id:'other'}]};assert.equal(await executeAccountRemoval('account',ambiguous),'removed');
  assert.equal(await executeAccountRemoval('account',{remove:ambiguous.remove,list:async()=>[{id:'account'}]}),'unconfirmed');
  assert.equal(await executeAccountRemoval('account',{remove:ambiguous.remove,list:async()=>{throw Error('offline');}}),'unconfirmed');
 } finally {globalThis.fetch=previousFetch;api.setSessionFailureHandler(null);}
});

test('verified owner can unlock without an owner mailbox and reconnect it only through connect',async()=>{
 for(const keepOther of [false,true]) {
  const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s);let identity='owner@synthetic.invalid';
  if(keepOther) upsertConnectedAccount(db,cfg.encryptionKey,{email:'other@synthetic.invalid',accessToken:'a',refreshToken:'r',expiresInSeconds:3600,scopes:GMAIL_OAUTH_SCOPES});
  const provider=syntheticProvider();provider.fetchVerifiedIdentity=async()=>({sub:'synthetic',email:identity,emailVerified:true});
  const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
  try {
   assert.equal((await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h})).statusCode,204);lockSessionById(db,s.session.id);
   const start=await app.inject({method:'GET',url:'/api/auth/unlock/start',headers:h});assert.equal(start.statusCode,302);
   const url=new URL(start.headers.location!);assert.doesNotMatch(url.searchParams.get('scope')!,/gmail/);assert.equal(url.searchParams.get('access_type'),null);
   identity='stranger@synthetic.invalid';const bad=await app.inject({method:'GET',url:`/api/auth/unlock/callback?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h});
   assert.equal(bad.statusCode,403);assert.equal((db.prepare('SELECT is_locked FROM sessions WHERE id=?').get(s.session.id) as any).is_locked,1);
   identity='owner@synthetic.invalid';const second=await app.inject({method:'GET',url:'/api/auth/unlock/start',headers:h});const state=stateFrom(second.headers.location);
   const good=await app.inject({method:'GET',url:`/api/auth/unlock/callback?code=x&state=${encodeURIComponent(state)}`,headers:h});assert.equal(good.headers.location,'/?auth=unlocked');
   assert.equal((db.prepare('SELECT count(*) n FROM accounts').get() as any).n,keepOther?1:0);
   const replay=await app.inject({method:'GET',url:`/api/auth/unlock/callback?code=x&state=${encodeURIComponent(state)}`,headers:h});assert.equal(replay.statusCode,400);
   const connect=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
   const cb=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(connect.headers.location))}`,headers:h});
   assert.equal(cb.headers.location,'/?auth=account_connected');assert.ok(db.prepare('SELECT 1 FROM accounts WHERE email=?').get(identity));
  } finally {await app.close();db.close();}
 }
});

test('session inactivity and absolute expiry comparisons are inclusive at exact deadlines',()=>{
 const now=new Date('2025-03-01T12:00:00.000Z');
 for(const kind of ['inactivity','expiry'] as const) for(const delta of [-1,0,1]) {
  const db=openDatabase(':memory:');
  try {
   const s=createSession(db,{now:new Date(now.getTime()-60_000)});
   const deadline=new Date(now.getTime()+delta);
   if(kind==='inactivity') db.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').run(new Date(deadline.getTime()-15*60_000).toISOString(),s.session.id);
   else db.prepare('UPDATE sessions SET expires_at=? WHERE id=?').run(deadline.toISOString(),s.session.id);
   materializeSessionDeadlines(db,now);
   const row=db.prepare('SELECT is_locked,auth_version FROM sessions WHERE id=?').get(s.session.id) as {is_locked:number;auth_version:number}|undefined;
   if(kind==='expiry') {if(delta<=0)assert.equal(row,undefined);else assert.equal(row?.is_locked,0);}
   else {assert.equal(row?.is_locked,delta<=0?1:0);assert.equal(row?.auth_version,delta<=0?1:0);}
   const valid=getValidSession(db,s.rawSessionToken,{now,touchActivity:false});
   if(kind==='expiry' && delta<=0)assert.equal(valid,null);else assert.equal(valid?.isLocked,kind==='inactivity' && delta<=0);
  } finally {db.close();}
 }
});

test('ambiguous deletion remains unconfirmed while a late server operation can still commit',async()=>{
 const {executeAccountRemoval}=await import('../../src/lib/accountRemoval');
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),allowCommit=deferred<void>(),started=deferred<void>();let revokes=0;
 const provider=syntheticProvider();provider.revokeToken=async()=>{revokes++;return true;};const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {
  const serverOperation=(async()=>{started.resolve();await allowCommit.promise;return app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h});})();
  const list=async()=> (await app.inject({method:'GET',url:'/api/accounts',headers:h})).json() as Array<{id:string}>;
  await started.promise;
  // Client loses the response while the actual server operation is still pending.
  const outcome=await executeAccountRemoval(a.id,{remove:async()=>{throw {status:0,code:'network_error'};},list});
  assert.equal(outcome,'unconfirmed');assert.ok((await list()).some(v=>v.id===a.id));assert.equal(revokes,0);
  allowCommit.resolve();assert.equal((await serverOperation).statusCode,204);assert.equal(revokes,1);
  const retry=await executeAccountRemoval(a.id,{remove:async(id)=>{const r=await app.inject({method:'DELETE',url:`/api/accounts/${id}`,headers:h});if(r.statusCode!==204)throw Error('unexpected');},list});
  assert.equal(retry,'removed');assert.equal(revokes,1);assert.equal((await list()).some(v=>v.id===a.id),false);
  assert.equal(await executeAccountRemoval(a.id,{remove:async()=>{throw {status:403,code:'invalid_csrf_token'};},list:async()=>{throw Error('must not list');}}),'not_removed');
 } finally {allowCommit.resolve();await app.close();db.close();}
});

test('a list can finish before a late DELETE commits and the lost response is reconciled afterward',async()=>{
 const {executeAccountRemoval}=await import('../../src/lib/accountRemoval');
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();let revokes=0;
 const provider=syntheticProvider();provider.revokeToken=async()=>{revokes++;return true;};const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {
  let completed=false;
  const list=async()=> (await app.inject({method:'GET',url:'/api/accounts',headers:h})).json() as Array<{id:string}>;
  const outcome=executeAccountRemoval(a.id,{remove:async()=>{started.resolve();await gate.promise;await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h});throw {status:0,code:'network_error'};},list}).then(value=>{completed=true;return value;});
  await started.promise;assert.ok((await list()).some(v=>v.id===a.id));assert.equal(completed,false);assert.equal(revokes,0);
  gate.resolve();assert.equal(await outcome,'removed');assert.equal(revokes,1);
  assert.equal((await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h})).statusCode,204);assert.equal(revokes,1);
 } finally {gate.resolve();await app.close();db.close();}
});

test('all new account-creating callbacks are gated until revocation finishes',async()=>{
 for(const terminal of ['success','false','throw'] as const) for(const intent of ['login','connect'] as const) {
  const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();let revokeCount=0,exchangeCount=0;
  const provider=syntheticProvider(async({code})=>{exchangeCount++;return {accessToken:'new',refreshToken:'new-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:code};});
  provider.fetchVerifiedIdentity=async(_access,idToken)=>({sub:'synthetic',email:idToken==='other'?'other@synthetic.invalid':'owner@synthetic.invalid',emailVerified:true});
  provider.revokeToken=async()=>{revokeCount++;started.resolve();await gate.promise;if(terminal==='throw')throw Error('synthetic failure');return terminal==='success';};
  const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
  try {
   const removal=Promise.resolve(app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));await started.promise;
   assert.equal((await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h})).statusCode,204);assert.equal(revokeCount,1);
   const startUrl=intent==='login'?'/api/auth/google/start':'/api/auth/accounts/connect/start';const callback=intent==='login'?'/api/auth/google/callback':'/api/auth/accounts/connect/callback';
   const start=await app.inject({method:'GET',url:startUrl,headers:h});const same=await app.inject({method:'GET',url:`${callback}?code=owner&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h});
   assert.equal(same.statusCode,409);assert.equal(same.json().error.code,'account_revocation_pending');assert.equal(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('owner@synthetic.invalid'),undefined);
   const otherStart=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
   const other=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=other&state=${encodeURIComponent(stateFrom(otherStart.headers.location))}`,headers:h});
   assert.equal(other.statusCode,409);assert.equal(other.json().error.code,'account_revocation_pending');assert.equal(exchangeCount,0);
   gate.resolve();assert.equal((await removal).statusCode,204);
   const otherRetryStart=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
   const otherRetry=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=other&state=${encodeURIComponent(stateFrom(otherRetryStart.headers.location))}`,headers:h});
   assert.equal(otherRetry.headers.location,'/?auth=account_connected');
   const fresh=await app.inject({method:'GET',url:startUrl,headers:h});const after=await app.inject({method:'GET',url:`${callback}?code=owner&state=${encodeURIComponent(stateFrom(fresh.headers.location))}`,headers:h});
   assert.equal(after.headers.location,intent==='login'?'/?auth=authenticated':'/?auth=account_connected');assert.ok(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('owner@synthetic.invalid'));
  } finally {gate.resolve();await app.close();db.close();}
 }
});

test('an older callback cannot recreate an account after removal even after revocation finishes',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),exchangeGate=deferred<void>(),exchangeStarted=deferred<void>();
 const provider=syntheticProvider(async()=>{exchangeStarted.resolve();await exchangeGate.promise;return {accessToken:'new',refreshToken:'new-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'};});
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const start=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
  const callback=Promise.resolve(app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h}));await exchangeStarted.promise;
  const removal=Promise.resolve(app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));
  const listing=await app.inject({method:'GET',url:'/api/accounts',headers:h});assert.deepEqual(listing.json(),[]);
  exchangeGate.resolve();const result=await callback;assert.equal((await removal).statusCode,204);
  assert.notEqual(result.headers.location,'/?auth=account_connected');assert.equal(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('owner@synthetic.invalid'),undefined);
 } finally {exchangeGate.resolve();await app.close();db.close();}
});

test('a replacement server has no permanent revocation block after a simulated process loss',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),gate=deferred<void>(),started=deferred<void>();
 const provider=syntheticProvider();provider.revokeToken=async()=>{started.resolve();await gate.promise;return false;};
 const oldApp=await buildServerApp({config:cfg,db,oauthProvider:provider});let replacement:Awaited<ReturnType<typeof buildServerApp>> | undefined;
 try {
  const removal=Promise.resolve(oldApp.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));await started.promise;
  // A new app instance models a restarted single-process server: no local work
  // survives the old process, while SQLite retains the committed removal.
  replacement=await buildServerApp({config:cfg,db,oauthProvider:syntheticProvider()});
  const start=await replacement.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
  const cb=await replacement.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h});
  assert.equal(cb.headers.location,'/?auth=account_connected');
  gate.resolve();await removal;
 } finally {gate.resolve();if(replacement)await replacement.close();await oldApp.close();db.close();}
});

test('revocation waits for admitted identity verification; removed-identity credentials never persist',async()=>{
 for(const intent of ['login','connect'] as const){
  const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),identityStarted=deferred<void>(),identityGate=deferred<void>(),revokeStarted=deferred<void>(),revokeGate=deferred<void>();let revokes=0,exchanges=0;
  const provider=syntheticProvider(async()=>{exchanges++;return {accessToken:'synthetic-new',refreshToken:'synthetic-refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'};});
  provider.fetchVerifiedIdentity=async()=>{identityStarted.resolve();await identityGate.promise;return {sub:'owner',email:'owner@synthetic.invalid',emailVerified:true};};
  provider.revokeToken=async()=>{revokes++;revokeStarted.resolve();await revokeGate.promise;return true;};
  const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
  try {
   const startUrl=intent==='login'?'/api/auth/google/start':'/api/auth/accounts/connect/start',cbUrl=intent==='login'?'/api/auth/google/callback':'/api/auth/accounts/connect/callback';
   const start=await app.inject({method:'GET',url:startUrl,headers:h});
   const callback=Promise.resolve(app.inject({method:'GET',url:`${cbUrl}?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h}));await identityStarted.promise;
   const deletion=Promise.resolve(app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));
   assert.deepEqual((await app.inject({method:'GET',url:'/api/accounts',headers:h})).json(),[]);assert.equal(revokes,0);assert.equal(exchanges,1);
   identityGate.resolve();const result=await callback;assert.equal(result.statusCode,409);assert.equal(result.json().error.code,'account_revocation_pending');
   await revokeStarted.promise;assert.equal(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('owner@synthetic.invalid'),undefined);
   revokeGate.resolve();assert.equal((await deletion).statusCode,204);
  } finally {identityGate.resolve();revokeGate.resolve();await app.close();db.close();}
 }
});

test('an unrelated callback admitted before removal completes before revocation starts',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s),identityStarted=deferred<void>(),identityGate=deferred<void>(),revokeStarted=deferred<void>();let revokes=0;
 const provider=syntheticProvider();provider.fetchVerifiedIdentity=async()=>{identityStarted.resolve();await identityGate.promise;return {sub:'other',email:'other@synthetic.invalid',emailVerified:true};};
 provider.revokeToken=async()=>{revokes++;revokeStarted.resolve();return true;};const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const start=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
  const callback=Promise.resolve(app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h}));await identityStarted.promise;
  const deletion=Promise.resolve(app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h}));assert.deepEqual((await app.inject({method:'GET',url:'/api/accounts',headers:h})).json(),[]);assert.equal(revokes,0);
  identityGate.resolve();assert.equal((await callback).headers.location,'/?auth=account_connected');await revokeStarted.promise;assert.equal((await deletion).statusCode,204);
  assert.ok(db.prepare('SELECT 1 FROM accounts WHERE email=?').get('other@synthetic.invalid'));
 } finally {identityGate.resolve();await app.close();db.close();}
});

test('concurrent same-identity account callbacks cannot overwrite the first credential write',async()=>{
 const db=openDatabase(':memory:'),cfg=config(),s=createSession(db),h=headers(s),started=deferred<void>(),gate=deferred<void>();
 const provider=syntheticProvider(async({code})=>({accessToken:`access-${code}`,refreshToken:`refresh-${code}`,expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:code}));
 provider.fetchVerifiedIdentity=async(_access,id)=>{if(id==='second'){started.resolve();await gate.promise;}return {sub:'owner',email:'owner@synthetic.invalid',emailVerified:true};};
 const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
 try {const one=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});const two=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
  const second=Promise.resolve(app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=second&state=${encodeURIComponent(stateFrom(two.headers.location))}`,headers:h}));await started.promise;
  const first=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=first&state=${encodeURIComponent(stateFrom(one.headers.location))}`,headers:h});assert.equal(first.headers.location,'/?auth=account_connected');
  gate.resolve();const late=await second;assert.equal(late.statusCode,409);assert.equal(late.json().error.code,'account_authorization_superseded');
  const row=getAccountByEmail(db,'owner@synthetic.invalid');assert.ok(row);assert.equal(decryptAccountTokens(row,cfg.encryptionKey).accessToken,'access-first');
 } finally {gate.resolve();await app.close();db.close();}
});

test('account callback reservations release on exchange, identity, and account-write failures',async()=>{
 for(const failure of ['exchange','identity','write','database'] as const){
  const db=openDatabase(':memory:'),cfg=config(),a=account(db,cfg),s=createSession(db),h=headers(s);let fail=true,revocations=0;
  const provider=syntheticProvider(async()=>{if(fail && failure==='exchange')throw Error('synthetic exchange failure');return {accessToken:'synthetic',refreshToken:fail && failure==='write'?undefined:'refresh',expiresIn:3600,scope:GMAIL_OAUTH_SCOPES,idToken:'id'};});
  provider.fetchVerifiedIdentity=async()=>{if(fail && failure==='identity')throw Error('synthetic identity failure');return {sub:'other',email:'other@synthetic.invalid',emailVerified:true};};
  provider.revokeToken=async()=>{revocations++;return false;};const app=await buildServerApp({config:cfg,db,oauthProvider:provider});
  if(failure==='database') db.exec("CREATE TRIGGER synthetic_write_failure BEFORE INSERT ON accounts WHEN NEW.email='other@synthetic.invalid' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  try {const start=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});
   const result=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(start.headers.location))}`,headers:h});assert.ok(result.statusCode>=400);
   assert.equal((await app.inject({method:'DELETE',url:`/api/accounts/${a.id}`,headers:h})).statusCode,204);assert.equal(revocations,1);
   fail=false;if(failure==='database') db.exec('DROP TRIGGER synthetic_write_failure');const fresh=await app.inject({method:'GET',url:'/api/auth/accounts/connect/start',headers:h});const success=await app.inject({method:'GET',url:`/api/auth/accounts/connect/callback?code=x&state=${encodeURIComponent(stateFrom(fresh.headers.location))}`,headers:h});assert.equal(success.headers.location,'/?auth=account_connected');
  } finally {await app.close();db.close();}
 }
});
