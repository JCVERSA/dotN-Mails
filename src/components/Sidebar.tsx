import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  Inbox,
  Layers,
  Lock,
  MailOpen,
  Plus,
  Search,
  Settings,
  Star,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getMotionTransition, getNavIndicatorTransition } from '../motion/tokens';
import { Account, AppRoute, AppSettings, EmailMessage, GmailCategory } from '../types';
import { AppIcon } from './AppIcon';
import { BrandLogo } from './BrandLogo';
import { BrandWordmark } from './MonogramLogo';
import type { InboxDisplayMode } from './uiverse/InboxModeSelector';

interface SidebarProps {
  activeRoute: AppRoute;
  accounts: Account[];
  emails: EmailMessage[];
  settings: AppSettings;
  unreadCount: number;
  inboxDisplayMode: InboxDisplayMode;
  selectedAccountId: string;
  selectedCategory: 'All' | GmailCategory;
  secondaryNavOpen: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onNavigate: (route: AppRoute) => void;
  onSelectMailbox: (mode: InboxDisplayMode) => void;
  onSelectAccountInbox: (accountId: string) => void;
  onSelectCategory: (category: 'All' | GmailCategory) => void;
  onLock: () => void;
  hideMobileNav?: boolean;
  portalReveal?: boolean;
  motionMode?: EffectiveMotionMode;
}

interface TooltipState {
  label: string;
  top: number;
  left: number;
}

interface DockNavItem {
  id: AppRoute;
  icon: LucideIcon;
  label: string;
  tooltip: string;
  fillWhenActive?: boolean;
}

