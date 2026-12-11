import fs from 'node:fs';
import path from 'node:path';
import type { Writable } from 'node:stream';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { z } from 'zod';
import {
  ACCOUNT_COLORS,
  accountRemovalKey,
  assertOAuthAccountNotRemoved,
  consumeOAuthState,
  createOAuthState,
  decryptAccountTokens,
  getAccountByEmail,
  getAccountById,
  listPublicAccounts,
  markAccountSessionExpired,
  MissingRefreshTokenError,
  type PublicAccount,
  removeAccountCascade,
  TooManyOAuthStatesError,
  updateAccountCredentials,
  updateAccountMetadata,
  upsertConnectedAccount,
} from './accountsRepo';
import type { ServerConfig } from './config';
import type { DatabaseInstance } from './db';
import {
  buildGoogleAuthorizationUrl,
  assertReadonlyMailScopes,
  GMAIL_OAUTH_SCOPES,
  type GoogleOAuthProvider,
  type RefreshTokenResult,
  OAuthProviderError,
  RealGoogleOAuthProvider,
} from './googleOAuth';
import { InMemoryRateLimiter } from './rateLimit';
import { GmailService } from './gmailService';
import { registerMailRoutes } from './mailRoutes';
import {
  clearSessionCookies,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  getConfiguredAutoLockMinutes,
  getValidSession,
  SESSION_COOKIE_NAME,
  createSession,
  deleteSessionById,
  lockSessionById,
  materializeSessionDeadlines,
  readSessionFromRequest,
  rotateSessionCsrfToken,
  type SessionRecord,
  setSessionCookies,
  unlockSessionById,
  verifyCsrfToken,
} from './session';

declare module 'fastify' {
  interface FastifyRequest {
    authSession?: SessionRecord | null;
    accountRemovalConfirmed?: boolean;
  }
}

export interface RateLimitConfig {
  oauthStartMax?: number;
  oauthCallbackMax?: number;
  accountRefreshMax?: number;
  windowMs?: number;
  maxPendingOAuthStates?: number;
}

export interface CreateAppOptions {
  config: ServerConfig;
  db: DatabaseInstance;
  oauthProvider?: GoogleOAuthProvider;
  rateLimits?: RateLimitConfig;
  gmailFetch?: typeof fetch;
  logStream?: Writable;
}

const AccountIdParamSchema = z.object({
  id: z.string().uuid('Account ID must be a valid UUID.'),
});

const LoginStartQuerySchema = z.object({
  remember: z.enum(['true', 'false']).optional(),
  loginHint: z.string().email().optional(),
});

const ConnectAccountStartQuerySchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  color: z.enum(ACCOUNT_COLORS).optional(),
  loginHint: z.string().email().optional(),
});

const OAuthCallbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  error: z.string().optional(),
});

const LockBodySchema = z
  .object({
    reason: z.string().trim().max(120).optional(),
  })
  .optional();

const UpdateAccountBodySchema = z
  .object({
    displayName: z.string().trim().min(1).max(40).optional(),
    color: z.enum(ACCOUNT_COLORS).optional(),
    notificationsEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one account field must be provided.',
  });

function wantsHtmlRedirect(request: FastifyRequest): boolean {
  const accept = request.headers.accept ?? '';
  return accept.includes('text/html');
}

function sendError(
  reply: FastifyReply,
  status: number,
  code: string,
  message: string
): FastifyReply {
  return reply.status(status).send({
    error: { code, message },
  });
}

function sendCallbackFailure(
  request: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: string,
  message: string
): FastifyReply {
  if (wantsHtmlRedirect(request)) {
    const target = `/?auth_error=${encodeURIComponent(code)}`;
    return reply.redirect(target);
  }
  return sendError(reply, status, code, message);
}

function isOwnerIdentity(
  verifiedEmail: string,
  ownerGoogleEmail: string | null
): boolean {
  if (!ownerGoogleEmail) return false;
  return verifiedEmail.trim().toLowerCase() === ownerGoogleEmail.trim().toLowerCase();
}

