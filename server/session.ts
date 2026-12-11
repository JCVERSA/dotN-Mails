import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  generateRandomToken,
  hashToken,
  timingSafeEqualString,
} from './crypto';
import type { DatabaseInstance } from './db';

export const SESSION_COOKIE_NAME = 'dotv_session';
export const CSRF_COOKIE_NAME = 'dotv_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';
export const DEFAULT_AUTO_LOCK_MINUTES = 15;

const REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SHORT_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface SessionRecord {
  id: string; // sha256(rawSessionToken)
  csrfTokenHash: string;
  authVersion: number;
  isLocked: boolean;
  lockedReason: string | null;
  rememberSession: boolean;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

interface RawSessionRow {
  id: string;
  csrf_token_hash: string;
  auth_version: number;
  is_locked: number;
  locked_reason: string | null;
  remember_session: number;
  created_at: string;
  expires_at: string;
  last_seen_at: string;
}

function mapRow(row: RawSessionRow): SessionRecord {
  return {
    id: row.id,
    csrfTokenHash: row.csrf_token_hash,
    authVersion: row.auth_version,
    isLocked: row.is_locked === 1,
    lockedReason: row.locked_reason,
    rememberSession: row.remember_session === 1,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastSeenAt: row.last_seen_at,
  };
}

/**
 * Reads the configured `autoLockMinutes` from the `settings` table in SQLite,
 * defaulting to 15 minutes if no setting has been saved.
 */
export function getConfiguredAutoLockMinutes(db: DatabaseInstance): number {
  try {
    const row = db
      .prepare('SELECT data FROM settings WHERE id = 1')
      .get() as { data: string } | undefined;
    if (!row?.data) return DEFAULT_AUTO_LOCK_MINUTES;
    const parsed = JSON.parse(row.data) as { autoLockMinutes?: unknown };
    if (
      typeof parsed.autoLockMinutes === 'number' &&
      [0, 5, 15, 30].includes(parsed.autoLockMinutes)
    ) {
      return parsed.autoLockMinutes;
    }
  } catch {
    // Fall back to 15-minute default
  }
  return DEFAULT_AUTO_LOCK_MINUTES;
}

/** Materialize expired and inactive sessions before a login epoch is sampled or checked. */
export function materializeSessionDeadlines(db: DatabaseInstance, now: Date = new Date()): void {
  const autoLockMinutes = getConfiguredAutoLockMinutes(db);
  const apply = db.transaction(() => {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
    if (autoLockMinutes > 0) {
      const cutoff = new Date(now.getTime() - autoLockMinutes * 60_000).toISOString();
      db.prepare(`UPDATE sessions SET is_locked = 1, locked_reason = ?, auth_version = auth_version + 1
        WHERE is_locked = 0 AND last_seen_at <= ?`).run(`Locked after ${autoLockMinutes}m of inactivity`, cutoff);
    }
  });
  apply();
}

export function createSession(
  db: DatabaseInstance,
  options: { rememberSession?: boolean; now?: Date } = {}
): {
  rawSessionToken: string;
  rawCsrfToken: string;
  session: SessionRecord;
} {
  const now = options.now ?? new Date();
  const remember = options.rememberSession ?? true;
  const ttlMs = remember ? REMEMBER_TTL_MS : SHORT_TTL_MS;
  const expiresAt = new Date(now.getTime() + ttlMs);

  const rawSessionToken = generateRandomToken(32);
  const rawCsrfToken = generateRandomToken(32);
  const sessionId = hashToken(rawSessionToken);
  const csrfTokenHash = hashToken(rawCsrfToken);

  const nowIso = now.toISOString();
  const expiresIso = expiresAt.toISOString();

  db.prepare(
    `INSERT INTO sessions (
      id, csrf_token_hash, is_locked, locked_reason,
      remember_session, created_at, expires_at, last_seen_at
    ) VALUES (?, ?, 0, NULL, ?, ?, ?, ?)`
  ).run(
    sessionId,
    csrfTokenHash,
    remember ? 1 : 0,
    nowIso,
    expiresIso,
    nowIso
  );

  return {
    rawSessionToken,
    rawCsrfToken,
    session: {
      id: sessionId,
      csrfTokenHash,
      authVersion: 0,
      isLocked: false,
      lockedReason: null,
      rememberSession: remember,
      createdAt: nowIso,
      expiresAt: expiresIso,
      lastSeenAt: nowIso,
    },
  };
}

export interface GetValidSessionOptions {
  now?: Date;
  /**
   * When true, updates `last_seen_at` ONLY if the session was not expired
   * and had not already exceeded the inactivity auto-lock window.
   * Passive polling (/api/auth/me), health checks, and background requests
   * must pass `touchActivity: false` so they never reset inactivity.
   */
  touchActivity?: boolean;
  /** Optional override for inactivity timeout in minutes (defaults to settings or 15). */
  autoLockMinutes?: number;
}

export function getValidSession(
  db: DatabaseInstance,
  rawSessionToken: string | undefined,
  optionsOrNow: Date | GetValidSessionOptions = {}
): SessionRecord | null {
  if (!rawSessionToken || typeof rawSessionToken !== 'string') {
    return null;
  }

  const opts: GetValidSessionOptions =
    optionsOrNow instanceof Date ? { now: optionsOrNow } : optionsOrNow;
  const now = opts.now ?? new Date();
  const touchActivity = opts.touchActivity ?? true;
  const autoLockMinutes =
    opts.autoLockMinutes ?? getConfiguredAutoLockMinutes(db);

  const sessionId = hashToken(rawSessionToken);

  // Execute lookup, expiration check, inactivity check, and activity update
  // inside a single serialized SQLite transaction to prevent races.
  const inspectTx = db.transaction((): SessionRecord | null => {
    const row = db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as RawSessionRow | undefined;

    if (!row) return null;

    if (new Date(row.expires_at).getTime() <= now.getTime()) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
      return null;
    }

    // Compare previous last_seen_at against current time BEFORE updating it
    if (row.is_locked === 0 && autoLockMinutes > 0) {
      const lastSeenMs = new Date(row.last_seen_at).getTime();
      const thresholdMs = autoLockMinutes * 60 * 1000;
      if (now.getTime() - lastSeenMs >= thresholdMs) {
        const lockReason = `Locked after ${autoLockMinutes}m of inactivity`;
        db.prepare(
          `UPDATE sessions
           SET is_locked = 1, locked_reason = ?, auth_version = auth_version + 1
           WHERE id = ?`
        ).run(lockReason, sessionId);

        return {
          ...mapRow(row),
          isLocked: true,
          authVersion: row.auth_version + 1,
          lockedReason: lockReason,
        };
      }
    }

    if (row.is_locked === 0 && touchActivity) {
      const nowIso = now.toISOString();
      db.prepare(
        'UPDATE sessions SET last_seen_at = ? WHERE id = ? AND is_locked = 0'
      ).run(nowIso, sessionId);
      return {
        ...mapRow(row),
        lastSeenAt: nowIso,
      };
    }

    return mapRow(row);
  });

  return inspectTx();
}

