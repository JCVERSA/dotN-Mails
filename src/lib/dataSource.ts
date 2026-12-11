/**
 * Data-source boundary between the UI and data origins.
 *
 * Phase 0: `MockDataSource` is active (localStorage-backed, same keys as
 * App.tsx today). `ApiDataSource` wraps the typed client (`./api.ts`) +
 * mappers (`./mappers.ts`) and is ready for Phase 1 — switching means
 * changing `activeDataSource` only; screens keep their props unchanged.
 *
 * Gmail scope is `gmail.readonly` only: star/read here are LOCAL-ONLY
 * preferences and never modify Gmail labels or message state.
 */

import {
  INITIAL_ACCOUNTS,
  INITIAL_EMAILS,
  INITIAL_SETTINGS,
} from '../data/initialData';
import type { Account, AppSettings, EmailMessage } from '../types';
import * as api from './api';
import type {
  ListMessagesParams,
  MeResponse,
  SyncResponse,
} from './apiTypes';
import {
  mapApiAccountToAccount,
  mapApiMessageDetailToEmailMessage,
  mapApiMessageToEmailMessage,
} from './mappers';

export interface DataSource {
  getMe(): Promise<MeResponse>;
  listAccounts(): Promise<Account[]>;
  listMessages(params?: ListMessagesParams): Promise<EmailMessage[]>;
  getMessage(id: string): Promise<EmailMessage>;
  /** Local-only star toggle (never writes to Gmail). */
  toggleStar(id: string): Promise<void>;
  /** Local-only mark-read (never writes to Gmail). */
  markRead(id: string): Promise<void>;
  sync(accountId?: string): Promise<SyncResponse>;
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
}

// ---------------------------------------------------------------------------
// Mock (Phase 0 active) — localStorage keys mirror App.tsx exactly.
// ---------------------------------------------------------------------------

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

export class MockDataSource implements DataSource {
  private accounts: Account[] = readStorage('dotv_accounts', INITIAL_ACCOUNTS);
  private emails: EmailMessage[] = readStorage('dotv_emails', INITIAL_EMAILS);
  private settings: AppSettings = {
    ...INITIAL_SETTINGS,
    ...readStorage<Partial<AppSettings>>('dotv_settings', {}),
  };

  async getMe(): Promise<MeResponse> {
    // Mock: always authenticated once the login screen is passed.
    return {
      authenticated: true,
      accounts: this.accounts.map((a) => ({
        id: a.id,
        email: a.email,
        displayName: a.name,
        color: a.color,
        status: a.error ? 'session_expired' : 'connected',
        notificationsEnabled: a.notificationsEnabled,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })),
    };
  }

  async listAccounts(): Promise<Account[]> {
    return [...this.accounts];
  }

  async listMessages(params: ListMessagesParams = {}): Promise<EmailMessage[]> {
    const q = (params.q ?? '').trim().toLowerCase();
    return this.emails.filter((e) => {
      if (params.accountId && e.accountId !== params.accountId) return false;
      if (params.category && params.category !== 'All' && e.category !== params.category)
        return false;
      if (params.unreadOnly && !e.unread) return false;
      if (params.starredOnly && !e.starred) return false;
      if (q) {
        const haystack = [e.sender, e.senderEmail, e.subject, e.preview, e.otp ?? '', ...e.body]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  async getMessage(id: string): Promise<EmailMessage> {
    const found = this.emails.find((e) => e.id === id);
    if (!found) throw new Error(`Message not found: ${id}`);
    return found;
  }

  async toggleStar(id: string): Promise<void> {
    this.emails = this.emails.map((e) =>
      e.id === id ? { ...e, starred: !e.starred } : e
    );
    writeStorage('dotv_emails', this.emails);
  }

  async markRead(id: string): Promise<void> {
    this.emails = this.emails.map((e) =>
      e.id === id ? { ...e, unread: false } : e
    );
    writeStorage('dotv_emails', this.emails);
  }

  async sync(): Promise<SyncResponse> {
    // Mock: no-op sync (App's fake 700ms refresh remains the UX).
    return {
      syncedAt: new Date().toISOString(),
      counts: {
        accounts: this.accounts.length,
        messages: this.emails.length,
        unread: this.emails.filter((e) => e.unread).length,
      },
    };
  }

  async getSettings(): Promise<AppSettings> {
    return { ...this.settings };
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.settings = { ...this.settings, ...patch };
    writeStorage('dotv_settings', this.settings);
    return { ...this.settings };
  }
}

// ---------------------------------------------------------------------------
// Real API (Phase 1) — typed client + mappers. Not active yet.
// ---------------------------------------------------------------------------

export class ApiDataSource implements DataSource {
  async getMe(): Promise<MeResponse> {
    return api.getMe();
  }

  async listAccounts(): Promise<Account[]> {
    const accounts = await api.listAccounts();
    return accounts.map(mapApiAccountToAccount);
  }

  async listMessages(params: ListMessagesParams = {}): Promise<EmailMessage[]> {
    const { messages } = await api.listMessages(params);
    return messages.map((m) => mapApiMessageToEmailMessage(m));
  }

  async getMessage(id: string): Promise<EmailMessage> {
    const detail = await api.getMessage(id);
    return mapApiMessageDetailToEmailMessage(detail);
  }

  async toggleStar(id: string): Promise<void> {
    await api.toggleMessageStar(id);
  }

  async markRead(id: string): Promise<void> {
    await api.markMessageRead(id);
  }

  async sync(accountId?: string): Promise<SyncResponse> {
    return api.syncMessages(accountId);
  }

  async getSettings(): Promise<AppSettings> {
    return api.getSettings();
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    return api.updateSettings(patch);
  }
}

/**
 * Active source. Phase 0 → mock. Phase 1 flips this to `ApiDataSource`
 * after the backend ships; no screen changes required.
 */
// Demo data is opt-in and never enabled in production builds.
export const activeDataSource: DataSource =
  import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === 'true'
    ? new MockDataSource()
    : new ApiDataSource();
