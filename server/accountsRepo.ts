import crypto from 'node:crypto';
import {
  decryptSecret,
  encryptSecret,
  generatePkcePair,
  generateRandomToken,
  hashToken,
} from './crypto';
import type { DatabaseInstance } from './db';
import { assertReadonlyMailScopes, type OAuthIntent } from './googleOAuth';

export type AccountColor =
  | 'bg-acct-violet'
  | 'bg-acct-teal'
  | 'bg-acct-amber'
  | 'bg-acct-rose';

export const ACCOUNT_COLORS: readonly AccountColor[] = [
  'bg-acct-violet',
  'bg-acct-teal',
  'bg-acct-amber',
  'bg-acct-rose',
];

export type AccountStatus = 'connected' | 'session_expired' | 'error';

export interface PublicAccount {
  id: string;
  email: string;
  displayName: string;
  color: AccountColor;
  status: AccountStatus;
  notificationsEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

interface RawAccountRow {
  id: string;
  email: string;
  display_name: string;
  color: AccountColor;
  notifications_enabled: number;
  status: AccountStatus;
  access_token_enc: Buffer;
  refresh_token_enc: Buffer;
  token_expires_at: string;
  scopes: string;
  scope_verified: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export function toPublicAccount(row: RawAccountRow): PublicAccount {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    color: row.color,
    status: row.scope_verified === 1 ? row.status : 'session_expired',
    notificationsEnabled: row.notifications_enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listPublicAccounts(db: DatabaseInstance): PublicAccount[] {
  const rows = db
    .prepare('SELECT * FROM accounts ORDER BY created_at ASC')
    .all() as RawAccountRow[];
  return rows.map(toPublicAccount);
}

export function getAccountById(
  db: DatabaseInstance,
  id: string
): RawAccountRow | null {
  const row = db
    .prepare('SELECT * FROM accounts WHERE id = ?')
    .get(id) as RawAccountRow | undefined;
  return row ?? null;
}

export function getAccountByEmail(
  db: DatabaseInstance,
  email: string
): RawAccountRow | null {
  const row = db
    .prepare('SELECT * FROM accounts WHERE lower(email) = lower(?)')
    .get(email.trim()) as RawAccountRow | undefined;
  return row ?? null;
}

function defaultLabelFromEmail(email: string, profileName?: string): string {
  if (profileName && profileName.trim().length > 0) {
    return profileName.trim().slice(0, 40);
  }
  const local = email.split('@')[0] ?? 'Inbox';
  const cleaned = local.replace(/[._-]+/g, ' ').trim();
  if (!cleaned) return 'Primary';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1, 40);
}

export class MissingRefreshTokenError extends Error {
  readonly code = 'missing_refresh_token';

  constructor(
    message = 'Google did not provide an offline refresh token for initial account connection.'
  ) {
    super(message);
    this.name = 'MissingRefreshTokenError';
  }
}

export class TooManyOAuthStatesError extends Error {
  readonly code = 'rate_limit_exceeded';

