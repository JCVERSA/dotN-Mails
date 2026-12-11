/**
 * Shared API contract types for the dotV Mails backend (Phase 1+).
 *
 * These mirror the REST contract documented in the Phase 0 audit:
 * - Base path: `/api`
 * - Auth: httpOnly session cookie (never tokens in responses)
 * - Gmail scope: `gmail.readonly` only — star/read are LOCAL-ONLY prefs
 *   and never modify Gmail labels or message state.
 */

import type { AccountColor, AppSettings, GmailCategory } from '../types';

export type { AppSettings };

/** Connection state of a Gmail account as reported by the backend. */
export type ApiAccountStatus = 'connected' | 'session_expired' | 'error';

/** A connected Gmail account (tokens are NEVER included). */
export interface ApiAccount {
  id: string;
  email: string;
  displayName: string;
  color: AccountColor;
  status: ApiAccountStatus;
  notificationsEnabled: boolean;
  createdAt: string; // ISO-8601
  updatedAt: string; // ISO-8601
}

export interface ApiAuthLink {
  label: string;
  url: string;
}

export interface ApiAttachmentMeta {
  name: string;
  size: string; // display string, e.g. "284 KB" (matches EmailMessage)
  attachmentId?: string; // Gmail attachment id (Phase 2+ preview)
  contentType?: string;
}

/** List-view message metadata (no body). */
export interface ApiMessageSummary {
  id: string; // Gmail message id
  accountId: string;
  threadId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  snippet: string;
  internalDate: string; // ISO-8601 UTC — source of truth for sorting
  category: GmailCategory;
  isUnread: boolean;
  isStarred: boolean; // LOCAL-ONLY preference (never written to Gmail)
  isImportant: boolean;
  otp: string | null; // detected verification code (nullable)
  authLink: ApiAuthLink | null; // detected auth link (nullable)
  attachmentCount: number;
}

/** Full message detail (body fetched lazily on open). */
export interface ApiMessageDetail extends ApiMessageSummary {
  bodyHtml?: string | null;
  bodyText: string | null; // plain-text body (nullable until fetched)
  attachments: ApiAttachmentMeta[];
}

export interface ListMessagesParams {
  accountId?: string; // omit for unified inbox
  category?: GmailCategory | 'All';
  unreadOnly?: boolean;
  starredOnly?: boolean;
  q?: string; // search query
  limit?: number; // 1–100, default 50
  cursor?: string; // opaque pagination cursor
}

export interface ListMessagesResponse {
  messages: ApiMessageSummary[];
  nextCursor: string | null;
}

export interface SyncResponse {
  syncedAt: string; // ISO-8601
  counts?: { accounts: number; messages: number; unread: number };
  results?: Array<{accountId: string; ok: boolean; count?: number; error?: string}>;
}

export interface MeResponse {
  authenticated: boolean;
  locked?: boolean;
  lockReason?: string | null;
  csrfToken?: string | null;
  oauthConfigured?: boolean;
  accounts: ApiAccount[];
}

export interface UpdateAccountPatch {
  displayName?: string;
  color?: AccountColor;
  notificationsEnabled?: boolean;
}

/** Standard error envelope: `{ error: { code, message } }`. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
  account?: ApiAccount | null;
}