export async function buildServerApp(
  options: CreateAppOptions
): Promise<FastifyInstance> {
  const { config, db } = options;
  const oauthProvider =
    options.oauthProvider ??
    new RealGoogleOAuthProvider(
      config.googleClientId,
      config.googleClientSecret
    );

  const windowMs = options.rateLimits?.windowMs ?? 60_000;
  const oauthStartLimiter = new InMemoryRateLimiter({
    windowMs,
    maxRequests: options.rateLimits?.oauthStartMax ?? 20,
  });
  const oauthCallbackLimiter = new InMemoryRateLimiter({
    windowMs,
    maxRequests: options.rateLimits?.oauthCallbackMax ?? 20,
  });
  const accountRefreshLimiter = new InMemoryRateLimiter({
    windowMs,
    maxRequests: options.rateLimits?.accountRefreshMax ?? 10,
  });
  const maxPendingOAuthStates = options.rateLimits?.maxPendingOAuthStates;

  // Exactly one app/server instance owns this process and its SQLite database.
  // A process restart discards any abandoned local attempt; the remote outcome
  // of an interrupted request is inherently unknown. Never store credentials here.
  const pendingRevocations = new Set<string>();
  class AccountRevocationPendingError extends Error {}
  class ConcurrentAccountAuthorizationError extends Error {}
  type AccountCallback = { interveningWrites: Set<string> };
  const activeAccountCallbacks = new Set<AccountCallback>();
  const callbackDrainWaiters = new Set<() => void>();
  const admitAccountCallback = (): AccountCallback => {
    // The provider does not reveal verified identity before code exchange. The
    // user-approved conservative gate therefore blocks all new account-creating
    // exchanges while any revocation is pending, not just one hinted identity.
    if (pendingRevocations.size) throw new AccountRevocationPendingError();
    const operation: AccountCallback = {interveningWrites: new Set()};
    activeAccountCallbacks.add(operation);
    return operation;
  };
  const releaseAccountCallback = (operation: AccountCallback): void => {
    activeAccountCallbacks.delete(operation);
    if (!activeAccountCallbacks.size) {
      for (const wake of callbackDrainWaiters) wake();
      callbackDrainWaiters.clear();
    }
  };
  const waitForAccountCallbacks = (): Promise<void> => {
    if (!activeAccountCallbacks.size) return Promise.resolve();
    return new Promise(resolve => callbackDrainWaiters.add(resolve));
  };
  const assertCallbackCanWrite = (operation: AccountCallback, email: string): string => {
    const key = accountRemovalKey(email, config.encryptionKey);
    if (pendingRevocations.has(key)) throw new AccountRevocationPendingError();
    if (operation.interveningWrites.has(key)) throw new ConcurrentAccountAuthorizationError();
    return key;
  };
  const recordCallbackWrite = (operation: AccountCallback, key: string): void => {
    for (const other of activeAccountCallbacks) if (other !== operation) other.interveningWrites.add(key);
  };


  // Share network refreshes, but revalidate each caller immediately before its
  // own credential write. A coalesced promise never carries authorization.
  const inFlightRefreshes = new Map<string, Promise<RefreshTokenResult>>();
  const refreshAccountCredentials = async (accountId: string, authorize: () => void): Promise<PublicAccount> => {
    authorize();
    const latestRow = getAccountById(db, accountId);
    if (!latestRow) throw new Error('account_not_found');
    if (latestRow.scope_verified !== 1) throw new OAuthProviderError('invalid_grant','Reconnect to verify access.',true);
    assertReadonlyMailScopes(latestRow.scopes);
    let refreshToken: string;
    try { refreshToken = decryptAccountTokens(latestRow, config.encryptionKey).refreshToken; }
    catch { authorize(); markAccountSessionExpired(db,accountId,'Stored credentials could not be decrypted'); throw new OAuthProviderError('invalid_grant','Stored credentials could not be decrypted.',true); }
    let pending = inFlightRefreshes.get(accountId);
    if (!pending) {
      pending = oauthProvider.refreshAccessToken(refreshToken).finally(() => inFlightRefreshes.delete(accountId));
      inFlightRefreshes.set(accountId,pending);
    }
    const refreshed = await pending;
    authorize();
    // Recheck account and scope after the async boundary, including removal.
    const current = getAccountById(db, accountId);
    if (!current) throw new Error('account_not_found');
    const currentRefresh = decryptAccountTokens(current, config.encryptionKey).refreshToken;
    if (currentRefresh !== refreshToken && currentRefresh !== refreshed.refreshToken) throw new Error('credentials_changed');
    assertReadonlyMailScopes(refreshed.scope);
    return updateAccountCredentials(db,config.encryptionKey,{accountId,accessToken:refreshed.accessToken,refreshToken:refreshed.refreshToken,expiresInSeconds:refreshed.expiresIn,scopes:refreshed.scope});
  };

  const isSecureCookie =
    config.isProduction || config.appUrl.startsWith('https://');

  const app = Fastify({
    logger: config.nodeEnv === 'test' && !options.logStream ? false : {
      level: 'warn',
      ...(options.logStream ? {stream: options.logStream} : {}),
      // Never serialize URLs, headers, cookies, bodies or exception messages.
      serializers: {req: (req: {method?: string}) => ({method:req.method}), err: () => ({type:'redacted',message:'redacted',stack:'redacted'})},
    },
  });
  app.setErrorHandler((err, request, reply) => {
    const code = (err as {statusCode?: unknown})?.statusCode;
    const status = typeof code === 'number' && code >= 400 && code < 500 ? code : 500;
    request.log.error({event:'request_failed',method:request.method,route:request.routeOptions.url ?? 'unmatched',statusCode:status}, 'Request failed');
    return reply.status(status).send({error:{code:status === 500 ? 'internal_error' : 'invalid_request', message:status === 500 ? 'Request could not be completed.' : 'Invalid request.'}});
  });

  await app.register(fastifyCookie, {
    secret: config.sessionSecret,
  });

  // Security headers on every response
  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    if (request.authSession && !request.authSession.isLocked && request.url.startsWith('/api/') && !request.url.startsWith('/api/auth/') && request.url.split('?')[0] !== '/api/health') {
      const current = readSessionFromRequest(db, request);
      if (!current || current.id !== request.authSession.id || current.authVersion !== request.authSession.authVersion || current.isLocked) {
        reply.code(current?.isLocked ? 423 : 401).header('content-type','application/json; charset=utf-8');
        return JSON.stringify({error:{code:request.accountRemovalConfirmed ? 'account_removal_confirmed' : current?.isLocked ? 'session_locked' : 'unauthenticated',message:'Session is locked or expired.'}});
      }
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('X-Frame-Options', 'SAMEORIGIN');
    return payload;
  });

  // Attach session (if present) to every /api/* request
  app.addHook('preHandler', async (request) => {
    if (request.url.startsWith('/api/')) {
      request.authSession = readSessionFromRequest(db, request);
    }
  });

  const checkRateLimit = (
    limiter: InMemoryRateLimiter,
    key: string,
    reply: FastifyReply
  ): boolean => {
    const res = limiter.consume(key);
    if (!res.allowed) {
      reply.header('Retry-After', String(res.retryAfterSeconds));
      sendError(
        reply,
        429,
        'rate_limit_exceeded',
        'Too many requests. Please wait and try again.'
      );
      return false;
    }
    return true;
  };

  const requireUnlockedSession = (
    request: FastifyRequest,
    reply: FastifyReply
  ): SessionRecord | null => {
    const session = request.authSession;
    if (!session) {
      sendError(reply, 401, 'unauthenticated', 'Authentication required.');
      return null;
    }
    if (session.isLocked) {
      sendError(
        reply,
        423,
        'session_locked',
        session.lockedReason ??
          'Application session is locked. Reauthenticate to unlock.'
      );
      return null;
    }
    return session;
  };

  // Compare a monotonic authorization epoch to invalidate in-flight work even
  // if a session is locked and then unlocked while that work is pending.
  const ensureCurrent = (request: FastifyRequest, allowLocked = false): void => {
    const original = request.authSession;
    const current = readSessionFromRequest(db, request);
    if (!original || !current || current.id !== original.id || current.authVersion !== original.authVersion || (!allowLocked && current.isLocked)) throw new Error('session_changed');
  };

  const requireCsrf = (
    request: FastifyRequest,
    reply: FastifyReply,
    session: SessionRecord
  ): boolean => {
    const rawHeader = request.headers[CSRF_HEADER_NAME];
    const headerValue = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (!verifyCsrfToken(session, headerValue)) {
      sendError(
        reply,
        403,
        'invalid_csrf_token',
        'Invalid or missing CSRF token.'
      );
      return false;
    }
    return true;
  };

  const gmail = new GmailService(async (accountId, authorize) => {
    let account = getAccountById(db, accountId);
    if (!account || account.status !== 'connected') throw new Error('Account unavailable');
    if (new Date(account.token_expires_at).getTime() <= Date.now() + 60_000) {
      try { await refreshAccountCredentials(accountId, authorize); }
      catch (err) {
        if (err instanceof OAuthProviderError && err.isInvalidGrant) { authorize(); markAccountSessionExpired(db, accountId); }
        throw err;
      }
      account = getAccountById(db, accountId);
      if (!account) throw new Error('Account unavailable');
    }
    if (account.scope_verified !== 1) throw new OAuthProviderError('invalid_grant','Reconnect to verify access.',true);
    assertReadonlyMailScopes(account.scopes);
    return decryptAccountTokens(account, config.encryptionKey).accessToken;
  }, options.gmailFetch);
  registerMailRoutes(app, db, gmail, (request, reply, mutation) => {
    const session = request.authSession;
    if (!session) { sendError(reply, 401, 'unauthenticated', 'Authentication required.'); return false; }
    if (session.isLocked) { sendError(reply, 423, 'session_locked', 'Application session is locked.'); return false; }
    return !mutation || requireCsrf(request, reply, session);
  }, request => () => ensureCurrent(request));

  // Only the security-sensitive timeout is server-managed; other display
  // preferences remain local. Update without replacing unrelated settings.
  app.post('/api/activity', async (request, reply) => {
    const session = requireUnlockedSession(request, reply);
    if (!session || !requireCsrf(request, reply, session)) return;
    if (!z.object({}).strict().safeParse(request.body ?? {}).success) return sendError(reply,400,'invalid_activity','Invalid activity request.');
    if (request.headers['x-background-request'] === 'true' || request.headers['x-background-request'] === '1') return sendError(reply,400,'invalid_activity','Background activity is not accepted.');
    const current = getValidSession(db, request.cookies[SESSION_COOKIE_NAME], {touchActivity:true});
    if (!current || current.isLocked || current.id !== session.id) return sendError(reply,423,'session_locked','Session is locked or expired.');
    return {ok:true};
  });
  app.get('/api/settings/auto-lock', async (request, reply) => {
    if (!requireUnlockedSession(request, reply)) return;
    return {autoLockMinutes: getConfiguredAutoLockMinutes(db)};
  });
  app.put('/api/settings/auto-lock', async (request, reply) => {
    const session = requireUnlockedSession(request, reply);
    if (!session || !requireCsrf(request, reply, session)) return;
    const parsed = z.object({autoLockMinutes: z.union([z.literal(0),z.literal(5),z.literal(15),z.literal(30)])}).strict().safeParse(request.body);
    if (!parsed.success) return sendError(reply,400,'invalid_settings','Invalid auto-lock setting.');
    db.transaction(() => {
      const old = db.prepare('SELECT data FROM settings WHERE id=1').get() as {data:string} | undefined;
      let value: Record<string,unknown> = {};
      if (old) { try {const v=JSON.parse(old.data); if(v && typeof v==='object' && !Array.isArray(v)) value=v;} catch {} }
      value.autoLockMinutes=parsed.data.autoLockMinutes;
      db.prepare('INSERT INTO settings(id,data,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(JSON.stringify(value),new Date().toISOString());
    })();
    return parsed.data;
  });

  // -------------------------------------------------------------------------
  // Health check
  // -------------------------------------------------------------------------
  app.get('/api/health', async () => {
    return { ok: true };
  });

  // -------------------------------------------------------------------------
  // Session inspection, lock, and logout
  // -------------------------------------------------------------------------
  app.get('/api/auth/me', async (request, reply) => {
    const session = request.authSession;
    if (!session) {
      return {
        authenticated: false,
        locked: false,
        lockReason: null,
        csrfToken: null,
        oauthConfigured: config.oauthConfigured,
        accounts: [],
      };
    }

    // Ensure client has a valid CSRF token bound to this session
    let csrfToken = request.cookies?.[CSRF_COOKIE_NAME];
    if (!csrfToken || !verifyCsrfToken(session, csrfToken)) {
      csrfToken = rotateSessionCsrfToken(db, session.id);
      reply.setCookie(CSRF_COOKIE_NAME, csrfToken, {
        path: '/',
        httpOnly: false,
        secure: isSecureCookie,
        sameSite: 'lax',
      });
    }

    if (session.isLocked) {
      return {
        authenticated: true,
        locked: true,
        lockReason: session.lockedReason ?? 'Session locked',
        csrfToken,
        oauthConfigured: config.oauthConfigured,
        accounts: [],
      };
    }

    return {
      authenticated: true,
      locked: false,
      lockReason: null,
      csrfToken,
      oauthConfigured: config.oauthConfigured,
      accounts: listPublicAccounts(db),
    };
  });

  app.post('/api/auth/lock', async (request, reply) => {
    const session = request.authSession;
    if (!session) {
      return sendError(
        reply,
        401,
        'unauthenticated',
        'No active session to lock.'
      );
    }
    if (!requireCsrf(request, reply, session)) return;

    const parsed = LockBodySchema.safeParse(request.body ?? undefined);
    if (!parsed.success) {
      return sendError(
        reply,
        400,
        'invalid_request',
        'Invalid lock request payload.'
      );
    }

    lockSessionById(db, session.id, parsed.data?.reason);
    return reply.status(204).send();
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const session = request.authSession;
    if (session) {
      if (!requireCsrf(request, reply, session)) return;
      // Delete ONLY the application session; preserve connected accounts and
      // their encrypted OAuth tokens in SQLite without revoking Google access.
      deleteSessionById(db, session.id);
    }
    clearSessionCookies(reply, isSecureCookie);
    return reply.status(204).send();
  });

  // -------------------------------------------------------------------------
  // OAuth Intent 1: Initial Application Authentication ('login')
  // -------------------------------------------------------------------------
  app.get('/api/auth/google/start', async (request, reply) => {
    if (!checkRateLimit(oauthStartLimiter, `start:login:${request.ip}`, reply)) {
      return;
    }

    if (!config.oauthConfigured && !options.oauthProvider) {
      return sendCallbackFailure(
        request,
        reply,
        503,
        'oauth_not_configured',
        'Google OAuth credentials are not configured on the server.'
      );
    }

    const parsed = LoginStartQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success) {
      return sendError(
        reply,
        400,
        'invalid_query',
        'Invalid OAuth start parameters.'
      );
    }

    // Establish the epoch after all deadlines that have already elapsed.
    materializeSessionDeadlines(db);
    const redirectUri = `${config.appUrl}/api/auth/google/callback`;
    let rawState: string;
    let codeChallenge: string;
    try {
      const created = createOAuthState(db, {
        intent: 'login',
        redirectUri,
        maxPendingStates: maxPendingOAuthStates,
      });
      rawState = created.rawState;
      codeChallenge = created.codeChallenge;
    } catch (err) {
      if (err instanceof TooManyOAuthStatesError) {
        return sendError(reply, 429, err.code, err.message);
      }
      throw err;
    }

    const authUrl = buildGoogleAuthorizationUrl({
      clientId: config.googleClientId || 'test-client-id',
      redirectUri,
      state: rawState,
      codeChallenge,
      intent: 'login',
      loginHint: parsed.data.loginHint,
    });

    return reply.redirect(authUrl);
  });

  app.get('/api/auth/google/callback', async (request, reply) => {
    if (!checkRateLimit(oauthCallbackLimiter, `cb:login:${request.ip}`, reply)) {
      return;
    }

    const parsed = OAuthCallbackQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success || parsed.data.error) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'oauth_access_denied',
        'Google authentication was cancelled or denied.'
      );
    }

    const { code, state } = parsed.data;
    if (!code || !state) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'missing_oauth_params',
        'Missing OAuth authorization code or state.'
      );
    }

    const oauthState = consumeOAuthState(db, state, 'login');
    if (!oauthState) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'invalid_oauth_state',
        'Invalid, expired, or mismatched OAuth state.'
      );
    }

    let operation: AccountCallback | undefined;
    try {
      operation = admitAccountCallback();
      const tokenResult = await oauthProvider.exchangeCode({
        code,
        codeVerifier: oauthState.codeVerifier,
        redirectUri: oauthState.redirectUri,
      });

      assertReadonlyMailScopes(tokenResult.scope);
      const identity = await oauthProvider.fetchVerifiedIdentity(
        tokenResult.accessToken,
        tokenResult.idToken
      );

      // Expiry and inactivity are lazy elsewhere; force their transitions before
      // checking the epoch, including when the callback has no session cookie.
      materializeSessionDeadlines(db);
      const loginEpoch = (db.prepare('SELECT value FROM login_security_epoch WHERE id = 1').get() as {value: number}).value;
      if (oauthState.loginEpoch === null || oauthState.loginEpoch !== loginEpoch) throw new Error('login_invalidated');

      // Strictly enforce owner identity before creating a session or account
      if (!isOwnerIdentity(identity.email, config.ownerGoogleEmail)) {
        return sendCallbackFailure(
          request,
          reply,
          403,
          'access_denied',
          'Access denied.'
        );
      }

      const callbackKey = assertCallbackCanWrite(operation, identity.email);
      // The removal check and credential/session writes share one SQLite transaction.
      const { rawSessionToken, rawCsrfToken, session } = db.transaction(() => {
        assertOAuthAccountNotRemoved(db, identity.email, oauthState.removalEpoch, config.encryptionKey);
        upsertConnectedAccount(db, config.encryptionKey, {
          email: identity.email,
          profileName: identity.name,
          accessToken: tokenResult.accessToken,
          refreshToken: tokenResult.refreshToken,
          expiresInSeconds: tokenResult.expiresIn,
          scopes: tokenResult.scope || GMAIL_OAUTH_SCOPES,
        });
        if (request.authSession) deleteSessionById(db, request.authSession.id);
        return createSession(db, { rememberSession: true });
      })();

      recordCallbackWrite(operation, callbackKey);

      setSessionCookies(reply, {
        rawSessionToken,
        rawCsrfToken,
        rememberSession: session.rememberSession,
        isSecure: isSecureCookie,
      });

      return reply.redirect('/?auth=authenticated');
    } catch (err) {
      if (err instanceof AccountRevocationPendingError) return sendCallbackFailure(request, reply, 409, 'account_revocation_pending', 'Account removal is still finishing. Please retry shortly.');
      if (err instanceof ConcurrentAccountAuthorizationError) return sendCallbackFailure(request, reply, 409, 'account_authorization_superseded', 'Another authorization completed first. Please retry.');
      if (err instanceof MissingRefreshTokenError) {
        return sendCallbackFailure(
          request,
          reply,
          400,
          err.code,
          'Google did not provide an offline refresh token. Please try again.'
        );
      }
      return sendCallbackFailure(
        request,
        reply,
        401,
        'oauth_exchange_failed',
        'Google authentication could not be verified.'
      );
    } finally {
      if (operation) releaseAccountCallback(operation);
    }
  });

  // -------------------------------------------------------------------------
  // OAuth Intent 2: Connect Another Gmail Account ('connect_account')
  // -------------------------------------------------------------------------
  app.get('/api/auth/accounts/connect/start', async (request, reply) => {
    if (!checkRateLimit(oauthStartLimiter, `start:connect:${request.ip}`, reply)) {
      return;
    }

    const session = requireUnlockedSession(request, reply);
    if (!session) return;

    if (!config.oauthConfigured && !options.oauthProvider) {
      return sendCallbackFailure(
        request,
        reply,
        503,
        'oauth_not_configured',
        'Google OAuth credentials are not configured on the server.'
      );
    }

    const parsed = ConnectAccountStartQuerySchema.safeParse(
      request.query ?? {}
    );
    if (!parsed.success) {
      return sendError(
        reply,
        400,
        'invalid_query',
        'Invalid account connection parameters.'
      );
    }

    const redirectUri = `${config.appUrl}/api/auth/accounts/connect/callback`;
    let rawState: string;
    let codeChallenge: string;
    try {
      const created = createOAuthState(db, {
        intent: 'connect_account',
        redirectUri,
        sessionId: session.id,
        accountLabel: parsed.data.label ?? null,
        accountColor: parsed.data.color ?? null,
        maxPendingStates: maxPendingOAuthStates,
      });
      rawState = created.rawState;
      codeChallenge = created.codeChallenge;
    } catch (err) {
      if (err instanceof TooManyOAuthStatesError) {
        return sendError(reply, 429, err.code, err.message);
      }
      throw err;
    }

    const authUrl = buildGoogleAuthorizationUrl({
      clientId: config.googleClientId || 'test-client-id',
      redirectUri,
      state: rawState,
      codeChallenge,
      intent: 'connect_account',
      loginHint: parsed.data.loginHint,
    });

    return reply.redirect(authUrl);
  });

  app.get('/api/auth/accounts/connect/callback', async (request, reply) => {
    if (!checkRateLimit(oauthCallbackLimiter, `cb:connect:${request.ip}`, reply)) {
      return;
    }

    const parsed = OAuthCallbackQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success || parsed.data.error) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'oauth_access_denied',
        'Connecting Gmail account was cancelled or denied.'
      );
    }

    const { code, state } = parsed.data;
    if (!code || !state) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'missing_oauth_params',
        'Missing OAuth authorization code or state.'
      );
    }

    const oauthState = consumeOAuthState(db, state, 'connect_account');
    if (!oauthState) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'invalid_oauth_state',
        'Invalid, expired, or mismatched OAuth state.'
      );
    }

    const session = request.authSession;
    if (!session || session.isLocked || session.id !== oauthState.sessionId || session.authVersion !== oauthState.sessionAuthVersion) {
      return sendCallbackFailure(
        request,
        reply,
        401,
        'session_mismatch',
        'Active unlocked session required to connect a Gmail account.'
      );
    }

    let operation: AccountCallback | undefined;
    try {
      operation = admitAccountCallback();
      const tokenResult = await oauthProvider.exchangeCode({
        code,
        codeVerifier: oauthState.codeVerifier,
        redirectUri: oauthState.redirectUri,
      });

      assertReadonlyMailScopes(tokenResult.scope);
      const identity = await oauthProvider.fetchVerifiedIdentity(
        tokenResult.accessToken,
        tokenResult.idToken
      );

      const callbackKey = assertCallbackCanWrite(operation, identity.email);
      db.transaction(() => {
        ensureCurrent(request);
        assertOAuthAccountNotRemoved(db, identity.email, oauthState.removalEpoch, config.encryptionKey);
        upsertConnectedAccount(db, config.encryptionKey, {
          email: identity.email,
          profileName: identity.name,
          preferredLabel: oauthState.accountLabel,
          preferredColor: oauthState.accountColor,
          accessToken: tokenResult.accessToken,
          refreshToken: tokenResult.refreshToken,
          expiresInSeconds: tokenResult.expiresIn,
          scopes: tokenResult.scope || GMAIL_OAUTH_SCOPES,
        });
      })();

      recordCallbackWrite(operation, callbackKey);

      return reply.redirect('/?auth=account_connected');
    } catch (err) {
      if (err instanceof AccountRevocationPendingError) return sendCallbackFailure(request, reply, 409, 'account_revocation_pending', 'Account removal is still finishing. Please retry shortly.');
      if (err instanceof ConcurrentAccountAuthorizationError) return sendCallbackFailure(request, reply, 409, 'account_authorization_superseded', 'Another authorization completed first. Please retry.');
      if (err instanceof MissingRefreshTokenError) {
        return sendCallbackFailure(
          request,
          reply,
          400,
          err.code,
          'Google did not provide an offline refresh token. Please try again.'
        );
      }
      return sendCallbackFailure(
        request,
        reply,
        401,
        'oauth_exchange_failed',
        'Failed to authorize and connect the Gmail account.'
      );
    } finally {
      if (operation) releaseAccountCallback(operation);
    }
  });

  // -------------------------------------------------------------------------
  // OAuth Intent 3: Reconnect an Expired Gmail Account ('reconnect_account')
  // -------------------------------------------------------------------------
  const handleReconnectStart = async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    if (!checkRateLimit(oauthStartLimiter, `start:reconnect:${request.ip}`, reply)) {
      return;
    }

    const session = requireUnlockedSession(request, reply);
    if (!session) return;

    const parsedParams = AccountIdParamSchema.safeParse(request.params ?? {});
    if (!parsedParams.success) {
      return sendError(reply, 400, 'invalid_account_id', 'Invalid account ID.');
    }

    const targetAccount = getAccountById(db, parsedParams.data.id);
    if (!targetAccount) {
      return sendError(reply, 404, 'account_not_found', 'Account not found.');
    }

    if (!config.oauthConfigured && !options.oauthProvider) {
      return sendCallbackFailure(
        request,
        reply,
        503,
        'oauth_not_configured',
        'Google OAuth credentials are not configured on the server.'
      );
    }

    const redirectUri = `${config.appUrl}/api/auth/accounts/reconnect/callback`;
    let rawState: string;
    let codeChallenge: string;
    try {
      const created = createOAuthState(db, {
        intent: 'reconnect_account',
        redirectUri,
        sessionId: session.id,
        targetAccountId: targetAccount.id,
        maxPendingStates: maxPendingOAuthStates,
      });
      rawState = created.rawState;
      codeChallenge = created.codeChallenge;
    } catch (err) {
      if (err instanceof TooManyOAuthStatesError) {
        return sendError(reply, 429, err.code, err.message);
      }
      throw err;
    }

    const authUrl = buildGoogleAuthorizationUrl({
      clientId: config.googleClientId || 'test-client-id',
      redirectUri,
      state: rawState,
      codeChallenge,
      intent: 'reconnect_account',
      loginHint: targetAccount.email,
    });

    return reply.redirect(authUrl);
  };

  app.get('/api/accounts/:id/reconnect', handleReconnectStart);
  app.get('/api/auth/accounts/:id/reconnect/start', handleReconnectStart);

  app.get('/api/auth/accounts/reconnect/callback', async (request, reply) => {
    if (!checkRateLimit(oauthCallbackLimiter, `cb:reconnect:${request.ip}`, reply)) {
      return;
    }

    const parsed = OAuthCallbackQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success || parsed.data.error) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'oauth_access_denied',
        'Account reconnection was cancelled or denied.'
      );
    }

    const { code, state } = parsed.data;
    if (!code || !state) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'missing_oauth_params',
        'Missing OAuth authorization code or state.'
      );
    }

    const oauthState = consumeOAuthState(db, state, 'reconnect_account');
    if (!oauthState || !oauthState.targetAccountId) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'invalid_oauth_state',
        'Invalid, expired, or mismatched OAuth state.'
      );
    }

    const session = request.authSession;
    if (!session || session.isLocked || session.id !== oauthState.sessionId || session.authVersion !== oauthState.sessionAuthVersion) {
      return sendCallbackFailure(
        request,
        reply,
        401,
        'session_mismatch',
        'Active unlocked session required to reconnect a Gmail account.'
      );
    }

    const targetAccount = getAccountById(db, oauthState.targetAccountId);
    if (!targetAccount) {
      return sendCallbackFailure(
        request,
        reply,
        404,
        'account_not_found',
        'Target account for reconnection no longer exists.'
      );
    }

    try {
      const tokenResult = await oauthProvider.exchangeCode({
        code,
        codeVerifier: oauthState.codeVerifier,
        redirectUri: oauthState.redirectUri,
      });

      assertReadonlyMailScopes(tokenResult.scope);
      const identity = await oauthProvider.fetchVerifiedIdentity(
        tokenResult.accessToken,
        tokenResult.idToken
      );

      // Reconnect must match the exact Google account being reconnected
      if (identity.email.toLowerCase() !== targetAccount.email.toLowerCase()) {
        return sendCallbackFailure(
          request,
          reply,
          403,
          'reconnect_email_mismatch',
          'Authenticated Google account does not match the account being reconnected.'
        );
      }

      ensureCurrent(request);
      updateAccountCredentials(db, config.encryptionKey, {
        accountId: targetAccount.id,
        verifiedByOAuth: true,
        accessToken: tokenResult.accessToken,
        refreshToken: tokenResult.refreshToken,
        expiresInSeconds: tokenResult.expiresIn,
        scopes: tokenResult.scope || GMAIL_OAUTH_SCOPES,
      });

      return reply.redirect('/?auth=account_reconnected');
    } catch {
      return sendCallbackFailure(
        request,
        reply,
        401,
        'oauth_exchange_failed',
        'Failed to reconnect the Gmail account.'
      );
    }
  });

  // -------------------------------------------------------------------------
  // OAuth Intent 4: Unlock an Existing Locked Session ('unlock')
  // -------------------------------------------------------------------------
  app.get('/api/auth/unlock/start', async (request, reply) => {
    if (!checkRateLimit(oauthStartLimiter, `start:unlock:${request.ip}`, reply)) {
      return;
    }

    const session = request.authSession;
    if (!session) {
      return sendCallbackFailure(
        request,
        reply,
        401,
        'unauthenticated',
        'No existing session to unlock. Please sign in.'
      );
    }

    if (!config.oauthConfigured && !options.oauthProvider) {
      return sendCallbackFailure(
        request,
        reply,
        503,
        'oauth_not_configured',
        'Google OAuth credentials are not configured on the server.'
      );
    }

    const redirectUri = `${config.appUrl}/api/auth/unlock/callback`;
    let rawState: string;
    let codeChallenge: string;
    try {
      const created = createOAuthState(db, {
        intent: 'unlock',
        redirectUri,
        sessionId: session.id,
        maxPendingStates: maxPendingOAuthStates,
      });
      rawState = created.rawState;
      codeChallenge = created.codeChallenge;
    } catch (err) {
      if (err instanceof TooManyOAuthStatesError) {
        return sendError(reply, 429, err.code, err.message);
      }
      throw err;
    }

    const loginHint = config.ownerGoogleEmail ?? undefined;

    const authUrl = buildGoogleAuthorizationUrl({
      clientId: config.googleClientId || 'test-client-id',
      redirectUri,
      state: rawState,
      codeChallenge,
      intent: 'unlock',
      loginHint,
    });

    return reply.redirect(authUrl);
  });

  app.get('/api/auth/unlock/callback', async (request, reply) => {
    if (!checkRateLimit(oauthCallbackLimiter, `cb:unlock:${request.ip}`, reply)) {
      return;
    }

    const parsed = OAuthCallbackQuerySchema.safeParse(request.query ?? {});
    if (!parsed.success || parsed.data.error) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'oauth_access_denied',
        'Unlock reauthentication was cancelled or denied.'
      );
    }

    const { code, state } = parsed.data;
    if (!code || !state) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'missing_oauth_params',
        'Missing OAuth authorization code or state.'
      );
    }

    const oauthState = consumeOAuthState(db, state, 'unlock');
    if (!oauthState || !oauthState.sessionId) {
      return sendCallbackFailure(
        request,
        reply,
        400,
        'invalid_oauth_state',
        'Invalid, expired, or mismatched unlock state.'
      );
    }

    const session = request.authSession;
    if (!session || session.id !== oauthState.sessionId || session.authVersion !== oauthState.sessionAuthVersion) {
      return sendCallbackFailure(
        request,
        reply,
        401,
        'session_mismatch',
        'Session cookie does not match the locked session.'
      );
    }

    try {
      const tokenResult = await oauthProvider.exchangeCode({
        code,
        codeVerifier: oauthState.codeVerifier,
        redirectUri: oauthState.redirectUri,
      });

      const identity = await oauthProvider.fetchVerifiedIdentity(
        tokenResult.accessToken,
        tokenResult.idToken
      );

      // Identity-only OIDC unlock never creates or reconnects a mailbox.
      if (!isOwnerIdentity(identity.email, config.ownerGoogleEmail)) {
        return sendCallbackFailure(
          request,
          reply,
          403,
          'unlock_unrecognized_account',
          'Access denied.'
        );
      }

      ensureCurrent(request, true);
      unlockSessionById(db, session.id);
      const nextCsrf = rotateSessionCsrfToken(db, session.id);
      reply.setCookie(CSRF_COOKIE_NAME, nextCsrf, {
        path: '/',
        httpOnly: false,
        secure: isSecureCookie,
        sameSite: 'lax',
      });

      return reply.redirect('/?auth=unlocked');
    } catch {
      return sendCallbackFailure(
        request,
        reply,
        401,
        'oauth_exchange_failed',
        'Failed to verify Google identity for session unlock.'
      );
    }
  });

  // -------------------------------------------------------------------------
  // Protected Accounts CRUD Routes
  // -------------------------------------------------------------------------
  app.get('/api/accounts', async (request, reply) => {
    const session = requireUnlockedSession(request, reply);
    if (!session) return;
    return listPublicAccounts(db);
  });

  app.patch('/api/accounts/:id', async (request, reply) => {
    const session = requireUnlockedSession(request, reply);
    if (!session) return;
    if (!requireCsrf(request, reply, session)) return;

    const parsedParams = AccountIdParamSchema.safeParse(request.params ?? {});
    if (!parsedParams.success) {
      return sendError(reply, 400, 'invalid_account_id', 'Invalid account ID.');
    }

    const parsedBody = UpdateAccountBodySchema.safeParse(request.body ?? {});
    if (!parsedBody.success) {
      return sendError(
        reply,
        400,
        'invalid_request',
        parsedBody.error.issues[0]?.message ?? 'Invalid account update payload.'
      );
    }

    const updated = updateAccountMetadata(
      db,
      parsedParams.data.id,
      parsedBody.data
    );
    if (!updated) {
      return sendError(reply, 404, 'account_not_found', 'Account not found.');
    }

    return updated;
  });

  app.post('/api/accounts/:id/refresh', async (request, reply) => {
    const session = requireUnlockedSession(request, reply);
    if (!session) return;
    if (!requireCsrf(request, reply, session)) return;

    const parsedParams = AccountIdParamSchema.safeParse(request.params ?? {});
    if (!parsedParams.success) {
      return sendError(reply, 400, 'invalid_account_id', 'Invalid account ID.');
    }

    const accountId = parsedParams.data.id;
    if (
      !checkRateLimit(
        accountRefreshLimiter,
        `refresh:${accountId}:${request.ip}`,
        reply
      )
    ) {
      return;
    }

    const accountRow = getAccountById(db, accountId);
    if (!accountRow) {
      return sendError(reply, 404, 'account_not_found', 'Account not found.');
    }

    const refreshPromise = refreshAccountCredentials(accountId, () => ensureCurrent(request));

    try {
      const updated = await refreshPromise;
      return updated;
    } catch (err) {
      if (err instanceof OAuthProviderError && err.isInvalidGrant) {
        ensureCurrent(request);
        const expired = markAccountSessionExpired(
          db,
          accountRow.id,
          'Google OAuth refresh token expired or was revoked'
        );
        return reply.status(401).send({
          error: {
            code: 'account_session_expired',
            message:
              'Google authorization for this account has expired. Please reconnect.',
          },
          account: expired,
        });
      }
      return sendError(
        reply,
        502,
        'refresh_failed',
        'Could not refresh Google account status at this time.'
      );
    }
  });

  app.delete('/api/accounts/:id', async (request, reply) => {
    const session = requireUnlockedSession(request, reply);
    if (!session) return;
    if (!requireCsrf(request, reply, session)) return;

    const parsedParams = AccountIdParamSchema.safeParse(request.params ?? {});
    if (!parsedParams.success) {
      return sendError(reply, 400, 'invalid_account_id', 'Invalid account ID.');
    }

    const accountRow = getAccountById(db, parsedParams.data.id);
    if (!accountRow) {
      // An authenticated, CSRF-checked retry confirms the account is absent.
      ensureCurrent(request);
      request.accountRemovalConfirmed = true;
      return reply.status(204).send();
    }

    // Commit the authorized local removal first. A later lock cannot leave a
    // remotely revoked account stored locally; revocation remains best-effort.
    ensureCurrent(request);
    let token: string | undefined;
    try {
      const { refreshToken, accessToken } = decryptAccountTokens(accountRow, config.encryptionKey);
      token = refreshToken || accessToken;
    } catch { /* Local removal still succeeds if credentials cannot be decrypted. */ }
    const revocationKey = accountRemovalKey(accountRow.email, config.encryptionKey);
    if (token) pendingRevocations.add(revocationKey);
    try {
      // No await separates the barrier from the atomic local removal. Callbacks
      // check the same barrier synchronously inside their account-write transaction.
      if (!removeAccountCascade(db, accountRow.id, config.encryptionKey)) {
        return sendError(reply, 404, 'account_not_found', 'Account not found.');
      }
      request.accountRemovalConfirmed = true;
      if (token) {
        // The gate was set synchronously before removal. All callbacks admitted
        // earlier must finish before the remote revoke begins; new ones cannot enter.
        await waitForAccountCallbacks();
        let revoked = false;
        try { revoked = await oauthProvider.revokeToken(token); } catch { /* best effort */ }
        if (!revoked) request.log.warn({event:'account_revocation_unconfirmed'}, 'Account token revocation was not confirmed.');
      }
      return reply.status(204).send();
    } finally {
      if (token) pendingRevocations.delete(revocationKey);
    }
  });

  // -------------------------------------------------------------------------
  // Static SPA serving in production (when dist/ exists)
  // -------------------------------------------------------------------------
  const distDir = path.resolve(process.cwd(), 'dist');
  if (config.isProduction && fs.existsSync(distDir)) {
    await app.register(fastifyStatic, {
      root: distDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler(async (request, reply) => {
      if (request.url.startsWith('/api/')) {
        return sendError(reply, 404, 'not_found', 'API endpoint not found.');
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}