  constructor(
    message = 'Too many pending OAuth authorization requests. Please wait and try again.'
  ) {
    super(message);
    this.name = 'TooManyOAuthStatesError';
  }
}

export function upsertConnectedAccount(
  db: DatabaseInstance,
  encryptionKey: Buffer,
  params: {
    email: string;
    profileName?: string;
    preferredLabel?: string | null;
    preferredColor?: AccountColor | null;
    accessToken: string;
    refreshToken?: string;
    expiresInSeconds: number;
    scopes: string;
    now?: Date;
  }
): PublicAccount {
  assertReadonlyMailScopes(params.scopes);
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(
    now.getTime() + params.expiresInSeconds * 1000
  ).toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();

  const accessTokenEnc = encryptSecret(params.accessToken, encryptionKey);
  const existing = getAccountByEmail(db, normalizedEmail);

  if (existing) {
    if (existing.scope_verified !== 1 && !params.refreshToken) throw new MissingRefreshTokenError();
    const refreshTokenEnc = params.refreshToken
      ? encryptSecret(params.refreshToken, encryptionKey)
      : existing.refresh_token_enc;

    const nextDisplayName =
      params.preferredLabel && params.preferredLabel.trim().length > 0
        ? params.preferredLabel.trim()
        : existing.display_name;

    const nextColor = params.preferredColor ?? existing.color;

    db.prepare(
      `UPDATE accounts
       SET display_name = ?,
           color = ?,
           status = 'connected',
           access_token_enc = ?,
           refresh_token_enc = ?,
           token_expires_at = ?,
           scopes = ?,
           scope_verified = 1,
           last_error = NULL,
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextDisplayName,
      nextColor,
      accessTokenEnc,
      refreshTokenEnc,
      expiresIso,
      params.scopes,
      nowIso,
      existing.id
    );

    return toPublicAccount(getAccountById(db, existing.id)!);
  }

  // New account: strictly require a valid refresh token (never store accessToken as refreshToken)
  if (!params.refreshToken || params.refreshToken.trim().length === 0) {
    throw new MissingRefreshTokenError();
  }

  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM accounts')
    .get() as { cnt: number };
  const color: AccountColor =
    params.preferredColor ??
    ACCOUNT_COLORS[countRow.cnt % ACCOUNT_COLORS.length];

  const displayName =
    params.preferredLabel && params.preferredLabel.trim().length > 0
      ? params.preferredLabel.trim()
      : defaultLabelFromEmail(normalizedEmail, params.profileName);

  const refreshTokenEnc = encryptSecret(
    params.refreshToken.trim(),
    encryptionKey
  );
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO accounts (
      id, email, display_name, color, notifications_enabled, status,
      access_token_enc, refresh_token_enc, token_expires_at, scopes,
      last_error, created_at, updated_at, scope_verified
    ) VALUES (?, ?, ?, ?, 1, 'connected', ?, ?, ?, ?, NULL, ?, ?, 1)`
  ).run(
    id,
    normalizedEmail,
    displayName,
    color,
    accessTokenEnc,
    refreshTokenEnc,
    expiresIso,
    params.scopes,
    nowIso,
    nowIso
  );

  return toPublicAccount(getAccountById(db, id)!);
}

export function updateAccountCredentials(
  db: DatabaseInstance,
  encryptionKey: Buffer,
  params: {
    accountId: string;
    accessToken: string;
    refreshToken?: string;
    expiresInSeconds: number;
    scopes?: string;
    verifiedByOAuth?: boolean;
    now?: Date;
  }
): PublicAccount {
  const existing = getAccountById(db, params.accountId);
  if (!existing) {
    throw new Error('Account not found.');
  }
  if (existing.scope_verified !== 1 && (!params.verifiedByOAuth || !params.refreshToken)) throw new MissingRefreshTokenError();
  assertReadonlyMailScopes(params.scopes || existing.scopes);
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(
    now.getTime() + params.expiresInSeconds * 1000
  ).toISOString();

  const accessTokenEnc = encryptSecret(params.accessToken, encryptionKey);
  const refreshTokenEnc = params.refreshToken
    ? encryptSecret(params.refreshToken, encryptionKey)
    : existing.refresh_token_enc;

  db.prepare(
    `UPDATE accounts
     SET status = 'connected',
         access_token_enc = ?,
         refresh_token_enc = ?,
         token_expires_at = ?,
         scopes = ?,
         scope_verified = 1,
         last_error = NULL,
         updated_at = ?
     WHERE id = ?`
  ).run(
    accessTokenEnc,
    refreshTokenEnc,
    expiresIso,
    params.scopes || existing.scopes,
    nowIso,
    existing.id
  );

  return toPublicAccount(getAccountById(db, existing.id)!);
}

export function markAccountSessionExpired(
  db: DatabaseInstance,
  accountId: string,
  errorReason = 'Google OAuth session expired or revoked'
): PublicAccount | null {
  const existing = getAccountById(db, accountId);
  if (!existing) return null;
  db.prepare(
    `UPDATE accounts
     SET status = 'session_expired', last_error = ?, updated_at = ?
     WHERE id = ?`
  ).run(errorReason, new Date().toISOString(), accountId);
  return toPublicAccount(getAccountById(db, accountId)!);
}

export function updateAccountMetadata(
  db: DatabaseInstance,
  accountId: string,
  patch: {
    displayName?: string;
    color?: AccountColor;
    notificationsEnabled?: boolean;
  }
): PublicAccount | null {
  const existing = getAccountById(db, accountId);
  if (!existing) return null;

  const nextName =
    patch.displayName !== undefined
      ? patch.displayName.trim()
      : existing.display_name;
  const nextColor = patch.color ?? existing.color;
  const nextNotifications =
    patch.notificationsEnabled !== undefined
      ? patch.notificationsEnabled
        ? 1
        : 0
      : existing.notifications_enabled;

  db.prepare(
    `UPDATE accounts
     SET display_name = ?, color = ?, notifications_enabled = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextName,
    nextColor,
    nextNotifications,
    new Date().toISOString(),
    accountId
  );

  return toPublicAccount(getAccountById(db, accountId)!);
}

export function decryptAccountTokens(
  row: RawAccountRow,
  encryptionKey: Buffer
): { accessToken: string; refreshToken: string } {
  return {
    accessToken: decryptSecret(row.access_token_enc, encryptionKey),
    refreshToken: decryptSecret(row.refresh_token_enc, encryptionKey),
  };
}

/**
 * Deletes an account and all of its cached messages, sync cursors, and
 * local message preferences in an atomic transaction without affecting
 * any other connected account.
 */
export function removeAccountCascade(
  db: DatabaseInstance,
  accountId: string,
  encryptionKey: Buffer
): boolean {
  const removeTx = db.transaction((id: string) => {
    const account = getAccountById(db, id);
    if (!account) return false;
    db.prepare('UPDATE account_removal_epoch SET value = value + 1 WHERE id = 1').run();
    db.prepare(`INSERT INTO account_removal_markers(email_hash, removal_epoch)
      VALUES (?, (SELECT value FROM account_removal_epoch WHERE id = 1))
      ON CONFLICT(email_hash) DO UPDATE SET removal_epoch = excluded.removal_epoch`).run(accountRemovalKey(account.email, encryptionKey));
    db.prepare('DELETE FROM message_local_state WHERE account_id = ?').run(id);
    db.prepare('DELETE FROM messages WHERE account_id = ?').run(id);
    db.prepare('DELETE FROM sync_state WHERE account_id = ?').run(id);
    const res = db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
    return res.changes > 0;
  });
  return removeTx(accountId);
}

// ---------------------------------------------------------------------------
// OAuth State + PKCE store (single-use, 10-minute TTL, scoped by intent)
// ---------------------------------------------------------------------------

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_PENDING_OAUTH_STATES = 50;

export interface OAuthStateRecord {
  stateHash: string;
  intent: OAuthIntent;
  codeVerifier: string;
  redirectUri: string;
  sessionId: string | null;
  sessionAuthVersion: number | null;
  loginEpoch: number | null;
  removalEpoch: number | null;
  targetAccountId: string | null;
  accountLabel: string | null;
  accountColor: AccountColor | null;
  createdAt: string;
  expiresAt: string;
}

interface RawOAuthStateRow {
  state_hash: string;
  intent: OAuthIntent;
  code_verifier: string;
  redirect_uri: string;
  session_id: string | null;
  session_auth_version: number | null;
  login_epoch: number | null;
  removal_epoch: number | null;
  target_account_id: string | null;
  account_label: string | null;
  account_color: AccountColor | null;
  created_at: string;
  expires_at: string;
}

export function createOAuthState(
  db: DatabaseInstance,
  params: {
    intent: OAuthIntent;
    redirectUri: string;
    sessionId?: string | null;
    targetAccountId?: string | null;
    accountLabel?: string | null;
    accountColor?: AccountColor | null;
    maxPendingStates?: number;
    now?: Date;
  }
): {
  rawState: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(
    now.getTime() + OAUTH_STATE_TTL_MS
  ).toISOString();
  const maxPending = params.maxPendingStates ?? MAX_PENDING_OAUTH_STATES;

  const rawState = generateRandomToken(32);
  const stateHash = hashToken(rawState);
  const { codeVerifier, codeChallenge } = generatePkcePair();

  const createTx = db.transaction(() => {
    // Purge expired states first
    db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').run(nowIso);

    const countRow = db
      .prepare('SELECT COUNT(*) as cnt FROM oauth_states')
      .get() as { cnt: number };
    if (countRow.cnt >= maxPending) {
      throw new TooManyOAuthStatesError();
    }

    db.prepare(
      `INSERT INTO oauth_states (
        state_hash, intent, code_verifier, redirect_uri,
        session_id, target_account_id, account_label, account_color,
        created_at, expires_at, session_auth_version, login_epoch, removal_epoch
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        (SELECT auth_version FROM sessions WHERE id = ?),
        (SELECT value FROM login_security_epoch WHERE id = 1),
        (SELECT value FROM account_removal_epoch WHERE id = 1))`
    ).run(
      stateHash,
      params.intent,
      codeVerifier,
      params.redirectUri,
      params.sessionId ?? null,
      params.targetAccountId ?? null,
      params.accountLabel ?? null,
      params.accountColor ?? null,
      nowIso,
      expiresIso,
      params.sessionId ?? null
    );
  });

  createTx();

  return { rawState, codeVerifier, codeChallenge };
}

/**
 * Atomically consumes a single-use OAuth state token and verifies that
 * its intent matches `expectedIntent` and that it has not expired.
 */
export function consumeOAuthState(
  db: DatabaseInstance,
  rawState: string | undefined,
  expectedIntent: OAuthIntent,
  now: Date = new Date()
): OAuthStateRecord | null {
  if (!rawState || typeof rawState !== 'string') {
    return null;
  }
  const stateHash = hashToken(rawState.trim());

  const consumeTx = db.transaction((): RawOAuthStateRow | null => {
    const row = db
      .prepare('SELECT * FROM oauth_states WHERE state_hash = ?')
      .get(stateHash) as RawOAuthStateRow | undefined;

    if (!row) return null;

    // Always delete on first lookup so state is strictly single-use
    db.prepare('DELETE FROM oauth_states WHERE state_hash = ?').run(stateHash);

    if (new Date(row.expires_at).getTime() <= now.getTime()) {
      return null;
    }
    if (row.intent !== expectedIntent) {
      return null;
    }
    return row;
  });

  const row = consumeTx();
  if (!row) return null;

  return {
    stateHash: row.state_hash,
    intent: row.intent,
    codeVerifier: row.code_verifier,
    redirectUri: row.redirect_uri,
    sessionId: row.session_id,
    sessionAuthVersion: row.session_auth_version,
    loginEpoch: row.login_epoch,
    removalEpoch: row.removal_epoch,
    targetAccountId: row.target_account_id,
    accountLabel: row.account_label,
    accountColor: row.account_color,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

// Keyed markers avoid leaving a directly guessable hash of a removed address.
export function accountRemovalKey(email: string, encryptionKey: Buffer): string {
  return crypto.createHmac('sha256', encryptionKey).update('oauth-account-removal\0').update(email.trim().toLowerCase()).digest('hex');
}

/** Call inside the same transaction as an account-creating OAuth write. */
export function assertOAuthAccountNotRemoved(db: DatabaseInstance, email: string, removalEpoch: number | null, encryptionKey: Buffer): void {
  if (removalEpoch === null) throw new Error('oauth_account_invalidated');
  const marker = db.prepare('SELECT removal_epoch FROM account_removal_markers WHERE email_hash = ?')
    .get(accountRemovalKey(email, encryptionKey)) as { removal_epoch: number } | undefined;
  if (marker && marker.removal_epoch > removalEpoch) throw new Error('oauth_account_invalidated');
}
