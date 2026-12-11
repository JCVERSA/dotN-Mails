export type AppRoute =
  | 'login'
  | 'loading'
  | 'inbox'
  | 'starred'
  | 'search'
  | 'accounts'
  | 'settings'
  | 'states'
  | 'icons';

export type AccountColor =
  | 'bg-acct-violet'
  | 'bg-acct-teal'
  | 'bg-acct-amber'
  | 'bg-acct-rose';

export type ThemeId = 'midnight-purple' | 'obsidian-slate' | 'deep-indigo';

export type LogoVariantId =
  | 'original-violet'
  | 'electric-purple'
  | 'lavender-silver'
  | 'neon-orchid';

export type GmailCategory = 'Primary' | 'Updates' | 'Social' | 'Promotions';

export type InboxCondition =
  | 'normal'
  | 'empty'
  | 'loading'
  | 'refreshing'
  | 'connection-error'
  | 'session-expired'
  | 'offline';

export interface Account {
  id: string;
  key: string;
  email: string;
  name: string;
  initial: string;
  color: AccountColor;
  status: 'Connected' | 'Session expired';
  error: boolean;
  notificationsEnabled: boolean;
}

export interface Attachment {
  name: string;
  size: string;
  contentType?: string;
}

export interface AuthLink {
  label: string;
  url: string;
}

export interface EmailMessage {
  id: string;
  accountId: string;
  sender: string;
  senderEmail: string;
  subject: string;
  preview: string;
  time: string;
  unread: boolean;
  starred: boolean;
  important: boolean;
  category: GmailCategory;
  otp: string | null;
  authLink: AuthLink | null;
  body: string[];
  bodyHtml?: string | null;
  attachments: Attachment[];
}

export type InboxViewMode = 'unified' | 'per-account';

export type InboxDensity = 'compact' | 'comfortable' | 'spacious';

export type MotionPreference = 'system' | 'full' | 'reduced' | 'off';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastPayload {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface AppSettings {
  theme: ThemeId;
  logoVariant: LogoVariantId;
  density: InboxDensity;
  motionPreference: MotionPreference;
  defaultInboxMode: InboxViewMode;
  autoRefresh: boolean;
  inAppNotifications: boolean;
  browserNotifications: boolean;
  categories: Record<GmailCategory, boolean>;
  autoLockMinutes: number;
  rememberSession: boolean;
}
