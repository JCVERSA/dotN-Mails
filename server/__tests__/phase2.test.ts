import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GmailService, GmailApiError } from '../gmailService';
import { extractVerification } from '../extractVerification';

test('Gmail transport uses account-specific bearer credentials, GET only, and bounded pagination', async () => {
  const calls: Array<{ url: URL; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: new URL(String(input)), init });
    return new Response(JSON.stringify({ messages: [{ id: 'abc' }], nextPageToken: 'next' }));
  };
  const gmail = new GmailService(async id => `token-${id}`, fetcher);
  const result = await gmail.listMessages('account-a', { maxResults: 10, pageToken: 'p', q: 'from:person@example.com' });
  assert.equal(result.nextPageToken, 'next');
  assert.equal(calls[0].url.hostname, 'gmail.googleapis.com');
  assert.equal(calls[0].url.searchParams.get('q'), 'from:person@example.com');
  assert.equal(calls[0].url.searchParams.get('pageToken'), 'p');
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, 'Bearer token-account-a');
  assert.equal(calls[0].init?.method, 'GET');
  await gmail.message('account-b', 'abc', 'full');
  assert.equal((calls[1].init?.headers as Record<string, string>).Authorization, 'Bearer token-account-b');
  assert.throws(() => gmail.message('account-a', '../profile'));
  assert.throws(() => gmail.listMessages('account-a', { maxResults: 101 }));
});

test('Gmail errors are sanitized and response bodies are bounded', async () => {
  const denied = new GmailService(async () => 'secret-token', async () => new Response('sensitive', { status: 401 }));
  await assert.rejects(() => denied.profile('a'), (e: unknown) => e instanceof GmailApiError && e.code === 'gmail_unauthorized' && !e.message.includes('secret'));
  const large = new GmailService(async () => 'secret', async () => new Response('x'.repeat(5 * 1024 * 1024 + 1)));
  await assert.rejects(() => large.profile('a'), (e: unknown) => e instanceof GmailApiError && e.code === 'gmail_response_too_large');
});

test('verification extraction requires context and does not automatically open links', () => {
  assert.equal(extractVerification('Invoice', 'Order 123456, phone 555-123-4567, date 2026-12-09').code, null);
  const result = extractVerification('Sign-in verification', 'Your security code is 123456.\nVerify your account: https://example.com/verify?token=abc');
  assert.equal(result.code?.value, '123456');
  assert.equal(result.code?.confidence, 'medium');
  assert.equal(result.link?.url, 'https://example.com/verify?token=abc');
  assert.equal(extractVerification('Hello', 'See https://example.com/news').link, null);
});

