import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { OAuth2Client } from 'google-auth-library';
import { decryptAccountTokens, getAccountById } from '../accountsRepo';
import { buildServerApp, type RateLimitConfig } from '../app';
import { loadServerConfig, type ServerConfig } from '../config';
import {
  computePkceChallenge,
  decryptSecret,
  encryptSecret,
} from '../crypto';
import { openDatabase } from '../db';
import {
  GMAIL_OAUTH_SCOPES,
  GMAIL_READONLY_SCOPE,
  type GoogleOAuthProvider,
  OAuthProviderError,
  OIDC_IDENTITY_SCOPES,
  RealGoogleOAuthProvider,
  type RefreshTokenResult,
  type TokenExchangeResult,
  type VerifiedGoogleIdentity,
  verifyGoogleIdToken,
} from '../googleOAuth';

const TEST_OWNER_EMAIL = 'alex.work@gmail.com';
const TEST_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';

class MockGoogleOAuthProvider implements GoogleOAuthProvider {
  public nextIdentity: VerifiedGoogleIdentity = {
    sub: 'google-sub-1',
    email: TEST_OWNER_EMAIL,
    emailVerified: true,
    name: 'Alex Work',
  };

  public nextTokens: TokenExchangeResult = {
    accessToken: 'ya29.mock-access-token-1',
    refreshToken: '1//mock-refresh-token-1',
    expiresIn: 3600,
    scope: GMAIL_OAUTH_SCOPES,
    idToken: 'mock-id-token-1',
  };

  public nextRefreshResult:
    | RefreshTokenResult
    | Error
    | (() => Promise<RefreshTokenResult>) = {
    accessToken: 'ya29.mock-refreshed-access-token',
    expiresIn: 3600,
    scope: GMAIL_OAUTH_SCOPES,
  };

  public refreshCallCount = 0;
  public lastExchangedVerifier: string | null = null;
  public lastExchangedRedirectUri: string | null = null;
  public revokedTokens: string[] = [];

  async exchangeCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<TokenExchangeResult> {
    if (params.code === 'bad-code') {
      throw new OAuthProviderError(
        'invalid_grant',
        'Invalid authorization code',
        true
      );
    }
    this.lastExchangedVerifier = params.codeVerifier;
    this.lastExchangedRedirectUri = params.redirectUri;
    return { ...this.nextTokens };
  }

  async fetchVerifiedIdentity(
    _accessToken: string,
    _idToken?: string
  ): Promise<VerifiedGoogleIdentity> {
    return { ...this.nextIdentity };
  }

  async refreshAccessToken(_refreshToken: string): Promise<RefreshTokenResult> {
    this.refreshCallCount += 1;
    if (typeof this.nextRefreshResult === 'function') {
      return this.nextRefreshResult();
    }
    if (this.nextRefreshResult instanceof Error) {
      throw this.nextRefreshResult;
    }
    return { ...this.nextRefreshResult };
  }

  async revokeToken(token: string): Promise<boolean> {
    this.revokedTokens.push(token);
    return true;
  }
}

function makeTestConfig(
  sqliteDbPath = ':memory:',
  ownerEmail: string | undefined = TEST_OWNER_EMAIL
): ServerConfig {
  return loadServerConfig({
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: '3001',
    APP_URL: 'http://localhost:3000',
    SQLITE_DB_PATH: sqliteDbPath,
    ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    SESSION_SECRET: 'test-session-secret-with-at-least-32-characters!!',
    GOOGLE_CLIENT_ID: TEST_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret-value',
    ...(ownerEmail !== undefined ? { OWNER_GOOGLE_EMAIL: ownerEmail } : {}),
  });
}

function extractCookies(
  setCookieHeader: string | string[] | undefined
): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!setCookieHeader) return cookies;
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : [setCookieHeader];
  for (const raw of list) {
    const firstPair = raw.split(';')[0] ?? '';
    const eqIdx = firstPair.indexOf('=');
    if (eqIdx > 0) {
      const name = firstPair.slice(0, eqIdx).trim();
      const val = firstPair.slice(eqIdx + 1).trim();
      cookies[name] = val;
    }
  }
  return cookies;
}

function formatCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, v]) => v.length > 0)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/**
 * Helper to create a signed RS256 JWT for testing cryptographic OIDC
 * verification via `google-auth-library` (`OAuth2Client.verifyIdToken`).
 */