export function lockSessionById(
  db: DatabaseInstance,
  sessionId: string,
  reason?: string | null
): void {
  db.prepare(
    `UPDATE sessions
     SET is_locked = 1, locked_reason = ?, auth_version = auth_version + 1
     WHERE id = ?`
  ).run(reason?.trim() || 'Session locked', sessionId);
}

export function unlockSessionById(
  db: DatabaseInstance,
  sessionId: string,
  now: Date = new Date()
): void {
  db.prepare(
    `UPDATE sessions
     SET is_locked = 0, locked_reason = NULL, last_seen_at = ?, auth_version = auth_version + 1
     WHERE id = ?`
  ).run(now.toISOString(), sessionId);
}

export function deleteSessionById(
  db: DatabaseInstance,
  sessionId: string
): void {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function rotateSessionCsrfToken(
  db: DatabaseInstance,
  sessionId: string
): string {
  const rawCsrfToken = generateRandomToken(32);
  const csrfTokenHash = hashToken(rawCsrfToken);
  db.prepare('UPDATE sessions SET csrf_token_hash = ? WHERE id = ?').run(
    csrfTokenHash,
    sessionId
  );
  return rawCsrfToken;
}

export function verifyCsrfToken(
  session: SessionRecord,
  rawHeaderToken: string | undefined
): boolean {
  if (!rawHeaderToken || typeof rawHeaderToken !== 'string') {
    return false;
  }
  const candidateHash = hashToken(rawHeaderToken.trim());
  return timingSafeEqualString(session.csrfTokenHash, candidateHash);
}

export function setSessionCookies(
  reply: FastifyReply,
  params: {
    rawSessionToken: string;
    rawCsrfToken: string;
    rememberSession: boolean;
    isSecure: boolean;
  }
): void {
  const maxAgeSeconds = params.rememberSession
    ? Math.floor(REMEMBER_TTL_MS / 1000)
    : Math.floor(SHORT_TTL_MS / 1000);

  reply.setCookie(SESSION_COOKIE_NAME, params.rawSessionToken, {
    path: '/',
    httpOnly: true,
    secure: params.isSecure,
    sameSite: 'lax',
    maxAge: maxAgeSeconds,
  });

  reply.setCookie(CSRF_COOKIE_NAME, params.rawCsrfToken, {
    path: '/',
    httpOnly: false,
    secure: params.isSecure,
    sameSite: 'lax',
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookies(
  reply: FastifyReply,
  isSecure: boolean
): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
  });
  reply.clearCookie(CSRF_COOKIE_NAME, {
    path: '/',
    httpOnly: false,
    secure: isSecure,
    sameSite: 'lax',
  });
}

/**
 * Determines whether a request represents meaningful authenticated user
 * interaction (which may update `last_seen_at`) vs passive polling or
 * automatic background activity (which must NOT keep the session unlocked).
 */
export function isMeaningfulUserActivity(request: FastifyRequest): boolean {
  const urlPath = request.url.split('?')[0] ?? '';
  if (
    urlPath === '/api/health' ||
    urlPath.startsWith('/api/auth/')
  ) {
    return false;
  }
  const bgHeader = request.headers['x-background-request'];
  if (bgHeader === '1' || bgHeader === 'true') {
    return false;
  }
  return true;
}

export function readSessionFromRequest(
  db: DatabaseInstance,
  request: FastifyRequest
): SessionRecord | null {
  const rawToken = request.cookies?.[SESSION_COOKIE_NAME];
  // Inspection must not mutate activity before route and CSRF validation.
  return getValidSession(db, rawToken, { touchActivity: false });
}
