import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudOff,
  Copy,
  ExternalLink,
  FileText,
  Inbox,
  Layers,
  LoaderCircle,
  Lock,
  Mail,
  MailOpen,
  Menu,
  MoreHorizontal,
  Palette,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Settings,
  Shield,
  Star,
  Trash2,
  UserX,
  Users,
  WifiOff,
  X,
} from 'lucide-react';

export const ICON_STROKE_WIDTH = 1.85;

export const ICON_SIZES = {
  inline: 16,
  action: 18,
  nav: 20,
  empty: 40,
} as const;

export type IconSizePreset = keyof typeof ICON_SIZES;

interface AppIconProps {
  icon: LucideIcon;
  size?: IconSizePreset | number;
  strokeWidth?: number;
  filled?: boolean;
  className?: string;
  title?: string;
}

export function AppIcon({
  icon: IconComponent,
  size = 'action',
  strokeWidth = ICON_STROKE_WIDTH,
  filled = false,
  className = '',
  title,
}: AppIconProps) {
  const pixelSize = typeof size === 'number' ? size : ICON_SIZES[size];
  return (
    <IconComponent
      size={pixelSize}
      strokeWidth={strokeWidth}
      fill={filled ? 'currentColor' : 'none'}
      className={className}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    />
  );
}

export interface IconCatalogEntry {
  name: string;
  usage: string;
  category: 'Navigation' | 'Actions' | 'Status & Empty States' | 'Settings & UI';
  defaultSize: IconSizePreset;
  icon: LucideIcon;
}

export const DVM_ICON_CATALOG: IconCatalogEntry[] = [
  { name: 'Inbox', usage: 'Primary inbox navigation & empty state', category: 'Navigation', defaultSize: 'nav', icon: Inbox },
  { name: 'Star', usage: 'Starred messages view & favorite toggle', category: 'Navigation', defaultSize: 'nav', icon: Star },
  { name: 'Search', usage: 'Search workspace & search input', category: 'Navigation', defaultSize: 'nav', icon: Search },
  { name: 'Users', usage: 'Multi-account management', category: 'Navigation', defaultSize: 'nav', icon: Users },
  { name: 'Settings', usage: 'Application preferences', category: 'Navigation', defaultSize: 'nav', icon: Settings },
  { name: 'Layers', usage: 'States gallery utility link', category: 'Navigation', defaultSize: 'nav', icon: Layers },
  { name: 'Lock', usage: 'Session lock & private OAuth note', category: 'Navigation', defaultSize: 'nav', icon: Lock },

  { name: 'RefreshCw', usage: 'Manual inbox sync & refreshing indicator', category: 'Actions', defaultSize: 'action', icon: RefreshCw },
  { name: 'Plus', usage: 'Add Gmail account action', category: 'Actions', defaultSize: 'action', icon: Plus },
  { name: 'X', usage: 'Close reading panel, modal, or preview', category: 'Actions', defaultSize: 'action', icon: X },
  { name: 'ArrowLeft', usage: 'Mobile reading view back navigation', category: 'Actions', defaultSize: 'action', icon: ArrowLeft },
  { name: 'Copy', usage: 'Copy detected OTP verification code', category: 'Actions', defaultSize: 'action', icon: Copy },
  { name: 'Check', usage: 'Copied confirmation state', category: 'Actions', defaultSize: 'action', icon: Check },
  { name: 'ExternalLink', usage: 'Open authentication verification link', category: 'Actions', defaultSize: 'inline', icon: ExternalLink },
  { name: 'Paperclip', usage: 'Email attachments indicator & chip', category: 'Actions', defaultSize: 'action', icon: Paperclip },
  { name: 'FileText', usage: 'Attachment document preview', category: 'Actions', defaultSize: 'action', icon: FileText },
  { name: 'Trash2', usage: 'Remove connected Gmail account', category: 'Actions', defaultSize: 'action', icon: Trash2 },
  { name: 'ChevronDown', usage: 'Expand message header details', category: 'Actions', defaultSize: 'inline', icon: ChevronDown },
  { name: 'ChevronUp', usage: 'Collapse message header details', category: 'Actions', defaultSize: 'inline', icon: ChevronUp },
  { name: 'MoreHorizontal', usage: 'Overflow & contextual message actions', category: 'Actions', defaultSize: 'action', icon: MoreHorizontal },
  { name: 'Menu', usage: 'Compact panel menu trigger', category: 'Actions', defaultSize: 'action', icon: Menu },

  { name: 'Bell', usage: 'Notifications preferences', category: 'Settings & UI', defaultSize: 'action', icon: Bell },
  { name: 'Shield', usage: 'Security & verified authentication link', category: 'Settings & UI', defaultSize: 'action', icon: Shield },
  { name: 'Palette', usage: 'Appearance & Midnight Purple themes', category: 'Settings & UI', defaultSize: 'action', icon: Palette },
  { name: 'Mail', usage: 'Inbox & optional Gmail categories', category: 'Settings & UI', defaultSize: 'action', icon: Mail },
  { name: 'Bookmark', usage: 'Important message flag', category: 'Settings & UI', defaultSize: 'inline', icon: Bookmark },
  { name: 'LoaderCircle', usage: 'Syncing & loading spinner state', category: 'Settings & UI', defaultSize: 'action', icon: LoaderCircle },

  { name: 'MailOpen', usage: 'No message selected placeholder', category: 'Status & Empty States', defaultSize: 'empty', icon: MailOpen },
  { name: 'SearchX', usage: 'No matching search results', category: 'Status & Empty States', defaultSize: 'empty', icon: SearchX },
  { name: 'UserX', usage: 'No connected Gmail accounts', category: 'Status & Empty States', defaultSize: 'empty', icon: UserX },
  { name: 'CloudOff', usage: 'Gmail API connection error', category: 'Status & Empty States', defaultSize: 'action', icon: CloudOff },
  { name: 'WifiOff', usage: 'Network offline cached mode', category: 'Status & Empty States', defaultSize: 'action', icon: WifiOff },
  { name: 'Clock', usage: 'Expired OAuth session & auto-lock', category: 'Status & Empty States', defaultSize: 'action', icon: Clock },
  { name: 'CheckCircle2', usage: 'Connected status & toast confirmation', category: 'Status & Empty States', defaultSize: 'inline', icon: CheckCircle2 },
  { name: 'AlertTriangle', usage: 'Session warning indicator', category: 'Status & Empty States', defaultSize: 'inline', icon: AlertTriangle },
];