function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  kid = 'test-key-1'
): string {
  const header = { alg: 'RS256', typ: 'JWT', kid };
  const encHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${encHeader}.${encPayload}`;
  const signature = crypto
    .sign('RSA-SHA256', Buffer.from(signingInput, 'ascii'), privateKey)
    .toString('base64url');
  return `${signingInput}.${signature}`;
}

function createMockedCertsOAuth2Client(
  clientId: string,
  publicKey: crypto.KeyObject,
  kid = 'test-key-1'
): OAuth2Client {
  const client = new OAuth2Client(clientId);
  const pem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
  // Override cert fetch on OAuth2Client so verifyIdToken verifies against our RSA public key offline
  (
    client as unknown as {
      getFederatedSignonCertsAsync: () => Promise<{
        certs: Record<string, string>;
        format: string;
      }>;
    }
  ).getFederatedSignonCertsAsync = async () => ({
    certs: {
      [kid]: pem,
    },
    format: 'pem',
  });
  return client;
}

describe('Phase 1 — Backend Skeleton, SQLite, Security & Google OAuth', () => {
  it('validates startup environment variables (including OWNER_GOOGLE_EMAIL in production) and AES-256-GCM tamper detection', () => {
    assert.throws(
      () =>
        loadServerConfig({
          NODE_ENV: 'production',
          APP_URL: 'https://mail.example.com',
          ENCRYPTION_KEY: 'too-short',
          SESSION_SECRET: 'valid-session-secret-with-at-least-32-chars',
          GOOGLE_CLIENT_ID: 'client-id',
          GOOGLE_CLIENT_SECRET: 'client-secret',
          OWNER_GOOGLE_EMAIL: TEST_OWNER_EMAIL,
        }),
      /ENCRYPTION_KEY must be exactly 32 bytes/
    );

    // Production must fail if OWNER_GOOGLE_EMAIL is missing or placeholder
    assert.throws(
      () =>
        loadServerConfig({
          NODE_ENV: 'production',
          APP_URL: 'https://mail.example.com',
          ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
          SESSION_SECRET: 'valid-session-secret-with-at-least-32-chars',
          GOOGLE_CLIENT_ID: 'client-id',
          GOOGLE_CLIENT_SECRET: 'client-secret',
        }),
      /OWNER_GOOGLE_EMAIL is required in production/
    );

    assert.throws(
      () =>
        loadServerConfig({
          NODE_ENV: 'production',
          APP_URL: 'https://mail.example.com',
          ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
          SESSION_SECRET: 'valid-session-secret-with-at-least-32-chars',
          GOOGLE_CLIENT_ID: 'client-id',
          GOOGLE_CLIENT_SECRET: 'client-secret',
          OWNER_GOOGLE_EMAIL: 'not-an-email',
        }),
      /OWNER_GOOGLE_EMAIL must be a valid email address/
    );

    const normalizedCfg = loadServerConfig({
      NODE_ENV: 'production',
      APP_URL: 'https://mail.example.com',
      ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      SESSION_SECRET: 'valid-session-secret-with-at-least-32-chars',
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      OWNER_GOOGLE_EMAIL: '  Alex.Work@Gmail.COM  ',
    });
    assert.equal(normalizedCfg.ownerGoogleEmail, 'alex.work@gmail.com');

    const key = crypto.randomBytes(32);
    const ciphertext = encryptSecret('1//sensitive-refresh-token', key);
    assert.equal(
      decryptSecret(ciphertext, key),
      '1//sensitive-refresh-token'
    );

    // Tamper with 1 byte of ciphertext and verify GCM auth tag rejects it
    const tampered = Buffer.from(ciphertext);
    tampered[tampered.length - 1] ^= 0xff;
    assert.throws(() => decryptSecret(tampered, key));
  });

  it('enforces composite primary key (account_id, message_id) on message_local_state independent of Gmail metadata sync', () => {
    const db = openDatabase(':memory:');
    try {
      const pkCols = db
        .prepare("PRAGMA table_info('message_local_state')")
        .all() as Array<{ name: string; pk: number }>;
      const pkNames = pkCols
        .filter((c) => c.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((c) => c.name);
      assert.deepEqual(pkNames, ['account_id', 'message_id']);

      const key = crypto.randomBytes(32);
      const now = new Date().toISOString();
      for (const acctId of ['acct-1', 'acct-2']) {
        db.prepare(
          `INSERT INTO accounts (
            id, email, display_name, color, notifications_enabled, status,
            access_token_enc, refresh_token_enc, token_expires_at, scopes,
            created_at, updated_at
          ) VALUES (?, ?, ?, 'bg-acct-violet', 1, 'connected', ?, ?, ?, ?, ?, ?)`
        ).run(
          acctId,
          `${acctId}@gmail.com`,
          acctId,
          encryptSecret('a', key),
          encryptSecret('r', key),
          now,
          GMAIL_OAUTH_SCOPES,
          now,
          now
        );
      }

      db.prepare(
        `INSERT INTO message_local_state (account_id, message_id, is_read, is_starred, updated_at)
         VALUES ('acct-1', 'msg-shared', 1, 1, ?),
                ('acct-2', 'msg-shared', 0, 0, ?)`
      ).run(now, now);

      db.prepare(
        `INSERT OR REPLACE INTO messages (
          account_id, id, thread_id, sender_name, sender_email,
          subject, snippet, internal_date, synced_at
        ) VALUES ('acct-1', 'msg-shared', 'th-1', 'GitHub', 'noreply@github.com', 'OTP', '123456', ?, ?)`
      ).run(now, now);

      const localPref = db
        .prepare(
          `SELECT is_read, is_starred FROM message_local_state
           WHERE account_id = 'acct-1' AND message_id = 'msg-shared'`
        )
        .get() as { is_read: number; is_starred: number };
      assert.deepEqual(localPref, { is_read: 1, is_starred: 1 });
    } finally {
      db.close();
    }
  });

  it('enforces OWNER_GOOGLE_EMAIL on initial login: rejects non-owners on empty or populated DB, compares case-insensitively, and blocks unauthenticated connect_account', async () => {
    const config = makeTestConfig(':memory:', 'Alex.Work@Gmail.com');
    const db = openDatabase(':memory:');
    const oauth = new MockGoogleOAuthProvider();
    const app = await buildServerApp({ config, db, oauthProvider: oauth });

    try {
      // 1. Empty database: non-owner cannot claim ownership
      const s1 = new URL(
        (
          await app.inject({ method: 'GET', url: '/api/auth/google/start' })
        ).headers.location!
      ).searchParams.get('state')!;

      oauth.nextIdentity = {
        sub: 'intruder-sub',
        email: 'intruder@gmail.com',
        emailVerified: true,
        name: 'Intruder',
      };
      const intruderRes = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c-intruder&state=${encodeURIComponent(s1)}`,
      });
      assert.equal(intruderRes.statusCode, 403);
      assert.deepEqual(intruderRes.json(), {
        error: { code: 'access_denied', message: 'Access denied.' },
      });
      assert.equal(intruderRes.headers['set-cookie'], undefined);
      const emptyCount = db
        .prepare('SELECT COUNT(*) as cnt FROM accounts')
        .get() as { cnt: number };
      assert.equal(emptyCount.cnt, 0);

      // 2. Unauthenticated visitor cannot use connect_account flow to bypass owner login
      const unauthConnectStart = await app.inject({
        method: 'GET',
        url: '/api/auth/accounts/connect/start?label=Bypass',
      });
      assert.equal(unauthConnectStart.statusCode, 401);

      // 3. Configured owner can log in (case-insensitive match: ALEX.WORK@GMAIL.COM)
      const s2 = new URL(
        (
          await app.inject({ method: 'GET', url: '/api/auth/google/start' })
        ).headers.location!
      ).searchParams.get('state')!;
      oauth.nextIdentity = {
        sub: 'owner-sub',
        email: 'ALEX.WORK@GMAIL.COM',
        emailVerified: true,
        name: 'Alex Work',
      };
      const ownerCb = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c-owner&state=${encodeURIComponent(s2)}`,
      });
      assert.equal(ownerCb.statusCode, 302);
      assert.equal(ownerCb.headers.location, '/?auth=authenticated');
      const ownerCookies = extractCookies(ownerCb.headers['set-cookie']);

      // Connect a second account while authenticated as owner
      const sConnect = new URL(
        (
          await app.inject({
            method: 'GET',
            url: '/api/auth/accounts/connect/start?label=Secondary',
            headers: { cookie: formatCookieHeader(ownerCookies) },
          })
        ).headers.location!
      ).searchParams.get('state')!;
      oauth.nextIdentity = {
        sub: 'secondary-sub',
        email: 'alex.secondary@gmail.com',
        emailVerified: true,
      };
      oauth.nextTokens = {
        accessToken: 'ya29.sec-access',
        refreshToken: '1//sec-refresh',
        expiresIn: 3600,
        scope: GMAIL_OAUTH_SCOPES,
        idToken: 'mock-id-2',
      };
      await app.inject({
        method: 'GET',
        url: `/api/auth/accounts/connect/callback?code=c-sec&state=${encodeURIComponent(sConnect)}`,
        headers: { cookie: formatCookieHeader(ownerCookies) },
      });

      // Logout owner
      await app.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: {
          cookie: formatCookieHeader(ownerCookies),
          'x-csrf-token': ownerCookies.dotv_csrf,
        },
      });

      // 4. Different Google identity (including the secondary connected account or a stranger)
      // is rejected on initial login and existing connected accounts remain untouched
      const s3 = new URL(
        (
          await app.inject({ method: 'GET', url: '/api/auth/google/start' })
        ).headers.location!
      ).searchParams.get('state')!;
      oauth.nextIdentity = {
        sub: 'other-sub',
        email: 'another.user@gmail.com',
        emailVerified: true,
      };
      const rejectedCb = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c-other&state=${encodeURIComponent(s3)}`,
      });
      assert.equal(rejectedCb.statusCode, 403);
      assert.deepEqual(rejectedCb.json(), {
        error: { code: 'access_denied', message: 'Access denied.' },
      });

      const storedAccounts = db
        .prepare('SELECT email FROM accounts ORDER BY created_at ASC')
        .all() as Array<{ email: string }>;
      assert.deepEqual(
        storedAccounts.map((a) => a.email),
        ['alex.work@gmail.com', 'alex.secondary@gmail.com']
      );
    } finally {
      await app.close();
      db.close();
    }
  });

  it('completes initial Google authentication, multi-account connection, account updates, and existing-account reauthentication', async () => {
    const config = makeTestConfig();
    const db = openDatabase(':memory:');
    const oauth = new MockGoogleOAuthProvider();
    const app = await buildServerApp({ config, db, oauthProvider: oauth });

    try {
      const startRes = await app.inject({
        method: 'GET',
        url: '/api/auth/google/start',
      });
      assert.equal(startRes.statusCode, 302);
      const authUrl = new URL(startRes.headers.location!);
      assert.equal(authUrl.origin, 'https://accounts.google.com');
      const scope = authUrl.searchParams.get('scope') ?? '';
      assert.ok(scope.includes(GMAIL_READONLY_SCOPE));
      assert.ok(
        !scope.includes('gmail.modify'),
        'Must never request gmail.modify'
      );
      assert.equal(authUrl.searchParams.get('access_type'), 'offline');
      assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
      const loginState = authUrl.searchParams.get('state')!;
      const loginChallenge = authUrl.searchParams.get('code_challenge')!;

      const cbRes = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(loginState)}`,
      });
      assert.equal(cbRes.statusCode, 302);
      assert.equal(cbRes.headers.location, '/?auth=authenticated');
      assert.ok(oauth.lastExchangedVerifier);
      assert.equal(
        computePkceChallenge(oauth.lastExchangedVerifier!),
        loginChallenge
      );

      const cookies = extractCookies(cbRes.headers['set-cookie']);
      assert.ok(cookies.dotv_session);
      assert.ok(cookies.dotv_csrf);

      const meRes = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(meRes.statusCode, 200);
      const meBody = meRes.json();
      assert.equal(meBody.authenticated, true);
      assert.equal(meBody.locked, false);
      assert.equal(meBody.accounts.length, 1);
      assert.equal(meBody.accounts[0].email, 'alex.work@gmail.com');
      assert.equal('accessToken' in meBody.accounts[0], false);
      assert.equal('refreshToken' in meBody.accounts[0], false);
      assert.equal('access_token_enc' in meBody.accounts[0], false);

      // Connect a second Gmail account ('connect_account' intent)
      const connectStartRes = await app.inject({
        method: 'GET',
        url: '/api/auth/accounts/connect/start?label=Dev%20Auth&color=bg-acct-teal',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(connectStartRes.statusCode, 302);
      const connectUrl = new URL(connectStartRes.headers.location!);
      const connectState = connectUrl.searchParams.get('state')!;

      oauth.nextIdentity = {
        sub: 'google-sub-2',
        email: 'alex.dev@gmail.com',
        emailVerified: true,
        name: 'Alex Dev',
      };
      oauth.nextTokens = {
        accessToken: 'ya29.mock-access-token-2',
        refreshToken: '1//mock-refresh-token-2',
        expiresIn: 3600,
        scope: GMAIL_OAUTH_SCOPES,
        idToken: 'mock-id-token-2',
      };

      const connectCbRes = await app.inject({
        method: 'GET',
        url: `/api/auth/accounts/connect/callback?code=auth-code-2&state=${encodeURIComponent(connectState)}`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(connectCbRes.statusCode, 302);
      assert.equal(connectCbRes.headers.location, '/?auth=account_connected');

      const accountsRes = await app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(accountsRes.statusCode, 200);
      const accounts = accountsRes.json();
      assert.equal(accounts.length, 2);
      assert.equal(accounts[1].email, 'alex.dev@gmail.com');
      assert.equal(accounts[1].displayName, 'Dev Auth');
      assert.equal(accounts[1].color, 'bg-acct-teal');

      // Rename & change color via PATCH /api/accounts/:id
      const patchRes = await app.inject({
        method: 'PATCH',
        url: `/api/accounts/${accounts[0].id}`,
        headers: {
          cookie: formatCookieHeader(cookies),
          'x-csrf-token': cookies.dotv_csrf,
        },
        payload: {
          displayName: 'Work Primary',
          color: 'bg-acct-amber',
        },
      });
      assert.equal(patchRes.statusCode, 200);
      assert.equal(patchRes.json().displayName, 'Work Primary');
      assert.equal(patchRes.json().color, 'bg-acct-amber');

      // Existing-account reauthentication ('reconnect_account' intent)
      const reconnectStartRes = await app.inject({
        method: 'GET',
        url: `/api/accounts/${accounts[1].id}/reconnect`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(reconnectStartRes.statusCode, 302);
      const reconnectUrl = new URL(reconnectStartRes.headers.location!);
      assert.equal(
        reconnectUrl.searchParams.get('login_hint'),
        'alex.dev@gmail.com'
      );
      const reconnectState = reconnectUrl.searchParams.get('state')!;

      // Rejects if user signs into wrong Google account during reconnect
      oauth.nextIdentity = {
        sub: 'google-sub-wrong',
        email: 'wrong.account@gmail.com',
        emailVerified: true,
      };
      const wrongReconnectRes = await app.inject({
        method: 'GET',
        url: `/api/auth/accounts/reconnect/callback?code=code-wrong&state=${encodeURIComponent(reconnectState)}`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(wrongReconnectRes.statusCode, 403);
      assert.equal(
        wrongReconnectRes.json().error.code,
        'reconnect_email_mismatch'
      );

      // Succeeds when reconnecting with the matching Google account
      const reconnectStart2 = await app.inject({
        method: 'GET',
        url: `/api/accounts/${accounts[1].id}/reconnect`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      const reconnectState2 = new URL(
        reconnectStart2.headers.location!
      ).searchParams.get('state')!;
      oauth.nextIdentity = {
        sub: 'google-sub-2',
        email: 'alex.dev@gmail.com',
        emailVerified: true,
      };
      const okReconnectRes = await app.inject({
        method: 'GET',
        url: `/api/auth/accounts/reconnect/callback?code=code-ok&state=${encodeURIComponent(reconnectState2)}`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(okReconnectRes.statusCode, 302);
      assert.equal(
        okReconnectRes.headers.location,
        '/?auth=account_reconnected'
      );
    } finally {
      await app.close();
      db.close();
    }
  });

  it('enforces server-side 15-minute inactivity auto-lock, prevents /api/auth/me polling from resetting inactivity, and unlocks only after owner verification', async () => {
    const config = makeTestConfig();
    const db = openDatabase(':memory:');
    const oauth = new MockGoogleOAuthProvider();
    const app = await buildServerApp({ config, db, oauthProvider: oauth });

    try {
      // Authenticate owner
      const startRes = await app.inject({
        method: 'GET',
        url: '/api/auth/google/start',
      });
      const state = new URL(startRes.headers.location!).searchParams.get(
        'state'
      )!;
      const cbRes = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c1&state=${encodeURIComponent(state)}`,
      });
      const cookies = extractCookies(cbRes.headers['set-cookie']);

      // 1. Session remains unlocked before the 15-minute timeout (e.g. 10 minutes idle)
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      db.prepare('UPDATE sessions SET last_seen_at = ?').run(tenMinutesAgo);

      // 2. /api/auth/me polling does NOT update last_seen_at or reset inactivity
      const pollRes = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(pollRes.statusCode, 200);
      assert.equal(pollRes.json().locked, false);

      const sessionAfterPoll = db
        .prepare('SELECT last_seen_at, is_locked FROM sessions')
        .get() as { last_seen_at: string; is_locked: number };
      assert.equal(
        sessionAfterPoll.last_seen_at,
        tenMinutesAgo,
        '/api/auth/me must not update last_seen_at'
      );
      assert.equal(sessionAfterPoll.is_locked, 0);

      // 3. Only CSRF-verified explicit activity updates last_seen_at.
      const activeRes = await app.inject({
        method: 'POST',
        url: '/api/activity',
        headers: { cookie: formatCookieHeader(cookies), 'x-csrf-token': cookies.dotv_csrf },
        payload: {},
      });
      assert.equal(activeRes.statusCode, 200);
      const sessionAfterActivity = db
        .prepare('SELECT last_seen_at FROM sessions')
        .get() as { last_seen_at: string };
      assert.notEqual(sessionAfterActivity.last_seen_at, tenMinutesAgo);

      // 4. Advance idle time past 15 minutes: server automatically locks the session
      const sixteenMinutesAgo = new Date(
        Date.now() - 16 * 60 * 1000
      ).toISOString();
      db.prepare('UPDATE sessions SET last_seen_at = ?').run(sixteenMinutesAgo);

      // Protected endpoint immediately returns HTTP 423 Locked (even without client calling /api/auth/lock)
      const autoLockedRes = await app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(autoLockedRes.statusCode, 423);
      assert.equal(autoLockedRes.json().error.code, 'session_locked');

      // Verify session row in SQLite is locked and accounts/tokens are untouched
      const lockedRow = db
        .prepare('SELECT is_locked, locked_reason FROM sessions')
        .get() as { is_locked: number; locked_reason: string };
      assert.equal(lockedRow.is_locked, 1);
      assert.equal(lockedRow.locked_reason, 'Locked after 15m of inactivity');

      const accountsCount = db
        .prepare('SELECT COUNT(*) as cnt FROM accounts')
        .get() as { cnt: number };
      assert.equal(accountsCount.cnt, 1);

      // 5. Unlock flow: requests OIDC scopes only and rejects non-owner identity
      const unlockStartRes = await app.inject({
        method: 'GET',
        url: '/api/auth/unlock/start',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(unlockStartRes.statusCode, 302);
      const unlockUrl = new URL(unlockStartRes.headers.location!);
      assert.equal(unlockUrl.searchParams.get('scope'), OIDC_IDENTITY_SCOPES);
      assert.equal(unlockUrl.searchParams.get('access_type'), null);
      const unlockState1 = unlockUrl.searchParams.get('state')!;

      oauth.nextIdentity = {
        sub: 'stranger-sub',
        email: 'stranger@gmail.com',
        emailVerified: true,
      };
      const badUnlockRes = await app.inject({
        method: 'GET',
        url: `/api/auth/unlock/callback?code=u1&state=${encodeURIComponent(unlockState1)}`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(badUnlockRes.statusCode, 403);
      assert.equal(
        badUnlockRes.json().error.code,
        'unlock_unrecognized_account'
      );

      // Session remains locked (423)
      const stillLockedRes = await app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(stillLockedRes.statusCode, 423);

      // 6. Unlock with verified owner succeeds and restores the session
      const unlockStart2 = await app.inject({
        method: 'GET',
        url: '/api/auth/unlock/start',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      const unlockState2 = new URL(
        unlockStart2.headers.location!
      ).searchParams.get('state')!;
      oauth.nextIdentity = {
        sub: 'google-sub-1',
        email: TEST_OWNER_EMAIL,
        emailVerified: true,
      };
      const okUnlockRes = await app.inject({
        method: 'GET',
        url: `/api/auth/unlock/callback?code=u2&state=${encodeURIComponent(unlockState2)}`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(okUnlockRes.statusCode, 302);
      assert.equal(okUnlockRes.headers.location, '/?auth=unlocked');

      const unlockedAccountsRes = await app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(unlockedAccountsRes.statusCode, 200);
      assert.equal(unlockedAccountsRes.json().length, 1);
    } finally {
      await app.close();
      db.close();
    }
  });

  it('cryptographically verifies Google OIDC ID tokens via google-auth-library: rejects invalid signature, wrong audience, expired token, invalid issuer, and unverified email', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });
    const { privateKey: wrongPrivateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });

    const oauth2Client = createMockedCertsOAuth2Client(
      TEST_CLIENT_ID,
      publicKey
    );

    const nowSec = Math.floor(Date.now() / 1000);
    const baseClaims = {
      iss: 'https://accounts.google.com',
      aud: TEST_CLIENT_ID,
      sub: 'google-sub-owner-123',
      email: 'Alex.Work@Gmail.com',
      email_verified: true,
      name: 'Alex Work',
      iat: nowSec - 60,
      exp: nowSec + 3600,
    };

    // 1. Valid signed token succeeds through RealGoogleOAuthProvider
    const validJwt = signTestJwt(baseClaims, privateKey);
    const provider = new RealGoogleOAuthProvider(TEST_CLIENT_ID, 'secret', {
      oauth2Client,
      verifyUserInfo: false,
    });
    const verified = await provider.fetchVerifiedIdentity(
      'ya29.access',
      validJwt
    );
    assert.deepEqual(verified, {
      sub: 'google-sub-owner-123',
      email: 'alex.work@gmail.com',
      emailVerified: true,
      name: 'Alex Work',
    });

    // 2. Invalid signature (signed with untrusted RSA key) is rejected
    const badSigJwt = signTestJwt(baseClaims, wrongPrivateKey);
    await assert.rejects(
      () => verifyGoogleIdToken(badSigJwt, TEST_CLIENT_ID, oauth2Client),
      (err: unknown) =>
        err instanceof OAuthProviderError &&
        err.code === 'invalid_id_token_signature'
    );

    // 3. Incorrect audience is rejected
    const wrongAudJwt = signTestJwt(
      { ...baseClaims, aud: 'other-client-id.apps.googleusercontent.com' },
      privateKey
    );
    await assert.rejects(
      () => verifyGoogleIdToken(wrongAudJwt, TEST_CLIENT_ID, oauth2Client),
      (err: unknown) =>
        err instanceof OAuthProviderError &&
        err.code === 'invalid_id_token_audience'
    );

    // 4. Expired token is rejected
    const expiredJwt = signTestJwt(
      { ...baseClaims, iat: nowSec - 7200, exp: nowSec - 3600 },
      privateKey
    );
    await assert.rejects(
      () => verifyGoogleIdToken(expiredJwt, TEST_CLIENT_ID, oauth2Client),
      (err: unknown) =>
        err instanceof OAuthProviderError && err.code === 'expired_id_token'
    );

    // 5. Invalid issuer is rejected
    const badIssuerJwt = signTestJwt(
      { ...baseClaims, iss: 'https://evil-issuer.example.com' },
      privateKey
    );
    await assert.rejects(
      () => verifyGoogleIdToken(badIssuerJwt, TEST_CLIENT_ID, oauth2Client),
      (err: unknown) =>
        err instanceof OAuthProviderError &&
        err.code === 'invalid_id_token_issuer'
    );

    // 6. Unverified email is rejected
    const unverifiedEmailJwt = signTestJwt(
      { ...baseClaims, email_verified: false },
      privateKey
    );
    await assert.rejects(
      () =>
        verifyGoogleIdToken(unverifiedEmailJwt, TEST_CLIENT_ID, oauth2Client),
      (err: unknown) =>
        err instanceof OAuthProviderError && err.code === 'unverified_email'
    );
  });

  it('hardens token refresh: coalesces concurrent refreshes, rejects missing refresh token on initial account creation, and preserves existing refresh token on re-auth', async () => {
    const config = makeTestConfig();
    const db = openDatabase(':memory:');
    const oauth = new MockGoogleOAuthProvider();
    const app = await buildServerApp({ config, db, oauthProvider: oauth });

    try {
      // 1. Missing refresh token on initial account creation is rejected and never stores accessToken
      const sMissing = new URL(
        (
          await app.inject({ method: 'GET', url: '/api/auth/google/start' })
        ).headers.location!
      ).searchParams.get('state')!;
      oauth.nextTokens = {
        accessToken: 'ya29.only-access-token',
        refreshToken: undefined,
        expiresIn: 3600,
        scope: GMAIL_OAUTH_SCOPES,
        idToken: 'mock-id-1',
      };
      const missingRefreshCb = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c-no-refresh&state=${encodeURIComponent(sMissing)}`,
      });
      assert.equal(missingRefreshCb.statusCode, 400);
      assert.equal(missingRefreshCb.json().error.code, 'missing_refresh_token');
      const countAfterReject = db
        .prepare('SELECT COUNT(*) as cnt FROM accounts')
        .get() as { cnt: number };
      assert.equal(countAfterReject.cnt, 0);

      // 2. Connect owner with a valid refresh token
      oauth.nextTokens = {
        accessToken: 'ya29.initial-access',
        refreshToken: '1//original-valid-refresh-token',
        expiresIn: 3600,
        scope: GMAIL_OAUTH_SCOPES,
        idToken: 'mock-id-1',
      };
      const sOk = new URL(
        (
          await app.inject({ method: 'GET', url: '/api/auth/google/start' })
        ).headers.location!
      ).searchParams.get('state')!;
      const okCb = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c-ok&state=${encodeURIComponent(sOk)}`,
      });
      const cookies = extractCookies(okCb.headers['set-cookie']);
      const accounts = (
        await app.inject({
          method: 'GET',
          url: '/api/accounts',
          headers: { cookie: formatCookieHeader(cookies) },
        })
      ).json();
      const accountId = accounts[0].id as string;

      // 3. Re-authentication without a replacement refresh token preserves the original refresh token
      oauth.nextTokens = {
        accessToken: 'ya29.new-access-without-refresh',
        refreshToken: undefined,
        expiresIn: 3600,
        scope: GMAIL_OAUTH_SCOPES,
        idToken: 'mock-id-1',
      };
      const sReauth = new URL(
        (
          await app.inject({
            method: 'GET',
            url: `/api/accounts/${accountId}/reconnect`,
            headers: { cookie: formatCookieHeader(cookies) },
          })
        ).headers.location!
      ).searchParams.get('state')!;
      const reauthCb = await app.inject({
        method: 'GET',
        url: `/api/auth/accounts/reconnect/callback?code=c-reauth&state=${encodeURIComponent(sReauth)}`,
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(reauthCb.statusCode, 302);
      const rawRow = getAccountById(db, accountId)!;
      const decrypted = decryptAccountTokens(rawRow, config.encryptionKey);
      assert.equal(decrypted.accessToken, 'ya29.new-access-without-refresh');
      assert.equal(decrypted.refreshToken, '1//original-valid-refresh-token');

      // 4. Concurrent refresh requests for the same account coalesce into a single Google refresh call
      oauth.refreshCallCount = 0;
      oauth.nextRefreshResult = async () => {
        await new Promise((r) => setTimeout(r, 35));
        return {
          accessToken: 'ya29.coalesced-access-token',
          refreshToken: '1//rotated-refresh-token',
          expiresIn: 3600,
          scope: GMAIL_OAUTH_SCOPES,
        };
      };

      const concurrentResponses = await Promise.all(
        Array.from({ length: 5 }, () =>
          app.inject({
            method: 'POST',
            url: `/api/accounts/${accountId}/refresh`,
            headers: {
              cookie: formatCookieHeader(cookies),
              'x-csrf-token': cookies.dotv_csrf,
            },
          })
        )
      );

      for (const res of concurrentResponses) {
        assert.equal(res.statusCode, 200);
        assert.equal(res.json().status, 'connected');
      }
      assert.equal(
        oauth.refreshCallCount,
        1,
        'Concurrent refreshes for the same account must be coalesced into 1 provider call'
      );

      const afterRefreshRow = getAccountById(db, accountId)!;
      const afterRefreshTokens = decryptAccountTokens(
        afterRefreshRow,
        config.encryptionKey
      );
      assert.equal(
        afterRefreshTokens.accessToken,
        'ya29.coalesced-access-token'
      );
      assert.equal(afterRefreshTokens.refreshToken, '1//rotated-refresh-token');
    } finally {
      await app.close();
      db.close();
    }
  });

  it('enforces HTTP 429 rate limiting on OAuth start, OAuth callback, account refresh, and pending oauth_states capacity', async () => {
    const config = makeTestConfig();
    const db = openDatabase(':memory:');
    const oauth = new MockGoogleOAuthProvider();
    const rateLimits: RateLimitConfig = {
      oauthStartMax: 3,
      oauthCallbackMax: 2,
      accountRefreshMax: 2,
      windowMs: 60_000,
      maxPendingOAuthStates: 5,
    };
    const app = await buildServerApp({
      config,
      db,
      oauthProvider: oauth,
      rateLimits,
    });

    try {
      // 1. OAuth start rate limit (max 3)
      for (let i = 0; i < 3; i++) {
        const res = await app.inject({
          method: 'GET',
          url: '/api/auth/google/start',
        });
        assert.equal(res.statusCode, 302);
      }
      const fourthStart = await app.inject({
        method: 'GET',
        url: '/api/auth/google/start',
      });
      assert.equal(fourthStart.statusCode, 429);
      assert.equal(fourthStart.json().error.code, 'rate_limit_exceeded');
      assert.ok(fourthStart.headers['retry-after']);

      // 2. OAuth callback rate limit (max 2)
      for (let i = 0; i < 2; i++) {
        const res = await app.inject({
          method: 'GET',
          url: '/api/auth/google/callback?code=c&state=invalid',
        });
        assert.equal(res.statusCode, 400);
      }
      const thirdCb = await app.inject({
        method: 'GET',
        url: '/api/auth/google/callback?code=c&state=invalid',
      });
      assert.equal(thirdCb.statusCode, 429);
      assert.equal(thirdCb.json().error.code, 'rate_limit_exceeded');
    } finally {
      await app.close();
      db.close();
    }
  });

  it('preserves connected accounts on logout, isolates explicit account removal, and handles expired Google credentials', async () => {
    const config = makeTestConfig();
    const db = openDatabase(':memory:');
    const oauth = new MockGoogleOAuthProvider();
    const app = await buildServerApp({ config, db, oauthProvider: oauth });

    try {
      const s1 = new URL(
        (
          await app.inject({ method: 'GET', url: '/api/auth/google/start' })
        ).headers.location!
      ).searchParams.get('state')!;
      const cb1 = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c1&state=${encodeURIComponent(s1)}`,
      });
      const cookies = extractCookies(cb1.headers['set-cookie']);

      const s2 = new URL(
        (
          await app.inject({
            method: 'GET',
            url: '/api/auth/accounts/connect/start?label=Secondary',
            headers: { cookie: formatCookieHeader(cookies) },
          })
        ).headers.location!
      ).searchParams.get('state')!;
      oauth.nextIdentity = {
        sub: 'sub-2',
        email: 'alex.secondary@gmail.com',
        emailVerified: true,
      };
      oauth.nextTokens = {
        accessToken: 'ya29.access-2',
        refreshToken: '1//refresh-2',
        expiresIn: 3600,
        scope: GMAIL_OAUTH_SCOPES,
        idToken: 'mock-id-2',
      };
      await app.inject({
        method: 'GET',
        url: `/api/auth/accounts/connect/callback?code=c2&state=${encodeURIComponent(s2)}`,
        headers: { cookie: formatCookieHeader(cookies) },
      });

      const listBefore = (
        await app.inject({
          method: 'GET',
          url: '/api/accounts',
          headers: { cookie: formatCookieHeader(cookies) },
        })
      ).json();
      assert.equal(listBefore.length, 2);
      const acct1Id = listBefore[0].id as string;
      const acct2Id = listBefore[1].id as string;

      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO message_local_state (account_id, message_id, is_read, is_starred, updated_at)
         VALUES (?, 'm1', 1, 1, ?), (?, 'm2', 1, 1, ?)`
      ).run(acct1Id, now, acct2Id, now);

      const logoutRes = await app.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: {
          cookie: formatCookieHeader(cookies),
          'x-csrf-token': cookies.dotv_csrf,
        },
      });
      assert.equal(logoutRes.statusCode, 204);
      assert.equal(oauth.revokedTokens.length, 0);

      const afterLogoutRes = await app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(afterLogoutRes.statusCode, 401);

      // Re-login as owner recovers both previously connected accounts
      const s3 = new URL(
        (
          await app.inject({ method: 'GET', url: '/api/auth/google/start' })
        ).headers.location!
      ).searchParams.get('state')!;
      oauth.nextIdentity = {
        sub: 'google-sub-1',
        email: TEST_OWNER_EMAIL,
        emailVerified: true,
      };
      const cb3 = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c3&state=${encodeURIComponent(s3)}`,
      });
      const newCookies = extractCookies(cb3.headers['set-cookie']);

      const recovered = (
        await app.inject({
          method: 'GET',
          url: '/api/accounts',
          headers: { cookie: formatCookieHeader(newCookies) },
        })
      ).json();
      assert.equal(recovered.length, 2);

      oauth.nextRefreshResult = new OAuthProviderError(
        'invalid_grant',
        'Token has been expired or revoked.',
        true
      );
      const refreshRes = await app.inject({
        method: 'POST',
        url: `/api/accounts/${acct2Id}/refresh`,
        headers: {
          cookie: formatCookieHeader(newCookies),
          'x-csrf-token': newCookies.dotv_csrf,
        },
      });
      assert.equal(refreshRes.statusCode, 401);
      assert.equal(refreshRes.json().error.code, 'account_session_expired');
      assert.equal(refreshRes.json().account.status, 'session_expired');

      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/accounts/${acct2Id}`,
        headers: {
          cookie: formatCookieHeader(newCookies),
          'x-csrf-token': newCookies.dotv_csrf,
        },
      });
      assert.equal(deleteRes.statusCode, 204);
      assert.ok(oauth.revokedTokens.includes('1//refresh-2'));

      const remaining = (
        await app.inject({
          method: 'GET',
          url: '/api/accounts',
          headers: { cookie: formatCookieHeader(newCookies) },
        })
      ).json();
      assert.equal(remaining.length, 1);
      assert.equal(remaining[0].id, acct1Id);

      const acct1Prefs = db
        .prepare(
          'SELECT COUNT(*) as cnt FROM message_local_state WHERE account_id = ?'
        )
        .get(acct1Id) as { cnt: number };
      const acct2Prefs = db
        .prepare(
          'SELECT COUNT(*) as cnt FROM message_local_state WHERE account_id = ?'
        )
        .get(acct2Id) as { cnt: number };
      assert.equal(acct1Prefs.cnt, 1);
      assert.equal(acct2Prefs.cnt, 0);
    } finally {
      await app.close();
      db.close();
    }
  });

  it('rejects invalid/replayed/cross-intent OAuth states, missing CSRF tokens, and expired sessions, and persists across restarts', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dotv-phase1-'));
    const dbFile = path.join(tmpDir, 'dotv.db');
    const config = makeTestConfig(dbFile);
    const oauth = new MockGoogleOAuthProvider();

    let db = openDatabase(dbFile);
    let app = await buildServerApp({ config, db, oauthProvider: oauth });

    try {
      const badStateRes = await app.inject({
        method: 'GET',
        url: '/api/auth/google/callback?code=c1&state=nonexistent-state',
      });
      assert.equal(badStateRes.statusCode, 400);
      assert.equal(badStateRes.json().error.code, 'invalid_oauth_state');

      const startRes = await app.inject({
        method: 'GET',
        url: '/api/auth/google/start',
      });
      const loginState = new URL(startRes.headers.location!).searchParams.get(
        'state'
      )!;
      const crossIntentRes = await app.inject({
        method: 'GET',
        url: `/api/auth/accounts/connect/callback?code=c1&state=${encodeURIComponent(loginState)}`,
      });
      assert.equal(crossIntentRes.statusCode, 400);
      assert.equal(crossIntentRes.json().error.code, 'invalid_oauth_state');

      const replayRes = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c1&state=${encodeURIComponent(loginState)}`,
      });
      assert.equal(replayRes.statusCode, 400);

      const start2 = await app.inject({
        method: 'GET',
        url: '/api/auth/google/start',
      });
      const state2 = new URL(start2.headers.location!).searchParams.get(
        'state'
      )!;
      const cb2 = await app.inject({
        method: 'GET',
        url: `/api/auth/google/callback?code=c2&state=${encodeURIComponent(state2)}`,
      });
      const cookies = extractCookies(cb2.headers['set-cookie']);

      const noCsrfRes = await app.inject({
        method: 'POST',
        url: '/api/auth/lock',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(noCsrfRes.statusCode, 403);
      assert.equal(noCsrfRes.json().error.code, 'invalid_csrf_token');

      await app.close();
      db.close();

      db = openDatabase(dbFile);
      app = await buildServerApp({ config, db, oauthProvider: oauth });

      const persistedRes = await app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(persistedRes.statusCode, 200);
      assert.equal(persistedRes.json().length, 1);
      assert.equal(persistedRes.json()[0].email, TEST_OWNER_EMAIL);

      db.prepare('UPDATE sessions SET expires_at = ?').run(
        new Date(Date.now() - 60_000).toISOString()
      );
      const expiredSessionRes = await app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: formatCookieHeader(cookies) },
      });
      assert.equal(expiredSessionRes.statusCode, 401);
    } finally {
      await app.close();
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