test('message routes require unlocked session and CSRF; sync isolates accounts and preserves local state', async () => {
  const { openDatabase } = await import('../db');
  const { loadServerConfig } = await import('../config');
  const { upsertConnectedAccount } = await import('../accountsRepo');
  const { createSession, lockSessionById } = await import('../session');
  const { buildServerApp } = await import('../app');
  const config = loadServerConfig({ NODE_ENV:'test', OWNER_GOOGLE_EMAIL:'owner@gmail.com' });
  const db = openDatabase(':memory:');
  const make = (email:string, accessToken:string) => upsertConnectedAccount(db, config.encryptionKey, {email,accessToken,refreshToken:'refresh',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  const a=make('one@gmail.com','token-a'); const b=make('two@gmail.com','token-b');
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input)); const auth = (init?.headers as Record<string,string>).Authorization;
    if(auth==='Bearer token-b') return new Response('{}',{status:503});
    if(url.pathname.endsWith('/profile')) return Response.json({emailAddress:'one@gmail.com',historyId:'123'});
    if(url.pathname.endsWith('/messages')) return Response.json({messages:[{id:'abc'},{id:'abc'}]});
    return Response.json({id:'abc',threadId:'abc',labelIds:['INBOX'],internalDate:'1700000000000',snippet:'Hello',payload:{headers:[{name:'From',value:'Test <test@example.com>'},{name:'Subject',value:'Security code'}],mimeType:'text/plain',body:{data:Buffer.from('Your security code is 123456').toString('base64url')}}});
  };
  const app = await buildServerApp({config,db,gmailFetch:fetcher});
  const sess=createSession(db); const headers={cookie:`dotv_session=${sess.rawSessionToken}`,'x-csrf-token':sess.rawCsrfToken};
  try {
    assert.equal((await app.inject({method:'GET',url:'/api/messages'})).statusCode,401);
    assert.equal((await app.inject({method:'POST',url:'/api/sync',headers:{cookie:headers.cookie},payload:{}})).statusCode,403);
    const sync=await app.inject({method:'POST',url:'/api/sync',headers,payload:{}}); assert.equal(sync.statusCode,200);
    assert.deepEqual(sync.json().results.map((x:any)=>x.ok),[true,false]);
    const list=await app.inject({method:'GET',url:'/api/messages?limit=1',headers}); assert.equal(list.json().messages.length,1);
    assert.equal(list.json().messages[0].accountId,a.id);
    const bad=await app.inject({method:'GET',url:`/api/messages/${b.id}/abc`,headers}); assert.equal(bad.statusCode,404);
    const state=await app.inject({method:'PATCH',url:`/api/messages/${a.id}/abc/state`,headers,payload:{isRead:true,isStarred:true}}); assert.equal(state.statusCode,200);
    const starred = (await app.inject({method:'GET',url:'/api/starred',headers})).json(); assert.equal(starred.messages.length,1); assert.equal(starred.messages[0].accountId,a.id);
    const scopedStarred = (await app.inject({method:'GET',url:`/api/starred?accountId=${b.id}`,headers})).json(); assert.equal(scopedStarred.messages.length,0);
    await app.inject({method:'POST',url:'/api/sync',headers,payload:{accountId:a.id}});
    const saved=(await app.inject({method:'GET',url:'/api/messages',headers})).json().messages[0]; assert.equal(saved.isUnread,false); assert.equal(saved.isStarred,true);
    const detail=await app.inject({method:'GET',url:`/api/messages/${a.id}/abc`,headers}); assert.equal(detail.json().otp,'123456');
    lockSessionById(db,sess.session.id,'Locked'); assert.equal((await app.inject({method:'GET',url:'/api/messages',headers})).statusCode,423);
  } finally { await app.close(); db.close(); }
});

