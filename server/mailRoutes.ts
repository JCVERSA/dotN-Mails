import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { pruneMessageCache, type DatabaseInstance } from './db';
import { getAccountById, listPublicAccounts } from './accountsRepo';
import { GmailApiError, GmailService, type GmailMessage, type GmailPart } from './gmailService';
import { extractVerification } from './extractVerification';
import { assertReadonlyMailScopes, OAuthProviderError } from './googleOAuth';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/);
const params = z.object({ accountId: z.string().uuid(), messageId: id });
const query = z.object({ accountId: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.coerce.number().int().min(0).max(100000).default(0) }).strict();
const syncBody = z.object({ accountId: z.string().uuid().optional() }).strict();
const stateBody = z.object({ isRead: z.boolean().optional(), isStarred: z.boolean().optional() }).strict().refine(v => v.isRead !== undefined || v.isStarred !== undefined);

function publicGmailError(err: unknown): {code:string; message:string} {
  if (err instanceof OAuthProviderError && err.isInvalidGrant) return {code:'account_session_expired',message:'Authorization expired or was revoked. Reconnect this account.'};
  if (err instanceof GmailApiError) {
    if (err.status === 401) return {code:'gmail_unauthorized',message:'Google authorization is unavailable. Reconnect this account.'};
    if (err.status === 429 || err.status === 403) return {code:'gmail_rate_or_permission',message:'Google denied or rate-limited this request. Try again or reconnect.'};
    if (err.status === 404) return {code:'message_not_found',message:'This message is unavailable or was deleted.'};
  }
  return {code:'gmail_unavailable',message:'Gmail is temporarily unavailable.'};
}

type Guard = (request: FastifyRequest, reply: FastifyReply, mutation?: boolean) => boolean;

function metadata(message: GmailMessage) {
  const headers = message.payload?.headers ?? [];
  const header = (name: string) => headers.find(h => h.name.toLowerCase() === name)?.value?.slice(0, 1000) ?? '';
  const from = header('from');
  const parsed = from.match(/^(.*?)\s*<([^<>]+)>/);
  const labels = Array.isArray(message.labelIds) ? message.labelIds.filter(x => typeof x === 'string').slice(0, 50) : [];
  const date = Number(message.internalDate);
  const internalDate = Number.isFinite(date) && date > 0 && date < 8640000000000000 ? new Date(date).toISOString() : new Date(0).toISOString();
  return { senderName: (parsed?.[1]?.replace(/^"|"$/g, '') || parsed?.[2] || from).slice(0, 500), senderEmail: (parsed?.[2] || from).slice(0, 500), subject: header('subject'), snippet: (message.snippet ?? '').slice(0, 2000), labels, internalDate,
    category: labels.includes('CATEGORY_SOCIAL') ? 'Social' : labels.includes('CATEGORY_PROMOTIONS') ? 'Promotions' : labels.includes('CATEGORY_UPDATES') ? 'Updates' : 'Primary' };
}

function summary(row: any) {
  return { id: row.id, accountId: row.account_id, threadId: row.thread_id, senderName: row.sender_name, senderEmail: row.sender_email, subject: row.subject, snippet: row.snippet, internalDate: row.internal_date, category: row.category, isUnread: !row.is_read, isStarred: !!row.is_starred, isImportant: !!row.is_important, otp: row.otp, authLink: row.auth_link_url ? {label: row.auth_link_label, url: row.auth_link_url} : null, attachmentCount: 0 };
}

