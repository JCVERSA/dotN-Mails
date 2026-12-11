/** Read-only Gmail transport. Credentials are supplied per account by the caller;
 * this module never persists or logs them. No Gmail mutation methods are exposed. */
import { z } from 'zod';

const GmailId = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/);
const PageToken = z.string().min(1).max(2048);
const ListOptions = z.object({
  maxResults: z.number().int().min(1).max(100).default(50),
  pageToken: PageToken.optional(),
  q: z.string().max(1000).optional(),
});
const HistoryOptions = z.object({
  startHistoryId: z.string().regex(/^\d{1,32}$/),
  maxResults: z.number().int().min(1).max(100).default(50),
  pageToken: PageToken.optional(),
});

export class GmailApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super('Gmail request failed.');
    this.name = 'GmailApiError';
  }
}

export interface GmailMessageRef { id: string; threadId?: string }
export interface GmailHeader { name: string; value: string }
export interface GmailPart {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
}
export interface GmailMessage extends GmailMessageRef {
  snippet?: string;
  internalDate?: string;
  historyId?: string;
  labelIds?: string[];
  payload?: GmailPart;
}
export interface GmailPage {
  messages?: GmailMessageRef[];
  nextPageToken?: string;
  resultSizeEstimate?: number;
}
export interface GmailHistoryPage {
  history?: Array<{ id?: string; messagesAdded?: Array<{ message: GmailMessageRef }>; messagesDeleted?: Array<{ message: GmailMessageRef }>; labelsAdded?: Array<{ message: GmailMessageRef }>; labelsRemoved?: Array<{ message: GmailMessageRef }> }>;
  historyId?: string;
  nextPageToken?: string;
}

export class GmailService {
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private async acquire(): Promise<void> {
    if (this.active < 2) { this.active++; return; }
    if (this.queue.length >= 16) throw new GmailApiError(503, 'gmail_busy');
    await new Promise<void>(resolve => this.queue.push(resolve));
  }
  private release(): void {
    const next = this.queue.shift();
    if (next) next(); else this.active--;
  }
  constructor(
    private readonly getAccessToken: (accountId: string, authorize: () => void) => Promise<string>,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  private async get<T>(accountId: string, path: string, query = new URLSearchParams(), authorize: () => void = () => {}): Promise<T> {
    await this.acquire();
    try {
    authorize();
    const token = await this.getAccessToken(accountId, authorize);
    authorize();
    // URL construction is fixed to Google's Gmail endpoint, never supplied by a caller.
    const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`);
    url.search = query.toString();
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new GmailApiError(503, 'gmail_unavailable');
    }
    if (!response.ok) {
      const code = response.status === 401 ? 'gmail_unauthorized'
        : response.status === 404 ? 'gmail_not_found'
        : response.status === 429 || response.status === 403 ? 'gmail_access_or_rate_limit'
        : 'gmail_unavailable';
      throw new GmailApiError(response.status, code);
    }
    // Full message responses can contain untrusted data; cap allocations even if
    // the server omits or lies about Content-Length.
    const maxBytes = 5 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > maxBytes || !response.body) {
      throw new GmailApiError(502, 'gmail_response_too_large');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel();
          throw new GmailApiError(502, 'gmail_response_too_large');
        }
        chunks.push(value);
      }
      const result = JSON.parse(Buffer.concat(chunks, size).toString('utf8')) as T;
      authorize();
      return result;
    } catch (err) {
      if (err instanceof GmailApiError) throw err;
      throw new GmailApiError(502, 'gmail_invalid_response');
    } finally {
      reader.releaseLock();
    }
    } finally { this.release(); }
  }

  profile(accountId: string, authorize?: () => void): Promise<{ emailAddress: string; historyId: string }> {
    return this.get(accountId, 'profile', undefined, authorize);
  }
  listMessages(accountId: string, options: z.input<typeof ListOptions> = {}, authorize?: () => void): Promise<GmailPage> {
    const parsed = ListOptions.parse(options);
    const query = new URLSearchParams({ maxResults: String(parsed.maxResults) });
    if (parsed.pageToken) query.set('pageToken', parsed.pageToken);
    if (parsed.q) query.set('q', parsed.q);
    return this.get(accountId, 'messages', query, authorize);
  }
  message(accountId: string, id: string, format: 'metadata' | 'full' = 'metadata', authorize?: () => void): Promise<GmailMessage> {
    GmailId.parse(id);
    const query = new URLSearchParams({ format });
    if (format === 'metadata') for (const header of ['From', 'To', 'Subject', 'Date']) query.append('metadataHeaders', header);
    return this.get(accountId, `messages/${encodeURIComponent(id)}`, query, authorize);
  }
  history(accountId: string, options: z.input<typeof HistoryOptions>, authorize?: () => void): Promise<GmailHistoryPage> {
    const parsed = HistoryOptions.parse(options);
    const query = new URLSearchParams({ startHistoryId: parsed.startHistoryId, maxResults: String(parsed.maxResults) });
    if (parsed.pageToken) query.set('pageToken', parsed.pageToken);
    return this.get(accountId, 'history', query, authorize);
  }
}
