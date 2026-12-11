/**
 * Typed REST client for the dotV Mails backend.
 *
 * Conventions:
 * - Same-origin `/api` by default; override with `VITE_API_BASE`.
 * - Session cookie is httpOnly — always send `credentials: 'include'`.
 * - Mutating requests include `x-csrf-token` from the session's CSRF token.
 * - Tokens are never returned by the API and never handled here.
 * - OAuth start flows are browser redirects separated into 4 distinct intents:
 *   1. `authStartUrl` -> initial application authentication (`login`)
 *   2. `connectAccountStartUrl` -> connect another Gmail account (`connect_account`)
 *   3. `reconnectUrl` -> reconnect an expired Gmail account (`reconnect_account`)
 *   4. `unlockStartUrl` -> unlock an existing locked session (`unlock`)
 */

import type {
  ApiAccount,
  ApiErrorBody,
  ApiMessageDetail,
  ListMessagesParams,
  ListMessagesResponse,
  MeResponse,
  SyncResponse,
  UpdateAccountPatch,
} from './apiTypes';
import type { AccountColor, AppSettings } from '../types';

const API_BASE: string =
  (import.meta.env?.VITE_API_BASE as string | undefined) ?? '/api';

import { classifySessionFailure, type SessionFailure } from './sessionRecovery';
let sessionFailureHandler: ((failure: SessionFailure) => void) | null = null;
export function setSessionFailureHandler(handler: typeof sessionFailureHandler): void { sessionFailureHandler = handler; }

let cachedCsrfToken: string | null = null;

export function setCsrfToken(token: string | null | undefined): void {
  cachedCsrfToken = token ?? null;
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return cachedCsrfToken;
  const match = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('dotv_csrf='));
  if (match) {
    return decodeURIComponent(match.slice('dotv_csrf='.length));
  }
  return cachedCsrfToken;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly account?: ApiAccount | null;

  constructor(
    status: number,
    code: string,
    message: string,
    account?: ApiAccount | null
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.account = account;
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const err = (value as Record<string, unknown>).error;
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as Record<string, unknown>).code === 'string' &&
    typeof (err as Record<string, unknown>).message === 'string'
  );
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
  };

  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = readCsrfCookie();
    if (csrf) {
      headers['x-csrf-token'] = csrf;
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        ...headers,
        ...((init?.headers as Record<string, string> | undefined) ?? {}),
      },
    });
  } catch {
    throw new ApiError(0, 'network_error', 'Network request failed.');
  }

  if (response.status === 204) return undefined as T;

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const code = isApiErrorBody(body) ? body.error.code : '';
    const failure = classifySessionFailure(response.status, code);
    if (failure) sessionFailureHandler?.(failure);
    if (isApiErrorBody(body)) {
      throw new ApiError(
        response.status,
        body.error.code,
        body.error.message,
        body.account
      );
    }
    throw new ApiError(
      response.status,
      'request_failed',
      `Request failed with status ${response.status}.`
    );
  }

  return body as T;
}

function json(method: string, body: unknown): RequestInit {
  return { method, body: JSON.stringify(body) };
}