export function registerMailRoutes(app: FastifyInstance, db: DatabaseInstance, gmail: GmailService, guard: Guard, authorization: (request:FastifyRequest) => () => void) {
  const inflight = new Map<string, Promise<number>>();
  // Track every account contributing to a pending response, including unified
  // searches, so removal while another account is being fetched fails closed.
  const responseAccounts = new WeakMap<FastifyRequest, Set<string>>();
  const authorizedAccounts = new WeakMap<FastifyRequest, Set<string>>();
  function track(req: FastifyRequest, accountId: string) {
    let accounts = responseAccounts.get(req);
    if (!accounts) { accounts = new Set(); responseAccounts.set(req, accounts); }
    accounts.add(accountId);
  }
  function accountAuthorization(req: FastifyRequest, accountId: string) {
    track(req, accountId);
    const initial = getAccountById(db, accountId);
    if (initial?.status === 'connected' && initial.scope_verified === 1) {
      let accounts = authorizedAccounts.get(req);
      if (!accounts) { accounts = new Set(); authorizedAccounts.set(req, accounts); }
      accounts.add(accountId);
    }
    const sessionAuthorization = authorization(req);
    return () => {
      sessionAuthorization();
      const account = getAccountById(db, accountId);
      if (!account || account.status !== 'connected' || account.scope_verified !== 1) throw new Error('account_unavailable');
      assertReadonlyMailScopes(account.scopes);
    };
  }
  app.addHook('onSend', async (req, reply, payload) => {
    const accounts = responseAccounts.get(req);
    const authorized = authorizedAccounts.get(req);
    if ((accounts && [...accounts].some(accountId => !getAccountById(db, accountId))) ||
        (authorized && [...authorized].some(accountId => { const account = getAccountById(db, accountId); if (!account || account.status !== 'connected' || account.scope_verified !== 1) return true; try { assertReadonlyMailScopes(account.scopes); return false; } catch { return true; } }))) {
      reply.code(409).header('content-type', 'application/json; charset=utf-8');
      return JSON.stringify({error:{code:'account_removed',message:'An account was removed while the request was pending.'}});
    }
    return payload;
  });

  const save = db.prepare(`INSERT INTO messages (account_id,id,thread_id,sender_name,sender_email,subject,snippet,internal_date,labels,category,is_important,synced_at) VALUES (@account,@id,@thread,@name,@email,@subject,@snippet,@date,@labels,@category,@important,@now)
    ON CONFLICT(account_id,id) DO UPDATE SET thread_id=excluded.thread_id,sender_name=excluded.sender_name,sender_email=excluded.sender_email,subject=excluded.subject,snippet=excluded.snippet,internal_date=excluded.internal_date,labels=excluded.labels,category=excluded.category,is_important=excluded.is_important,synced_at=excluded.synced_at`);
  function store(account: string, m: GmailMessage, authorize: () => void) {
    authorize();
    if (!id.safeParse(m.id).success) throw new Error('invalid message');
    const v = metadata(m);
    save.run({account,id:m.id,thread:m.threadId ?? m.id,name:v.senderName,email:v.senderEmail,subject:v.subject,snippet:v.snippet,date:v.internalDate,labels:JSON.stringify(v.labels),category:v.category,important:+v.labels.includes('IMPORTANT'),now:new Date().toISOString()});
  }
  function sync(account: string, authorize: () => void): Promise<number> {
    const old = inflight.get(account); if (old) return old;
    const task = (async () => {
      try {
        const previous = db.prepare('SELECT history_id FROM sync_state WHERE account_id=?').get(account) as {history_id:string|null} | undefined;
        let watermark: string | undefined;
        let count = 0;
        let fallback = !previous?.history_id;
        if (!fallback) {
          try {
            const changed = new Set<string>();
            const deleted = new Set<string>();
            let pageToken: string | undefined;
            for (let pageNo=0; pageNo<5; pageNo++) {
              const page = await gmail.history(account, {startHistoryId:previous!.history_id!, maxResults:100, pageToken}, authorize);
              if (!/^\d{1,32}$/.test(page.historyId ?? '')) throw new Error('Invalid history response');
              watermark = page.historyId;
              for (const h of page.history ?? []) {
                for (const event of [...(h.messagesAdded ?? []), ...(h.labelsAdded ?? []), ...(h.labelsRemoved ?? [])]) {
                  if (!id.safeParse(event.message?.id).success) throw new Error('Invalid history event');
                  changed.add(event.message.id);
                }
                for (const event of h.messagesDeleted ?? []) {
                  if (!id.safeParse(event.message?.id).success) throw new Error('Invalid history event');
                  deleted.add(event.message.id);
                }
              }
              pageToken = page.nextPageToken;
              if (!pageToken) break;
            }
            // Do not advance the cursor past unprocessed pages. An unusually large
            // history is recovered with a new bounded recent-message window.
            if (pageToken || changed.size > 250) { fallback = true; }
            else {
              for (const messageId of changed) {
                if (deleted.has(messageId)) continue;
                try { store(account, await gmail.message(account, messageId, 'metadata', authorize), authorize); count++; }
                catch (err) { if (err instanceof GmailApiError && err.status === 404) deleted.add(messageId); else throw err; }
              }
              authorize();
              const finish = db.transaction(() => {
                const remove = db.prepare('DELETE FROM messages WHERE account_id=? AND id=?');
                for (const messageId of deleted) remove.run(account, messageId);
                db.prepare(`INSERT INTO sync_state(account_id,history_id,last_synced_at,last_error) VALUES(?,?,?,NULL) ON CONFLICT(account_id) DO UPDATE SET history_id=excluded.history_id,last_synced_at=excluded.last_synced_at,last_error=NULL`).run(account,watermark,new Date().toISOString());
              });
              finish();
              // Only prune after a fully successful incremental sync; failed or
              // fallback synchronization must not trigger cache deletion.
              authorize();
              pruneMessageCache(db, account);
              return count;
            }
          } catch (err) {
            if (err instanceof GmailApiError && err.status === 404) fallback = true;
            else throw err;
          }
        }
        // Capture the profile watermark before listing so concurrent changes are
        // picked up by the next history request. Never purge old cache on fallback.
        const profile = await gmail.profile(account, authorize);
        if (!/^\d{1,32}$/.test(profile.historyId ?? '')) throw new Error('Invalid history watermark');
        const page = await gmail.listMessages(account, { maxResults: 50, q:'in:inbox' }, authorize);
        for (const ref of (page.messages ?? []).slice(0, 50)) { const m = await gmail.message(account, ref.id, 'metadata', authorize); store(account, m, authorize); count++; }
        authorize();
        db.prepare(`INSERT INTO sync_state(account_id,history_id,last_synced_at,last_error) VALUES(?,?,?,NULL) ON CONFLICT(account_id) DO UPDATE SET history_id=excluded.history_id,last_synced_at=excluded.last_synced_at,last_error=NULL`).run(account, profile.historyId, new Date().toISOString());
        return count;
      } catch (err) {
        authorize();
        db.prepare(`INSERT INTO sync_state(account_id,last_error) VALUES(?,?) ON CONFLICT(account_id) DO UPDATE SET last_error=excluded.last_error`).run(account, 'Unable to synchronize account.');
        throw err;
      }
    })().finally(() => inflight.delete(account));
    inflight.set(account, task); return task;
  }
  const sql = `SELECT m.*, COALESCE(s.is_read,0) AS is_read, COALESCE(s.is_starred,0) AS is_starred FROM messages m LEFT JOIN message_local_state s ON s.account_id=m.account_id AND s.message_id=m.id`;
  app.get('/api/messages', async (req, reply) => {
    if (!guard(req,reply)) return;
    const q=query.safeParse(req.query); if(!q.success) return reply.code(400).send({error:{code:'invalid_query',message:'Invalid query.'}});
    if(q.data.accountId && !getAccountById(db,q.data.accountId)) return reply.code(404).send({error:{code:'account_not_found',message:'Account not found.'}});
    const rows = db.prepare(`${sql} WHERE EXISTS (SELECT 1 FROM json_each(m.labels) WHERE value='INBOX') ${q.data.accountId ? 'AND m.account_id=?' : ''} ORDER BY m.internal_date DESC,m.account_id,m.id LIMIT ? OFFSET ?`).all(...(q.data.accountId ? [q.data.accountId,q.data.limit+1,q.data.cursor] : [q.data.limit+1,q.data.cursor])) as any[];
    for (const row of rows.slice(0,q.data.limit)) track(req, row.account_id);
    return {messages:rows.slice(0,q.data.limit).map(summary),nextCursor:rows.length>q.data.limit ? String(q.data.cursor+q.data.limit):null};
  });
  const starredQuery = z.object({accountId:z.string().uuid().optional(),limit:z.coerce.number().int().min(1).max(100).default(50),cursor:z.string().max(1024).optional()}).strict();
  const starredCursor = z.object({date:z.iso.datetime(),accountId:z.string().uuid(),id,scope:z.string().uuid().nullable()}).strict();
  app.get('/api/starred', async (req,reply) => {
    if (!guard(req,reply)) return;
    const parsed=starredQuery.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({error:{code:'invalid_query',message:'Invalid query.'}});
    const {accountId,limit,cursor}=parsed.data;
    if (accountId && !getAccountById(db,accountId)) return reply.code(404).send({error:{code:'account_not_found',message:'Account not found.'}});
    let after: z.infer<typeof starredCursor> | undefined;
    if (cursor) {
      try {after=starredCursor.parse(JSON.parse(Buffer.from(cursor,'base64url').toString('utf8')));}
      catch {return reply.code(400).send({error:{code:'invalid_cursor',message:'Invalid cursor.'}});}
      if (after.scope !== (accountId ?? null)) return reply.code(400).send({error:{code:'invalid_cursor',message:'Invalid cursor.'}});
    }
    const args: (string | number)[]=[];
    if (accountId) args.push(accountId);
    if (after) args.push(after.date,after.date,after.accountId,after.accountId,after.id);
    args.push(limit+1);
    const rows=db.prepare(`${sql} WHERE s.is_starred=1 ${accountId ? 'AND m.account_id=?' : ''} ${after ? 'AND (m.internal_date < ? OR (m.internal_date = ? AND (m.account_id > ? OR (m.account_id = ? AND m.id > ?))))' : ''} ORDER BY m.internal_date DESC,m.account_id,m.id LIMIT ?`).all(...args) as any[];
    const selected=rows.slice(0,limit); for (const row of selected) track(req, row.account_id); const last=selected.at(-1);
    const nextCursor=rows.length>limit && last ? Buffer.from(JSON.stringify({date:last.internal_date,accountId:last.account_id,id:last.id,scope:accountId ?? null})).toString('base64url') : null;
    return {messages:selected.map(summary),nextCursor};
  });
  // Gmail-backed search: each account keeps its own Gmail cursor and a bounded
  // buffer of metadata, allowing unified results to be merged chronologically.
  const searchQuery = z.object({ q:z.string().trim().min(1).max(256), accountId:z.string().uuid().optional(), cursor:z.string().max(24000).optional(), limit:z.coerce.number().int().min(1).max(20).default(20) }).strict();
  const searchState = z.object({q:z.string().max(256), accounts:z.array(z.object({id:z.string().uuid(), next:z.string().max(2048).nullable(), started:z.boolean(), pending:z.array(id).max(20)}).strict()).max(8)}).strict();
  app.get('/api/search', async (req,reply) => {
    if(!guard(req,reply)) return;
    const parsed=searchQuery.safeParse(req.query); if(!parsed.success) return reply.code(400).send({error:{code:'invalid_query',message:'Invalid search.'}});
    const {q,accountId,cursor,limit}=parsed.data;
    const available=listPublicAccounts(db).filter(a=>!accountId || a.id===accountId);
    if(accountId && !available.length) return reply.code(404).send({error:{code:'account_not_found',message:'Account not found.'}});
    for (const account of available) track(req, account.id);
    if(available.length>8) return reply.code(400).send({error:{code:'too_many_accounts',message:'Search individual accounts when more than eight accounts are connected.'}});
    let state: z.infer<typeof searchState>;
    if(cursor) {
      try { state=searchState.parse(JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'))); }
      catch {return reply.code(400).send({error:{code:'invalid_cursor',message:'Invalid search cursor.'}});}
      if(state.q!==q || state.accounts.length!==available.length || state.accounts.some((a,i)=>a.id!==available[i].id)) return reply.code(400).send({error:{code:'invalid_cursor',message:'Invalid search cursor.'}});
    } else state={q,accounts:available.map(a=>({id:a.id,next:null,started:false,pending:[]}))};
    const errors:string[]=[];
    for(const account of state.accounts) {
      const authorize = accountAuthorization(req, account.id);
      if(account.pending.length || (account.started && !account.next)) continue;
      try {
        const page=await gmail.listMessages(account.id,{q,maxResults:20,pageToken:account.next ?? undefined},authorize);
        const refs=(page.messages ?? []).slice(0,20); const ids:string[]=[]; const seen=new Set<string>();
        for(const ref of refs) {if (seen.has(ref.id)) continue; seen.add(ref.id); const cached = q === 'in:inbox' && db.prepare('SELECT 1 FROM messages WHERE account_id=? AND id=?').get(account.id,ref.id); if (!cached) {const message=await gmail.message(account.id,ref.id,'metadata',authorize);store(account.id,message,authorize);} ids.push(ref.id);}
        account.pending=ids; account.started=true; account.next=page.nextPageToken ?? null;
      } catch (err) {
        if (account.next && err instanceof GmailApiError && (err.status === 400 || err.status === 404)) {
          return reply.code(409).send({error:{code:'invalid_page_token',message:'The Gmail page expired. Refresh to restart pagination.'}});
        }
        errors.push(account.id);
      }
    }
    const candidates:Array<{account:string; id:string; row:any}>=[];
    for(const account of state.accounts) for(const messageId of account.pending) {
      const authorize = accountAuthorization(req, account.id);
      let row=db.prepare(`${sql} WHERE m.account_id=? AND m.id=?`).get(account.id,messageId);
      if (!row) {
        // A sync may have evicted a buffered search hit between pages. Restore
        // it on demand rather than silently skipping the cursor entry.
        try { store(account.id, await gmail.message(account.id,messageId,'metadata',authorize),authorize); row=db.prepare(`${sql} WHERE m.account_id=? AND m.id=?`).get(account.id,messageId); }
        catch { if (!errors.includes(account.id)) errors.push(account.id); }
      }
      if(row) candidates.push({account:account.id,id:messageId,row});
    }
    candidates.sort((a,b)=>b.row.internal_date.localeCompare(a.row.internal_date)||a.account.localeCompare(b.account)||a.id.localeCompare(b.id));
    const selected=candidates.slice(0,limit);
    for(const item of selected) { const a=state.accounts.find(v=>v.id===item.account)!; a.pending=a.pending.filter(v=>v!==item.id); }
    const more=state.accounts.some(a=>a.pending.length || !a.started || a.next);
    return {messages:selected.map(x=>summary(x.row)),nextCursor:more?Buffer.from(JSON.stringify(state)).toString('base64url'):null,failedAccounts:errors};
  });
  app.post('/api/sync', async (req,reply) => {
    if(!guard(req,reply,true)) return;
    const parsed=syncBody.safeParse(req.body ?? {}); if(!parsed.success) return reply.code(400).send({error:{code:'invalid_body',message:'Invalid request.'}});
    const accounts=parsed.data.accountId ? listPublicAccounts(db).filter(a=>a.id===parsed.data.accountId) : listPublicAccounts(db);
    if(parsed.data.accountId && !accounts.length) return reply.code(404).send({error:{code:'account_not_found',message:'Account not found.'}});
    for (const account of accounts) track(req, account.id);
    const results=[]; for(const account of accounts) { try { results.push({accountId:account.id,ok:true,count:await sync(account.id,accountAuthorization(req, account.id))}); } catch (err) { const reason=publicGmailError(err); results.push({accountId:account.id,ok:false,error:reason.message,code:reason.code}); } }
    return {results,syncedAt:new Date().toISOString()};
  });
  app.get('/api/sync/status', async(req,reply)=>{if(!guard(req,reply)) return; return db.prepare('SELECT account_id AS accountId,last_synced_at AS lastSyncedAt,last_error AS lastError FROM sync_state').all();});
  app.patch('/api/messages/:accountId/:messageId/state', async(req,reply)=>{
    if(!guard(req,reply,true)) return; const p=params.safeParse(req.params); const b=stateBody.safeParse(req.body);
    if(!p.success||!b.success) return reply.code(400).send({error:{code:'invalid_request',message:'Invalid request.'}});
    const {accountId,messageId}=p.data;
    if(!db.prepare('SELECT 1 FROM messages WHERE account_id=? AND id=?').get(accountId,messageId)) return reply.code(404).send({error:{code:'message_not_found',message:'Message not found.'}});
    db.prepare(`INSERT INTO message_local_state(account_id,message_id,is_read,is_starred,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(account_id,message_id) DO UPDATE SET is_read=COALESCE(?,is_read),is_starred=COALESCE(?,is_starred),updated_at=excluded.updated_at`).run(accountId,messageId,+(b.data.isRead ?? false),+(b.data.isStarred ?? false),new Date().toISOString(),b.data.isRead === undefined ? null : +b.data.isRead,b.data.isStarred === undefined ? null : +b.data.isStarred);
    return {ok:true};
  });
  app.get('/api/messages/:accountId/:messageId', async(req,reply)=>{
    if(!guard(req,reply)) return; const p=params.safeParse(req.params); if(!p.success) return reply.code(400).send({error:{code:'invalid_request',message:'Invalid request.'}});
    const {accountId,messageId}=p.data;
    const row=db.prepare(`${sql} WHERE m.account_id=? AND m.id=?`).get(accountId,messageId); if(!row) return reply.code(404).send({error:{code:'message_not_found',message:'Message not found.'}});
    try {
      const authorize=accountAuthorization(req, accountId);
      const message=await gmail.message(accountId,messageId,'full',authorize); const text:string[]=[]; const html:string[]=[]; const attachments:Array<{name:string;size:string;contentType:string}>=[];
      function visit(part:GmailPart,depth=0) { if(depth>12) return; if(part.filename) attachments.push({name:part.filename.slice(0,255),size:`${Math.max(0,part.body?.size ?? 0)} bytes`,contentType:part.mimeType ?? 'application/octet-stream'}); else if(part.mimeType==='text/plain' && part.body?.data) text.push(Buffer.from(part.body.data,'base64url').toString('utf8').slice(0,200000)); else if(part.mimeType==='text/html' && part.body?.data) html.push(Buffer.from(part.body.data,'base64url').toString('utf8').slice(0,200000)); for(const child of (part.parts ?? []).slice(0,100)) visit(child,depth+1); }
      if(message.payload) visit(message.payload);
      const bodyText=text.join('\n\n').slice(0,200000); const hints=extractVerification((row as any).subject,bodyText);
      return {...summary(row),bodyText,bodyHtml:html.join('\n').slice(0,200000) || null,attachments,otp:hints.code?.value ?? null,authLink:hints.link ? {label:'Verification link',url:hints.link.url}:null};
    } catch (err) { const reason=publicGmailError(err); return reply.code(reason.code==='message_not_found' ? 404 : reason.code==='gmail_rate_or_permission' ? 429 : 502).send({error:reason});}
  });
}