test('real sessions do not remap or hydrate mock messages', async () => {
  // Guard the integration boundary until component-level browser tests are available.
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../../src/App.tsx', import.meta.url), 'utf8');
  const source = await readFile(new URL('../../src/lib/dataSource.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /INITIAL_EMAILS|readStorage\('dotv_emails'|m\.accountId === 'a[123]'/);
  assert.match(app, /useState<EmailMessage\[\]>\(\[\]\)/);
  assert.match(source, /import\.meta\.env\.DEV && import\.meta\.env\.VITE_DEMO_MODE === 'true'/);
});

test('HTML email sanitization strips scripts, unsafe URLs, and remote content', async () => {
  const { JSDOM } = await import('jsdom');
  const { sanitizeEmailHtml, isolatedEmailDocument } = await import('../../src/lib/sanitizeEmail');
  const dom = new JSDOM('');
  const clean = sanitizeEmailHtml('<script>alert(1)</script><img src="https://evil.test/pixel"><a href="javascript:alert(1)" onclick="alert(2)">hello</a><svg onload="alert(1)"></svg><form action="https://evil.test"><input></form><p style="background:url(https://evil.test)">safe</p>', dom.window as unknown as Window);
  assert.doesNotMatch(clean, /script|onload|onclick|javascript:|evil\.test|<img|<form|style=/i);
  assert.match(clean, /hello/);
  assert.match(isolatedEmailDocument(clean), /default-src 'none'/);
  dom.window.close();
});

test('incremental history uses cursor, handles failures without advancing and falls back on expiry', async () => {
  const { openDatabase } = await import('../db');
  const { loadServerConfig } = await import('../config');
  const { upsertConnectedAccount } = await import('../accountsRepo');
  const { createSession } = await import('../session');
  const { buildServerApp } = await import('../app');
  const config = loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'}); const db = openDatabase(':memory:');
  const account = upsertConnectedAccount(db, config.encryptionKey, {email:'one@gmail.com',accessToken:'a',refreshToken:'r',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  let mode: 'initial'|'history'|'failure'|'expired' = 'initial'; const paths: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = new URL(String(input)); paths.push(url.pathname + url.search);
    if(url.pathname.endsWith('/profile')) return Response.json({historyId: mode==='expired'?'300':'100'});
    if(url.pathname.endsWith('/history')) {
      if(mode==='failure') return new Response('{}',{status:503});
      if(mode==='expired') return new Response('{}',{status:404});
      return Response.json({historyId:'200',history:[{messagesAdded:[{message:{id:'new'}}]}]});
    }
    if(url.pathname.endsWith('/messages')) return Response.json({messages:[{id:'old'}]});
    const id=url.pathname.split('/').pop(); return Response.json({id,threadId:id,internalDate:'1700000000000',payload:{headers:[]}});
  };
  const app=await buildServerApp({config,db,gmailFetch:fetcher}); const sess=createSession(db); const headers={cookie:`dotv_session=${sess.rawSessionToken}`,'x-csrf-token':sess.rawCsrfToken};
  const sync=()=>app.inject({method:'POST',url:'/api/sync',headers,payload:{accountId:account.id}});
  const cursor=()=> (db.prepare('SELECT history_id FROM sync_state WHERE account_id=?').get(account.id) as any).history_id;
  try {
    await sync(); assert.equal(cursor(),'100'); mode='history'; paths.length=0; await sync(); assert.equal(cursor(),'200'); assert(paths.some(p=>p.includes('startHistoryId=100'))); assert(!paths.some(p=>p.endsWith('/profile')));
    mode='failure'; assert.equal((await sync()).json().results[0].ok,false); assert.equal(cursor(),'200');
    mode='expired'; assert.equal((await sync()).json().results[0].ok,true); assert.equal(cursor(),'300');
    assert.equal((db.prepare('SELECT count(*) AS count FROM messages WHERE account_id=?').get(account.id) as any).count,2);
  } finally { await app.close(); db.close(); }
});

test('Gmail-backed unified and account search keeps pagination and identities isolated', async () => {
  const { openDatabase } = await import('../db'); const { loadServerConfig } = await import('../config');
  const { upsertConnectedAccount } = await import('../accountsRepo'); const { createSession } = await import('../session'); const { buildServerApp } = await import('../app');
  const db=openDatabase(':memory:'); const config=loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'});
  const make=(email:string,token:string)=>upsertConnectedAccount(db,config.encryptionKey,{email,accessToken:token,refreshToken:'r',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  const a=make('a@gmail.com','a'); const b=make('b@gmail.com','b'); const calls:string[]=[];
  const fetcher: typeof fetch=async(input,init)=>{
    const url=new URL(String(input)); const token=(init?.headers as Record<string,string>).Authorization.endsWith(' a')?'a':'b';
    calls.push(`${token}:${url.pathname}${url.search}`);
    if(url.pathname.endsWith('/messages')) return Response.json({messages:[{id:`${token}1`},{id:`${token}2`}]});
    const id=url.pathname.split('/').pop()!; const date=id==='a1'?'1800000000000':id==='b1'?'1700000000000':id==='a2'?'1600000000000':'1500000000000';
    return Response.json({id,threadId:id,internalDate:date,labelIds:['INBOX'],payload:{headers:[{name:'Subject',value:'Match'}]}});
  };
  const app=await buildServerApp({config,db,gmailFetch:fetcher}); const sess=createSession(db); const headers={cookie:`dotv_session=${sess.rawSessionToken}`};
  try {
    assert.equal((await app.inject({method:'GET',url:'/api/search?q=subject:match'})).statusCode,401);
    const first=await app.inject({method:'GET',url:'/api/search?q=subject%3Amatch&limit=2',headers}); assert.equal(first.statusCode,200);
    assert.deepEqual(first.json().messages.map((m:any)=>m.id),['a1','b1']); assert(first.json().nextCursor);
    const second=await app.inject({method:'GET',url:`/api/search?q=subject%3Amatch&limit=2&cursor=${encodeURIComponent(first.json().nextCursor)}`,headers});
    assert.deepEqual(second.json().messages.map((m:any)=>m.id),['a2','b2']); assert.equal(second.json().nextCursor,null);
    const scoped=await app.inject({method:'GET',url:`/api/search?q=hello&accountId=${a.id}`,headers}); assert(scoped.json().messages.every((m:any)=>m.accountId===a.id));
    assert(calls.some(x=>x.includes('q=subject%3Amatch'))); assert(a.id!==b.id);
    assert.equal((await app.inject({method:'GET',url:`/api/search?q=different&cursor=${first.json().nextCursor}`,headers})).statusCode,400);
  } finally {await app.close();db.close();}
});

test('inbox pagination uses account-specific Gmail page tokens and rejects expired cursors', async () => {
  const { openDatabase } = await import('../db'); const { loadServerConfig } = await import('../config');
  const { upsertConnectedAccount } = await import('../accountsRepo'); const { createSession } = await import('../session'); const { buildServerApp } = await import('../app');
  const db=openDatabase(':memory:'); const config=loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'});
  const make=(email:string,token:string)=>upsertConnectedAccount(db,config.encryptionKey,{email,accessToken:token,refreshToken:'r',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  const a=make('a@gmail.com','a'); const b=make('b@gmail.com','b'); const calls:string[]=[]; let expire=false;
  const fetcher: typeof fetch=async(input,init)=>{
    const url=new URL(String(input)); const account=(init?.headers as Record<string,string>).Authorization.endsWith(' a')?'a':'b';
    const token=url.searchParams.get('pageToken'); calls.push(`${account}:${token ?? 'first'}`);
    if(url.pathname.endsWith('/messages')) {
      assert.equal(url.searchParams.get('q'),'in:inbox');
      if(token && expire) return new Response('{}',{status:400});
      if(token) { assert.equal(token,`${account}-next`); return Response.json({messages:[{id:`${account}old`}]}); }
      return Response.json({messages:[{id:`${account}new`}],nextPageToken:`${account}-next`});
    }
    const messageId=url.pathname.split('/').pop()!; const times:Record<string,string>={anew:'1900000000000',bnew:'1800000000000',aold:'1700000000000',bold:'1600000000000'};
    return Response.json({id:messageId,threadId:messageId,internalDate:times[messageId],labelIds:['INBOX'],payload:{headers:[]}});
  };
  const app=await buildServerApp({config,db,gmailFetch:fetcher}); const sess=createSession(db); const headers={cookie:`dotv_session=${sess.rawSessionToken}`};
  try {
    const first=(await app.inject({method:'GET',url:'/api/search?q=in%3Ainbox&limit=2',headers})).json();
    assert.deepEqual(first.messages.map((m:any)=>m.id),['anew','bnew']);
    const second=(await app.inject({method:'GET',url:`/api/search?q=in%3Ainbox&limit=2&cursor=${encodeURIComponent(first.nextCursor)}`,headers})).json();
    assert.deepEqual(second.messages.map((m:any)=>m.id),['aold','bold']); assert.equal(second.nextCursor,null);
    assert(calls.includes('a:a-next')); assert(calls.includes('b:b-next'));
    const scoped=(await app.inject({method:'GET',url:`/api/search?q=in%3Ainbox&accountId=${a.id}&limit=1`,headers})).json();
    assert.equal(scoped.messages[0].accountId,a.id); expire=true;
    const invalid=await app.inject({method:'GET',url:`/api/search?q=in%3Ainbox&accountId=${a.id}&limit=1&cursor=${encodeURIComponent(scoped.nextCursor)}`,headers});
    assert.equal(invalid.statusCode,409); assert.equal(invalid.json().error.code,'invalid_page_token');
    assert.notEqual(a.id,b.id);
  } finally {await app.close();db.close();}
});

test('starred keyset pages remain stable when an earlier item is unstarred', async () => {
  const { openDatabase } = await import('../db'); const { loadServerConfig } = await import('../config');
  const { upsertConnectedAccount } = await import('../accountsRepo'); const { createSession } = await import('../session'); const { buildServerApp } = await import('../app');
  const db=openDatabase(':memory:'); const config=loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'});
  const a=upsertConnectedAccount(db,config.encryptionKey,{email:'a@gmail.com',accessToken:'a',refreshToken:'r',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  const insert=db.prepare(`INSERT INTO messages(account_id,id,thread_id,internal_date,labels,synced_at) VALUES(?,?,?,?,?,?)`);
  const state=db.prepare(`INSERT INTO message_local_state(account_id,message_id,is_read,is_starred,updated_at) VALUES(?,?,0,1,?)`);
  const now=new Date().toISOString(); for(let n=0;n<105;n++) {const id=`m${String(n).padStart(3,'0')}`; insert.run(a.id,id,id,now,'["INBOX"]',now);state.run(a.id,id,now);}
  const app=await buildServerApp({config,db}); const session=createSession(db); const headers={cookie:`dotv_session=${session.rawSessionToken}`};
  try {
    const first=(await app.inject({method:'GET',url:'/api/starred?limit=100',headers})).json(); assert.equal(first.messages.length,100); assert(first.nextCursor);
    db.prepare('UPDATE message_local_state SET is_starred=0 WHERE account_id=? AND message_id=?').run(a.id,'m000');
    const second=(await app.inject({method:'GET',url:`/api/starred?limit=100&cursor=${first.nextCursor}`,headers})).json();
    assert.deepEqual(second.messages.map((m:any)=>m.id),['m100','m101','m102','m103','m104']); assert.equal(second.nextCursor,null);
  } finally {await app.close();db.close();}
});

test('unified search rejects more than eight accounts without silently omitting any', async () => {
  const { openDatabase }=await import('../db'); const { loadServerConfig }=await import('../config'); const { upsertConnectedAccount }=await import('../accountsRepo'); const { createSession }=await import('../session'); const { buildServerApp }=await import('../app');
  const db=openDatabase(':memory:'); const config=loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'}); let first='';
  for(let n=0;n<9;n++) {const account=upsertConnectedAccount(db,config.encryptionKey,{email:`test${n}@gmail.com`,accessToken:'a',refreshToken:'r',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'}); if(!n) first=account.id;}
  const fetcher:typeof fetch=async()=>Response.json({messages:[]}); const app=await buildServerApp({config,db,gmailFetch:fetcher}); const session=createSession(db); const headers={cookie:`dotv_session=${session.rawSessionToken}`};
  try {
    const unified=await app.inject({method:'GET',url:'/api/search?q=in%3Ainbox',headers}); assert.equal(unified.statusCode,400); assert.equal(unified.json().error.code,'too_many_accounts');
    assert.equal((await app.inject({method:'GET',url:`/api/search?q=in%3Ainbox&accountId=${first}`,headers})).statusCode,200);
  } finally {await app.close();db.close();}
});

test('partial search failure is reported and a cursor retry recovers only the failed account', async () => {
  const { openDatabase }=await import('../db'); const { loadServerConfig }=await import('../config'); const { upsertConnectedAccount }=await import('../accountsRepo'); const { createSession }=await import('../session'); const { buildServerApp }=await import('../app');
  const db=openDatabase(':memory:'); const config=loadServerConfig({NODE_ENV:'test',OWNER_GOOGLE_EMAIL:'owner@gmail.com'});
  const make=(email:string,accessToken:string)=>upsertConnectedAccount(db,config.encryptionKey,{email,accessToken,refreshToken:'r',expiresInSeconds:3600,scopes:'https://www.googleapis.com/auth/gmail.readonly'});
  const a=make('a@gmail.com','a'); const b=make('b@gmail.com','b'); let failed=true;
  const fetcher:typeof fetch=async(input,init)=>{
    const url=new URL(String(input)); const token=(init?.headers as Record<string,string>).Authorization.endsWith(' a')?'a':'b';
    if(token==='b' && failed) return new Response('{}',{status:503});
    if(url.pathname.endsWith('/messages')) return Response.json({messages:[{id:`${token}1`}]});
    return Response.json({id:`${token}1`,threadId:`${token}1`,labelIds:['INBOX'],internalDate:'1700000000000',payload:{headers:[]}});
  };
  const app=await buildServerApp({config,db,gmailFetch:fetcher}); const session=createSession(db); const headers={cookie:`dotv_session=${session.rawSessionToken}`};
  try {
    const first=(await app.inject({method:'GET',url:'/api/search?q=hello',headers})).json(); assert.deepEqual(first.failedAccounts,[b.id]); assert.equal(first.messages[0].accountId,a.id); assert(first.nextCursor);
    failed=false; const retry=(await app.inject({method:'GET',url:`/api/search?q=hello&cursor=${first.nextCursor}`,headers})).json(); assert.deepEqual(retry.failedAccounts,[]); assert.equal(retry.messages[0].accountId,b.id); assert.equal(retry.nextCursor,null);
  } finally {await app.close();db.close();}
});