function toQuery(params: ListMessagesParams): string {
  const search = new URLSearchParams();
  if (params.accountId) search.set('accountId', params.accountId);
  if (params.category && params.category !== 'All')
    search.set('category', params.category);
  if (params.unreadOnly) search.set('unreadOnly', 'true');
  if (params.starredOnly) search.set('starredOnly', 'true');
  if (params.q) search.set('q', params.q);
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  if (params.cursor) search.set('cursor', params.cursor);
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

// ---------------------------------------------------------------------------
// Auth & session (4 distinct OAuth intents)
// ---------------------------------------------------------------------------

/** Intent 1: Initial application authentication redirect URL. */
export function authStartUrl(params?: { loginHint?: string }): string {
  const search = new URLSearchParams();
  if (params?.loginHint) search.set('loginHint', params.loginHint);
  const qs = search.toString();
  return `${API_BASE}/auth/google/start${qs ? `?${qs}` : ''}`;
}

/** Intent 2: Connect another Gmail account redirect URL. */
export function connectAccountStartUrl(params?: {
  label?: string;
  color?: AccountColor;
  loginHint?: string;
}): string {
  const search = new URLSearchParams();
  if (params?.label) search.set('label', params.label);
  if (params?.color) search.set('color', params.color);
  if (params?.loginHint) search.set('loginHint', params.loginHint);
  const qs = search.toString();
  return `${API_BASE}/auth/accounts/connect/start${qs ? `?${qs}` : ''}`;
}

/** Intent 3: Reconnect an expired Gmail account redirect URL. */
export function reconnectUrl(id: string): string {
  return `${API_BASE}/accounts/${encodeURIComponent(id)}/reconnect`;
}

/** Intent 4: Unlock an existing locked session via OIDC reauthentication. */
export function unlockStartUrl(): string {
  return `${API_BASE}/auth/unlock/start`;
}

export async function getMe(): Promise<MeResponse> {
  const me = await request<MeResponse>('/auth/me');
  if (me.csrfToken !== undefined) {
    setCsrfToken(me.csrfToken);
  }
  return me;
}

export async function logout(): Promise<void> {
  await request<void>('/auth/logout', { method: 'POST' });
  setCsrfToken(null);
}

/**
 * Inactivity lock: marks the app session locked server-side WITHOUT
 * deleting the session, revoking OAuth tokens, or disconnecting accounts.
 */
export function lockSession(reason?: string): Promise<void> {
  return request<void>('/auth/lock', json('POST', { reason }));
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export function listAccounts(): Promise<ApiAccount[]> {
  return request<ApiAccount[]>('/accounts');
}

export function updateAccount(
  id: string,
  patch: UpdateAccountPatch
): Promise<ApiAccount> {
  return request<ApiAccount>(
    `/accounts/${encodeURIComponent(id)}`,
    json('PATCH', patch)
  );
}

export function refreshAccount(id: string): Promise<ApiAccount> {
  return request<ApiAccount>(`/accounts/${encodeURIComponent(id)}/refresh`, {
    method: 'POST',
  });
}

export function deleteAccount(id: string): Promise<void> {
  return request<void>(`/accounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------
// Messages (read-only Gmail; star/read are local-only prefs)
// ---------------------------------------------------------------------------

export function listMessages(
  params: ListMessagesParams = {}, background = false
): Promise<ListMessagesResponse> {
  return request<ListMessagesResponse>(`/messages${toQuery(params)}`, background ? {headers: {'x-background-request': 'true'}} : undefined);
}

function messagePath(id: string): string {
  const colon = id.indexOf(':');
  if (colon < 1) throw new Error('Invalid message identity');
  return `/messages/${encodeURIComponent(id.slice(0, colon))}/${encodeURIComponent(id.slice(colon + 1))}`;
}
export function getMessage(id: string): Promise<ApiMessageDetail> {
  return request<ApiMessageDetail>(messagePath(id));
}
export function markMessageRead(id: string): Promise<void> {
  return request<void>(`${messagePath(id)}/state`, json('PATCH', {isRead: true}));
}
export function setMessageStar(id: string, isStarred: boolean): Promise<void> {
  return request<void>(`${messagePath(id)}/state`, json('PATCH', {isStarred}));
}
export function toggleMessageStar(id: string): Promise<{starred:boolean}> {
  return Promise.reject(new Error('Use explicit star state'));
}

export function listStarred(cursor?: string): Promise<ListMessagesResponse> {
  return request<ListMessagesResponse>(`/starred${toQuery({ limit:100, cursor })}`);
}

export function searchMessages(q: string, accountId?: string, cursor?: string, signal?: AbortSignal, background = false): Promise<ListMessagesResponse & {failedAccounts:string[]}> {
  const params = new URLSearchParams({q});
  if (accountId) params.set('accountId', accountId);
  if (cursor) params.set('cursor', cursor);
  return request(`/search?${params}`, {signal, ...(background ? {headers: {'x-background-request': 'true'}} : {})});
}

// ---------------------------------------------------------------------------
// Sync & codes
// ---------------------------------------------------------------------------

export function syncMessages(accountId?: string, background = false): Promise<SyncResponse> {
  return request<SyncResponse>('/sync', {...json('POST', { accountId }), ...(background ? {headers: {'x-background-request': 'true'}} : {})});
}

/** Verification-code / auth-link feed for the utility rail. */
export function listCodes(
  accountId?: string
): Promise<ListMessagesResponse> {
  const qs = accountId ? `?accountId=${encodeURIComponent(accountId)}` : '';
  return request<ListMessagesResponse>(`/codes${qs}`);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function recordActivity(): Promise<{ok:boolean}> { return request('/activity', json('POST',{})); }
export function getAutoLock(): Promise<{autoLockMinutes:number}> { return request('/settings/auto-lock'); }
export function updateAutoLock(autoLockMinutes:number): Promise<{autoLockMinutes:number}> {
  return request('/settings/auto-lock', json('PUT',{autoLockMinutes}));
}

export function getSettings(): Promise<AppSettings> {
  return request<AppSettings>('/settings');
}

export function updateSettings(
  patch: Partial<AppSettings>
): Promise<AppSettings> {
  return request<AppSettings>('/settings', json('PUT', patch));
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export function getHealth(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/health');
}
