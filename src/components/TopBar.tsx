import { useEffect, useRef } from 'react';
import {
  ArrowRight,
  Lock,
  LogOut,
  Menu,
  PanelLeftClose,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { Account, AppRoute } from '../types';
import { AppIcon } from './AppIcon';
import { BrandLogo } from './BrandLogo';
import { DropdownMenu, DropdownMenuEntry } from './DropdownMenu';
import { BrandWordmark } from './MonogramLogo';
import { AnimatedTooltip } from './uiverse/AnimatedTooltip';

interface TopBarProps {
  activeRoute: AppRoute;
  accounts: Account[];
  primaryAccount?: Account;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onSearchSubmit: () => void;
  secondaryNavOpen: boolean;
  onToggleSecondaryNav: () => void;
  onToggleMobileDrawer: () => void;
  isRefreshing: boolean;
  syncLabel: string;
  onRefresh: () => void;
  onNavigate: (route: AppRoute) => void;
  onSelectAccountInbox: (accountId: string) => void;
  onLock: () => void;
  onLogout?: () => void;
}

export function TopBar({
  activeRoute,
  accounts,
  primaryAccount,
  searchQuery,
  onSearchQueryChange,
  onSearchSubmit,
  secondaryNavOpen,
  onToggleSecondaryNav,
  onToggleMobileDrawer,
  isRefreshing,
  syncLabel,
  onRefresh,
  onNavigate,
  onSelectAccountInbox,
  onLock,
  onLogout,
}: TopBarProps) {
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Global "/" shortcut focuses the central TopBar search field
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const profileMenuItems: DropdownMenuEntry[] = [
    ...accounts.map(
      (acc): DropdownMenuEntry => ({
        id: `acct-${acc.id}`,
        label: acc.name,
        icon: Users,
        onSelect: () => onSelectAccountInbox(acc.id),
      })
    ),
    ...(accounts.length > 0 ? [{ id: 'sep-1', type: 'separator' } satisfies DropdownMenuEntry] : []),
    {
      id: 'manage-accounts',
      label: 'Manage Gmail accounts',
      icon: Users,
      onSelect: () => onNavigate('accounts'),
    },
    {
      id: 'open-settings',
      label: 'Settings',
      icon: Settings,
      onSelect: () => onNavigate('settings'),
    },
    { id: 'sep-2', type: 'separator' },
    {
      id: 'lock-app',
      label: 'Lock session',
      icon: Lock,
      onSelect: onLock,
    },
    ...(onLogout
      ? [
          {
            id: 'logout-app',
            label: 'Sign out',
            icon: LogOut,
            onSelect: onLogout,
          } satisfies DropdownMenuEntry,
        ]
      : []),
  ];

  return (
    <header className="shrink-0 h-14 px-2.5 md:px-4 bg-surface-container-lowest/95 backdrop-blur-sm border-b border-outline-variant/25 flex items-center justify-between gap-2.5 md:gap-4 sticky top-0 md:static z-30 dvm-surface-theme">
      {/* Left Zone: Panel Toggle + dotV Mails Branding */}
      <div className="flex items-center gap-1.5 md:gap-2.5 shrink-0">
        {/* Desktop secondary navigation toggle */}
        <button
          type="button"
          onClick={onToggleSecondaryNav}
          aria-expanded={secondaryNavOpen}
          aria-label={secondaryNavOpen ? 'Collapse mailbox panel' : 'Expand mailbox panel'}
          title={secondaryNavOpen ? 'Collapse mailbox panel' : 'Expand mailbox panel'}
          className="dvm-btn hidden md:inline-flex w-9 h-9 rounded-full items-center justify-center text-on-surface-variant hover:bg-surface-container/80 hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
        >
          <AppIcon icon={secondaryNavOpen ? PanelLeftClose : Menu} size="nav" />
        </button>

        {/* Mobile navigation drawer trigger */}
        <button
          type="button"
          onClick={onToggleMobileDrawer}
          aria-label="Open mailbox menu"
          className="dvm-btn md:hidden inline-flex w-10 h-10 rounded-full items-center justify-center text-on-surface-variant hover:bg-surface-container/80 hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
        >
          <AppIcon icon={Menu} size="nav" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inbox')}
          aria-label="dotV Mails — Go to Inbox"
          className="group/brand inline-flex items-center gap-2.5 px-1.5 py-1 rounded-lg hover:bg-surface-container/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer shrink-0"
        >
          <BrandLogo
            width={30}
            height={15}
            className="transition-transform duration-150 group-hover/brand:scale-105 motion-reduce:transition-none"
          />
          <BrandWordmark size="sm" className="hidden sm:inline-flex" />
        </button>
      </div>

      {/* Center Zone: Integrated Search Field */}
      <form
        role="search"
        aria-label="Search mail"
        onSubmit={(e) => {
          e.preventDefault();
          onSearchSubmit();
        }}
        className="flex-1 max-w-2xl min-w-0"
      >
        <div className="group/topbar-search relative hidden md:flex items-center h-10 rounded-full bg-surface-container/70 hover:bg-surface-container focus-within:bg-surface-container-high focus-within:ring-1 focus-within:ring-accent/45 transition-colors duration-150 px-3 md:px-3.5 gap-2">
          <button
            type="button"
            onClick={() => searchInputRef.current?.focus()}
            tabIndex={-1}
            aria-hidden="true"
            className="text-outline group-focus-within/topbar-search:text-primary transition-colors duration-150 shrink-0 inline-flex items-center cursor-text"
          >
            <AppIcon icon={Search} size={17} />
          </button>

          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (searchQuery) {
                  e.preventDefault();
                  onSearchQueryChange('');
                } else {
                  e.currentTarget.blur();
                }
              }
            }}
            aria-label="Search mail"
            placeholder="Search mail, senders, or verification codes"
            className="w-full min-w-0 bg-transparent text-on-surface font-body text-body-md placeholder:text-outline focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />

          {searchQuery ? (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="dvm-btn w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
              >
                <AppIcon icon={X} size={15} />
              </button>
              {activeRoute !== 'search' && (
                <button
                  type="submit"
                  aria-label="Open full search view"
                  title="Open full search view (Enter)"
                  className="dvm-btn hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full text-primary hover:bg-primary/15 font-body text-label-sm whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                >
                  <span>Search view</span>
                  <AppIcon icon={ArrowRight} size={13} />
                </button>
              )}
            </div>
          ) : (
            <kbd
              aria-hidden="true"
              className="hidden sm:inline-flex items-center justify-center w-5 h-5 rounded bg-surface-container-highest/65 text-outline font-mono text-[11px] shrink-0 select-none group-focus-within/topbar-search:opacity-0 transition-opacity"
            >
              /
            </kbd>
          )}
        </div>
      </form>

      {/* Right Zone: Sync Status, Quick Actions & Profile */}
      <div className="flex items-center gap-1 md:gap-1.5 shrink-0">
        <span
          aria-live="polite"
          className="hidden lg:inline font-body text-label-sm text-outline tabular-nums whitespace-nowrap mr-1"
        >
          {isRefreshing ? 'Syncing...' : syncLabel}
        </span>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Refresh messages"
          title="Refresh messages"
          className="dvm-btn w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container/80 hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-65 cursor-pointer"
        >
          <AppIcon
            icon={RefreshCw}
            size={18}
            className={isRefreshing ? 'animate-spin text-primary' : ''}
          />
        </button>

        <div className="hidden sm:inline-flex">
          <AnimatedTooltip
            title="Keyboard & quick tips"
            description="Press / to search, J / K to step through emails, Enter to open, S to star, and Esc to close."
            buttonLabel="Keyboard shortcuts and help"
            align="right"
            placement="bottom"
            compact
          />
        </div>

        <button
          type="button"
          onClick={() => onNavigate('settings')}
          aria-label="Settings"
          aria-current={activeRoute === 'settings' ? 'page' : undefined}
          title="Settings"
          className={`dvm-btn hidden sm:inline-flex w-9 h-9 rounded-full items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
            activeRoute === 'settings'
              ? 'bg-primary/15 text-primary'
              : 'text-on-surface-variant hover:bg-surface-container/80 hover:text-on-surface'
          }`}
        >
          <AppIcon icon={Settings} size={18} />
        </button>

        {primaryAccount && (
          <DropdownMenu
            align="right"
            items={profileMenuItems}
            triggerLabel={`Account menu (${primaryAccount.name})`}
            triggerClassName="w-9 h-9 rounded-full hover:bg-surface-container/80"
            triggerContent={
              <span className="relative inline-flex items-center justify-center">
                <span
                  className={`w-7 h-7 rounded-full ${primaryAccount.color} text-surface-dim font-headline text-label-md font-semibold flex items-center justify-center`}
                >
                  {primaryAccount.initial}
                </span>
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-surface-container-lowest ${
                    primaryAccount.error ? 'bg-error' : 'bg-success'
                  }`}
                />
              </span>
            }
          />
        )}
      </div>
    </header>
  );
}