export function Sidebar({
  activeRoute,
  accounts,
  emails,
  settings,
  unreadCount,
  inboxDisplayMode,
  selectedAccountId,
  selectedCategory,
  secondaryNavOpen,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onNavigate,
  onSelectMailbox,
  onSelectAccountInbox,
  onSelectCategory,
  onLock,
  hideMobileNav = false,
  portalReveal = false,
  motionMode = 'full',
}: SidebarProps) {
  const readingItems: DockNavItem[] = [
    { id: 'inbox', icon: Inbox, label: 'Inbox', tooltip: 'Inbox' },
    { id: 'search', icon: Search, label: 'Search', tooltip: 'Search' },
  ];

  const mobileNavItems: DockNavItem[] = [
    readingItems[0],
    { id: 'starred', icon: Star, label: 'Starred', tooltip: 'Starred', fillWhenActive: true },
    { id: 'accounts', icon: Users, label: 'Accounts', tooltip: 'Accounts' },
    { id: 'settings', icon: Settings, label: 'Settings', tooltip: 'Settings' },
  ];

  const asideRef = useRef<HTMLElement | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const showTooltip = useCallback((el: HTMLElement, label: string) => {
    const rect = el.getBoundingClientRect();
    const asideRect = asideRef.current?.getBoundingClientRect();
    const left = asideRect ? asideRect.right + 10 : rect.right + 14;
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left,
    });
  }, []);

  const hideTooltip = useCallback(() => {
    setTooltip(null);
  }, []);

  useEffect(() => {
    setTooltip(null);
  }, [activeRoute, secondaryNavOpen]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobileDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen, onCloseMobileDrawer]);

  const starredCount = useMemo(
    () => emails.filter((e) => e.starred).length,
    [emails]
  );

  const unreadByAccount = useMemo(() => {
    const map = new Map<string, number>();
    emails.forEach((e) => {
      if (e.unread) map.set(e.accountId, (map.get(e.accountId) ?? 0) + 1);
    });
    return map;
  }, [emails]);

  const enabledCategories = useMemo(
    () =>
      (Object.keys(settings.categories) as GmailCategory[]).filter(
        (cat) => settings.categories[cat]
      ),
    [settings.categories]
  );

  const showCategorySection =
    enabledCategories.length > 1 ||
    enabledCategories.some((c) => c !== 'Primary');

  const unreadByCategory = useMemo(() => {
    const map = new Map<GmailCategory, number>();
    const connectedIds = new Set(accounts.map((a) => a.id));
    emails.forEach((e) => {
      if (connectedIds.has(e.accountId) && e.unread) {
        map.set(e.category, (map.get(e.category) ?? 0) + 1);
      }
    });
    return map;
  }, [accounts, emails]);

  const indicatorTransition = getNavIndicatorTransition(motionMode);
  const drawerTransition = getMotionTransition(motionMode, 'standard');

  const renderDockButton = (item: DockNavItem) => {
    const isActive = activeRoute === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onNavigate(item.id)}
        onMouseEnter={(e) => showTooltip(e.currentTarget, item.tooltip)}
        onMouseLeave={hideTooltip}
        onFocus={(e) => showTooltip(e.currentTarget, item.tooltip)}
        onBlur={hideTooltip}
        aria-current={isActive ? 'page' : undefined}
        aria-label={
          item.id === 'inbox' && unreadCount > 0
            ? `Inbox (${unreadCount} unread)`
            : item.label
        }
        className={`nav-item dvm-btn group/nav relative w-10 h-10 shrink-0 rounded-lg flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
          isActive
            ? 'text-primary'
            : 'text-outline hover:text-on-surface hover:bg-surface-container/45'
        }`}
      >
        {isActive && (
          <motion.span
            layoutId="sidebar-desktop-active"
            transition={indicatorTransition}
            aria-hidden="true"
            className="absolute inset-0 rounded-lg bg-primary/12"
          >
            <span className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-primary" />
          </motion.span>
        )}
        <span
          className={`relative z-10 inline-flex items-center justify-center transition-transform duration-150 ${
            isActive ? 'scale-105' : 'group-hover/nav:scale-105'
          }`}
        >
          <AppIcon
            icon={item.icon}
            size="nav"
            filled={Boolean(isActive && item.fillWhenActive)}
          />
        </span>
        {item.id === 'inbox' && unreadCount > 0 && (
          <span className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[17px] text-center px-1 py-0.5 rounded-full bg-primary-container text-on-primary-container font-body text-[10.5px] font-medium leading-none tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
    );
  };

  const renderSecondaryContent = (isMobile = false) => (
    <div className="w-[220px] h-full flex flex-col py-3 px-2.5 gap-5 overflow-y-auto overscroll-contain">
      {/* Mailboxes Section */}
      <div className="flex flex-col gap-0.5">
        <span className="px-2.5 pb-1.5 font-body text-label-sm text-outline tracking-wide">
          Mailboxes
        </span>

        <button
          type="button"
          onClick={() => {
            onSelectMailbox('all-accounts');
            if (isMobile) onCloseMobileDrawer();
          }}
          className={`dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 font-body text-label-lg cursor-pointer ${
            activeRoute === 'inbox' &&
            inboxDisplayMode === 'all-accounts' &&
            selectedCategory === 'All'
              ? 'bg-primary/14 text-primary font-medium'
              : 'text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface'
          }`}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <AppIcon icon={Inbox} size={17} className="shrink-0" />
            <span className="truncate">All Inbox</span>
          </span>
          {unreadCount > 0 && (
            <span className="font-mono text-label-sm tabular-nums text-primary shrink-0">
              {unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectMailbox('unread');
            if (isMobile) onCloseMobileDrawer();
          }}
          className={`dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 font-body text-label-lg cursor-pointer ${
            activeRoute === 'inbox' && inboxDisplayMode === 'unread'
              ? 'bg-primary/14 text-primary font-medium'
              : 'text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface'
          }`}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <AppIcon icon={MailOpen} size={17} className="shrink-0" />
            <span className="truncate">Unread</span>
          </span>
          {unreadCount > 0 && (
            <span className="font-mono text-label-sm tabular-nums text-outline shrink-0">
              {unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onNavigate('starred');
            if (isMobile) onCloseMobileDrawer();
          }}
          className={`dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 font-body text-label-lg cursor-pointer ${
            activeRoute === 'starred'
              ? 'bg-primary/14 text-primary font-medium'
              : 'text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface'
          }`}
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <AppIcon
              icon={Star}
              size={17}
              filled={activeRoute === 'starred'}
              className="shrink-0"
            />
            <span className="truncate">Starred</span>
          </span>
          {starredCount > 0 && (
            <span className="font-mono text-label-sm tabular-nums text-outline shrink-0">
              {starredCount}
            </span>
          )}
        </button>
      </div>

      {/* Connected Accounts Section */}
      <div className="flex flex-col gap-0.5">
        <div className="px-2.5 pb-1.5 flex items-center justify-between">
          <span className="font-body text-label-sm text-outline tracking-wide">
            Accounts
          </span>
          <button
            type="button"
            onClick={() => {
              onNavigate('accounts');
              if (isMobile) onCloseMobileDrawer();
            }}
            aria-label="Manage Gmail accounts"
            title="Manage accounts"
            className="text-outline hover:text-primary transition-colors cursor-pointer"
          >
            <AppIcon icon={Plus} size={14} />
          </button>
        </div>

        {accounts.length === 0 ? (
          <button
            type="button"
            onClick={() => {
              onNavigate('accounts');
              if (isMobile) onCloseMobileDrawer();
            }}
            className="px-2.5 py-2 rounded-lg text-left font-body text-body-sm text-primary hover:bg-surface-container/60 cursor-pointer"
          >
            Connect a Gmail account
          </button>
        ) : (
          accounts.map((acc) => {
            const accUnread = unreadByAccount.get(acc.id) ?? 0;
            const isSelected =
              activeRoute === 'inbox' &&
              inboxDisplayMode === 'selected-account' &&
              selectedAccountId === acc.id;

            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  onSelectAccountInbox(acc.id);
                  if (isMobile) onCloseMobileDrawer();
                }}
                className={`dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 font-body text-label-md cursor-pointer ${
                  isSelected
                    ? 'bg-secondary-container/85 text-on-secondary-container font-medium'
                    : 'text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full ${acc.color} shrink-0`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{acc.name}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  {acc.error && (
                    <AppIcon
                      icon={AlertTriangle}
                      size={13}
                      className="text-error"
                      title={acc.status}
                    />
                  )}
                  {accUnread > 0 && (
                    <span className="font-mono text-label-sm tabular-nums text-outline">
                      {accUnread}
                    </span>
                  )}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Optional Enabled Categories Section */}
      {showCategorySection && (
        <div className="flex flex-col gap-0.5">
          <span className="px-2.5 pb-1.5 font-body text-label-sm text-outline tracking-wide">
            Categories
          </span>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('All');
              if (isMobile) onCloseMobileDrawer();
            }}
            className={`dvm-btn w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 font-body text-label-md cursor-pointer ${
              activeRoute === 'inbox' && selectedCategory === 'All'
                ? 'bg-secondary-container/80 text-primary font-medium'
                : 'text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface'
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <AppIcon icon={Tag} size={15} className="shrink-0" />
              <span className="truncate">All mail</span>
            </span>
          </button>
          {enabledCategories.map((cat) => {
            const catUnread = unreadByCategory.get(cat) ?? 0;
            const isSelected = activeRoute === 'inbox' && selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  onSelectCategory(cat);
                  if (isMobile) onCloseMobileDrawer();
                }}
                className={`dvm-btn w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 font-body text-label-md cursor-pointer ${
                  isSelected
                    ? 'bg-secondary-container/80 text-primary font-medium'
                    : 'text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-outline/60 shrink-0" />
                  <span className="truncate">{cat}</span>
                </span>
                {catUnread > 0 && (
                  <span className="font-mono text-label-sm tabular-nums text-outline shrink-0">
                    {catUnread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Mobile-only Quick Links for Search / Settings / Lock */}
      {isMobile && (
        <div className="mt-auto pt-3 border-t border-outline-variant/25 flex flex-col gap-0.5">
          <button
            type="button"
            onClick={() => {
              onNavigate('search');
              onCloseMobileDrawer();
            }}
            className="dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 font-body text-label-md text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface cursor-pointer"
          >
            <AppIcon icon={Search} size={16} />
            <span>Search</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('states');
              onCloseMobileDrawer();
            }}
            className="dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 font-body text-label-md text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface cursor-pointer"
          >
            <AppIcon icon={Layers} size={16} />
            <span>States gallery</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('settings');
              onCloseMobileDrawer();
            }}
            className="dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 font-body text-label-md text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface cursor-pointer"
          >
            <AppIcon icon={Settings} size={16} />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseMobileDrawer();
              onLock();
            }}
            className="dvm-btn w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 font-body text-label-md text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface cursor-pointer"
          >
            <AppIcon icon={Lock} size={16} />
            <span>Lock app</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Level 1: Desktop Primary Icon Dock */}
      <motion.aside
        ref={asideRef}
        aria-label="Primary navigation"
        onScroll={hideTooltip}
        initial={
          portalReveal && motionMode === 'full'
            ? { opacity: 0, x: -12 }
            : portalReveal && motionMode === 'reduced'
              ? { opacity: 0 }
              : false
        }
        animate={{ opacity: 1, x: 0 }}
        transition={{
          duration: motionMode === 'reduced' ? 0.16 : 0.32,
          delay: portalReveal && motionMode === 'full' ? 0.02 : 0,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="hidden md:flex md:h-full md:overflow-y-auto md:overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden w-[64px] shrink-0 bg-surface-container-lowest border-r border-outline-variant/25 flex-col items-center justify-between gap-gutter-lg py-4 z-20 dvm-surface-theme"
      >
        <nav aria-label="Workspace sections" className="flex flex-col items-center gap-2 shrink-0">
          <div className="flex flex-col items-center gap-1.5">
            {readingItems.map(renderDockButton)}
          </div>
        </nav>

        {/* Bottom: Utility Actions */}
        <div className="flex flex-col items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('states')}
            onMouseEnter={(e) => showTooltip(e.currentTarget, 'States gallery')}
            onMouseLeave={hideTooltip}
            onFocus={(e) => showTooltip(e.currentTarget, 'States gallery')}
            onBlur={hideTooltip}
            aria-current={activeRoute === 'states' ? 'page' : undefined}
            aria-label="Empty and error states"
            className={`nav-item dvm-btn relative w-9 h-9 shrink-0 rounded-lg flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
              activeRoute === 'states'
                ? 'text-primary'
                : 'text-outline hover:text-on-surface hover:bg-surface-container/45'
            }`}
          >
            {activeRoute === 'states' && (
              <motion.span
                layoutId="sidebar-desktop-active"
                transition={indicatorTransition}
                aria-hidden="true"
                className="absolute inset-0 rounded-lg bg-primary/12"
              >
                <span className="absolute -left-3.5 top-2 bottom-2 w-[3px] rounded-r-full bg-primary" />
              </motion.span>
            )}
            <span className="relative z-10 inline-flex items-center justify-center">
              <AppIcon icon={Layers} size={17} />
            </span>
          </button>

          <button
            type="button"
            onClick={onLock}
            onMouseEnter={(e) => showTooltip(e.currentTarget, 'Lock app')}
            onMouseLeave={hideTooltip}
            onFocus={(e) => showTooltip(e.currentTarget, 'Lock app')}
            onBlur={hideTooltip}
            aria-label="Lock session"
            className="nav-item dvm-btn relative w-9 h-9 shrink-0 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container/45 flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
          >
            <span className="inline-flex items-center justify-center">
              <AppIcon icon={Lock} size={17} />
            </span>
          </button>
        </div>
      </motion.aside>

      {/* Level 2: Desktop Collapsible Contextual Navigation Panel */}
      <AnimatePresence initial={false}>
        {secondaryNavOpen && (
          <motion.aside
            key="secondary-nav-panel"
            aria-label="Mailboxes and accounts"
            initial={motionMode === 'off' ? false : { width: 0, opacity: 0 }}
            animate={{ width: 220, opacity: 1 }}
            exit={motionMode === 'off' ? undefined : { width: 0, opacity: 0 }}
            transition={drawerTransition}
            className="hidden md:flex shrink-0 h-full overflow-hidden bg-surface-container-low/95 border-r border-outline-variant/25 z-10 dvm-surface-theme"
          >
            {renderSecondaryContent(false)}
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Mobile Slide-Over Mailbox & Accounts Drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <motion.div
            key="mobile-drawer-backdrop"
            initial={motionMode === 'off' ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={motionMode === 'off' ? undefined : { opacity: 0 }}
            transition={drawerTransition}
            className="md:hidden fixed inset-0 z-40 bg-scrim/65 flex"
            onClick={(e) => {
              if (e.target === e.currentTarget) onCloseMobileDrawer();
            }}
          >
            <motion.aside
              aria-label="Mobile mailbox drawer"
              initial={motionMode === 'off' ? false : { x: -240 }}
              animate={{ x: 0 }}
              exit={motionMode === 'off' ? undefined : { x: -240 }}
              transition={drawerTransition}
              className="h-full bg-surface-container-lowest border-r border-outline-variant/30 flex flex-col shadow-2xl shadow-shadow/70"
            >
              <div className="px-3.5 py-3 border-b border-outline-variant/25 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BrandLogo width={28} height={14} />
                  <BrandWordmark size="sm" />
                </div>
                <button
                  type="button"
                  onClick={onCloseMobileDrawer}
                  aria-label="Close navigation menu"
                  className="dvm-btn w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  <AppIcon icon={X} size={17} />
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderSecondaryContent(true)}</div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Dock Tooltip Portal */}
      {tooltip &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            style={{ top: `${tooltip.top}px`, left: `${tooltip.left}px` }}
            className="fixed -translate-y-1/2 pointer-events-none px-2.5 py-1 rounded-md bg-surface-container-high text-on-surface font-body text-label-md whitespace-nowrap border border-outline-variant/35 shadow-lg shadow-shadow/50 z-40"
          >
            {tooltip.label}
          </span>,
          document.body
        )}

      {/* Mobile Bottom Touch Navigation */}
      <AnimatePresence>
        {!hideMobileNav && (
          <motion.nav
            key="mobile-nav-bar"
            aria-label="Mobile navigation"
            initial={motionMode === 'off' ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={motionMode === 'off' ? undefined : { opacity: 0, y: 12 }}
            transition={drawerTransition}
            className="md:hidden fixed bottom-0 inset-x-0 bg-surface-container-lowest/90 backdrop-blur-md border-t border-outline-variant/30 px-gutter-md py-gutter-xs flex items-center justify-around z-20"
          >
            {mobileNavItems.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`dvm-btn relative flex flex-col items-center justify-center gap-0.5 px-gutter-sm py-1.5 min-w-[56px] min-h-[44px] rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
                    isActive ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-mobile-active"
                      transition={indicatorTransition}
                      aria-hidden="true"
                      className="absolute inset-x-2 top-0.5 h-0.5 rounded-full bg-primary"
                    />
                  )}
                  <span
                    className={`inline-flex items-center justify-center transition-transform duration-150 ${
                      isActive ? 'scale-105' : ''
                    }`}
                  >
                    <AppIcon
                      icon={item.icon}
                      size="nav"
                      filled={Boolean(isActive && item.fillWhenActive)}
                    />
                  </span>
                  <span className="font-body text-label-sm whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  );
}
