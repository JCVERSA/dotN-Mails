/**
 * Mapping utilities between backend API shapes (`./apiTypes.ts`) and the
 * existing frontend view models (`../types.ts`).
 *
 * The frontend types are display-oriented (e.g. `time` is a short string,
 * `body` is a paragraph array). The API is source-oriented (ISO dates,
 * plain-text body). All conversions live here so screens stay unchanged
 * when Phase 1 switches from mock data to the real API.
 *
 * Phase 0: utilities only — App still renders mock data. No behavior change.
 */

import type {
  ApiAccount,
  ApiMessageDetail,
  ApiMessageSummary,
} from './apiTypes';
import type { Account, EmailMessage } from '../types';

/** Derive the short `key` slug used by the frontend (matches App.tsx). */
function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Map a backend account to the frontend `Account` view model. */
export function mapApiAccountToAccount(api: ApiAccount): Account {
  const initial =
    api.displayName.trim().charAt(0).toUpperCase() ||
    api.email.charAt(0).toUpperCase() ||
    'G';
  return {
    id: api.id,
    key: slugify(api.displayName) || api.id,
    email: api.email,
    name: api.displayName,
    initial,
    color: api.color,
    status: api.status === 'connected' ? 'Connected' : 'Session expired',
    error: api.status !== 'connected',
    notificationsEnabled: api.notificationsEnabled,
  };
}

/**
 * Format an ISO date for list display, matching the mock-data style:
 * today → "10:42 AM", yesterday → "Yesterday", otherwise → "Dec 6".
 */
export function formatMessageTime(isoDate: string, now: Date = new Date()): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayDiff = Math.round(
    (startOfDay(now).getTime() - startOfDay(date).getTime()) / 86_400_000
  );

  if (dayDiff === 0) {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  if (dayDiff === 1) return 'Yesterday';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Split plain-text body into paragraph lines for the reader panel. */
function splitBody(bodyText: string | null, fallback: string): string[] {
  if (!bodyText || !bodyText.trim()) return fallback ? [fallback] : [];
  return bodyText
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Map a list summary to the frontend `EmailMessage` (body = snippet). */
export function mapApiMessageToEmailMessage(
  api: ApiMessageSummary,
  now: Date = new Date()
): EmailMessage {
  return {
    id: `${api.accountId}:${api.id}`,
    accountId: api.accountId,
    sender: api.senderName,
    senderEmail: api.senderEmail,
    subject: api.subject,
    preview: api.snippet,
    time: formatMessageTime(api.internalDate, now),
    unread: api.isUnread,
    starred: api.isStarred,
    important: api.isImportant,
    category: api.category,
    otp: api.otp,
    authLink: api.authLink
      ? { label: api.authLink.label, url: api.authLink.url }
      : null,
    body: [api.snippet].filter(Boolean),
    attachments: [],
  };
}

/** Map a full detail to the frontend `EmailMessage` (real body + files). */
export function mapApiMessageDetailToEmailMessage(
  api: ApiMessageDetail,
  now: Date = new Date()
): EmailMessage {
  return {
    ...mapApiMessageToEmailMessage(api, now),
    body: splitBody(api.bodyText, api.snippet),
    bodyHtml: api.bodyHtml ?? null,
    attachments: api.attachments.map((a) => ({ name: a.name, size: a.size, contentType: a.contentType })),
  };
}
