import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCheck,
  Clock,
  CloudOff,
  Copy,
  Inbox,
  KeyRound,
  Link2,
  MailOpen,
  Star,
  UserX,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getPanelContentVariants } from '../motion/tokens';
import {
  Account,
  AppRoute,
  AppSettings,
  EmailMessage,
  GmailCategory,
  InboxCondition,
} from '../types';
import { AppIcon } from './AppIcon';
import { DropdownMenu, DropdownMenuEntry } from './DropdownMenu';
import { EmailReaderPanel } from './EmailReaderPanel';
import { AnimatedTextLoader } from './uiverse/AnimatedTextLoader';
import { InboxDisplayMode, InboxModeSelector } from './uiverse/InboxModeSelector';

interface InboxScreenProps {
  accounts: Account[];
  emails: EmailMessage[];
  settings: AppSettings;
  inboxCondition: InboxCondition;
  inboxError?: string | null;
  displayMode: InboxDisplayMode;
  onChangeDisplayMode: (mode: InboxDisplayMode) => void;
  selectedAccountId: string;
  onChangeSelectedAccountId: (accountId: string) => void;
  selectedCategory: 'All' | GmailCategory;
  onChangeSelectedCategory: (category: 'All' | GmailCategory) => void;
  searchQuery: string;
  onClearSearch: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  onLoadMore: () => void;
  canLoadMore: boolean;
  loadingMore: boolean;
  onSetInboxCondition: (condition: InboxCondition) => void;
  onSelectEmail: (id: string) => void;
  onMarkAllRead: (accountId?: string) => void;
  onToggleStar: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
  onReconnectAccount: (accountId: string) => void;
  onShowToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
  mobileReadingOpen: boolean;
  onSetMobileReadingOpen: (open: boolean) => void;
  portalReveal?: boolean;
  motionMode?: EffectiveMotionMode;
}

export function InboxScreen({
  accounts,
  emails,
  settings,
  inboxCondition,
  inboxError,
  displayMode,
  onChangeDisplayMode,
  selectedAccountId,
  onChangeSelectedAccountId,
  selectedCategory,
  onChangeSelectedCategory,
  searchQuery,
  onClearSearch,
  isRefreshing,
  onRefresh,
  onLoadMore,
  canLoadMore,
  loadingMore,
  onSetInboxCondition,
  onSelectEmail,
  onMarkAllRead,
  onToggleStar,
  onNavigate,
  onReconnectAccount,
  onShowToast,
  mobileReadingOpen,
  onSetMobileReadingOpen,
  portalReveal = false,
  motionMode = 'full',
}: InboxScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(emails[0]?.id ?? null);
  const [splitPct, setSplitPct] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('dotv_split_pct');
      if (saved) {
        const parsed = parseFloat(saved);
        if (parsed >= 28 && parsed <= 62) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return 40;
  });

  const [starredPopId, setStarredPopId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const rowRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const starPopTimerRef = useRef<number | null>(null);

  const activeFilter = displayMode === 'selected-account' ? selectedAccountId : 'all';

  const enabledCategories = useMemo(
    () =>
      (Object.keys(settings.categories) as GmailCategory[]).filter(
        (cat) => settings.categories[cat]
      ),
    [settings.categories]
  );

  const showCategoryTabs =
    enabledCategories.length > 1 ||
    enabledCategories.some((c) => c !== 'Primary');

  const totalConnectedUnread = useMemo(() => {
    const connectedIds = new Set(accounts.map((a) => a.id));
    return emails.filter((e) => connectedIds.has(e.accountId) && e.unread).length;
  }, [accounts, emails]);

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const unreadByCategory = useMemo(() => {
    const map = new Map<GmailCategory, number>();
    const connectedIds = new Set(accounts.map((a) => a.id));
    emails.forEach((e) => {
      if (!connectedIds.has(e.accountId) || !e.unread) return;
      if (activeFilter !== 'all' && e.accountId !== activeFilter) return;
      map.set(e.category, (map.get(e.category) ?? 0) + 1);
    });
    return map;
  }, [accounts, activeFilter, emails]);

  const filteredEmails = useMemo(() => {
    if (inboxCondition === 'empty') return [];
    const connectedIds = new Set(accounts.map((a) => a.id));
    return emails.filter((e) => {
      if (!connectedIds.has(e.accountId)) return false;
      const matchesAccount = activeFilter === 'all' || e.accountId === activeFilter;
      const matchesUnread = displayMode !== 'unread' || e.unread;
      const matchesCategory =
        !showCategoryTabs || selectedCategory === 'All' || e.category === selectedCategory;
      const matchesQuery =
        !trimmedQuery ||
        [
          e.sender,
          e.senderEmail,
          e.subject,
          e.preview,
          e.otp ?? '',
          ...e.body,
        ].some((field) => field.toLowerCase().includes(trimmedQuery));
      return matchesAccount && matchesUnread && matchesCategory && matchesQuery;
    });
  }, [
    accounts,
    activeFilter,
    displayMode,
    emails,
    inboxCondition,
    selectedCategory,
    showCategoryTabs,
    trimmedQuery,
  ]);

  useEffect(() => {
    if (filteredEmails.length > 0 && selectedId && !filteredEmails.some((m) => m.id === selectedId)) {
      setSelectedId(filteredEmails[0].id);
    } else if (filteredEmails.length > 0 && !selectedId) {
      setSelectedId(filteredEmails[0].id);
    }
  }, [filteredEmails, selectedId]);

  const unreadCount = useMemo(
    () => filteredEmails.filter((e) => e.unread).length,
    [filteredEmails]
  );

  const selectedEmail = useMemo(
    () => emails.find((e) => e.id === selectedId) ?? null,
    [emails, selectedId]
  );

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    accounts.forEach((a) => map.set(a.id, a));
    return map;
  }, [accounts]);

  const activeAccount = activeFilter !== 'all' ? accountMap.get(activeFilter) : undefined;
  const headerTitle =
    displayMode === 'unread'
      ? 'Unread'
      : displayMode === 'selected-account' && activeAccount
        ? activeAccount.name
        : 'Inbox';

  const handleOpenEmail = (id: string) => {
    setSelectedId(id);
    onSetMobileReadingOpen(true);
  };

  useEffect(() => { if (selectedId) onSelectEmail(selectedId); }, [selectedId, onSelectEmail]);

  const copyText = (value: string, toastMessage: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    onShowToast(toastMessage);
  };

  // Resizer drag logic
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.min(62, Math.max(28, ((e.clientX - rect.left) / rect.width) * 100));
      const rounded = Number(pct.toFixed(1));
      setSplitPct(rounded);
      try {
        localStorage.setItem('dotv_split_pct', String(rounded));
      } catch {
        // ignore
      }
    };

    const onMouseUp = () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  // Keyboard shortcuts (J, K, Enter, Esc, S — "/" is handled globally by TopBar)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;

      const idx = filteredEmails.findIndex((m) => m.id === selectedId);

      if (e.key === 'j' || e.key === 'J') {
        if (!filteredEmails.length) return;
        const next = filteredEmails[Math.min(filteredEmails.length - 1, idx + 1)];
        if (next) {
          setSelectedId(next.id);
          onSelectEmail(next.id);
          rowRefs.current[next.id]?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'k' || e.key === 'K') {
        if (!filteredEmails.length) return;
        const prev = filteredEmails[Math.max(0, idx <= 0 ? 0 : idx - 1)];
        if (prev) {
          setSelectedId(prev.id);
          onSelectEmail(prev.id);
          rowRefs.current[prev.id]?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Enter') {
        if (selectedId) {
          onSelectEmail(selectedId);
          onSetMobileReadingOpen(true);
        } else if (filteredEmails[0]) {
          handleOpenEmail(filteredEmails[0].id);
        }
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        onSetMobileReadingOpen(false);
      } else if (e.key === 's' || e.key === 'S') {
        const cur = idx >= 0 ? filteredEmails[idx] : null;
        if (cur) {
          onToggleStar(cur.id);
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [filteredEmails, onSelectEmail, onSetMobileReadingOpen, onToggleStar, selectedId]);

  useEffect(() => {
    return () => {
      if (starPopTimerRef.current) {
        window.clearTimeout(starPopTimerRef.current);
      }
    };
  }, []);

  const triggerStarPop = (id: string) => {
    setStarredPopId(id);
    if (starPopTimerRef.current) {
      window.clearTimeout(starPopTimerRef.current);
    }
    starPopTimerRef.current = window.setTimeout(() => {
      setStarredPopId((cur) => (cur === id ? null : cur));
    }, 260);
  };

  const showProgressBar = isRefreshing || inboxCondition === 'refreshing';
  const panelVariants = getPanelContentVariants(motionMode);

  return (
    <main
      ref={containerRef}
      id="workspace-split"
      className="flex-1 flex flex-col md:flex-row min-w-0 min-h-screen md:h-full md:min-h-0 md:overflow-hidden"
    >
      {/* Email List Panel */}
      <motion.section
        id="list-panel"
        aria-label="Email list"
        initial={
          portalReveal && motionMode === 'full'
            ? { opacity: 0, y: 12 }
            : portalReveal && motionMode === 'reduced'
              ? { opacity: 0 }
              : false
        }
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: motionMode === 'reduced' ? 0.16 : 0.36,
          delay: portalReveal && motionMode === 'full' ? 0.11 : 0,
          ease: [0.16, 1, 0.3, 1],
        }}
        style={{ flexBasis: `${splitPct}%` }}
        className={`${
          mobileReadingOpen && selectedEmail ? 'hidden md:flex' : 'flex'
        } @container w-full md:w-auto md:max-w-[min(62%,calc(100%-341px))] flex-col bg-surface md:min-w-[300px] min-h-screen md:min-h-0 md:h-full md:overflow-hidden`}
      >
        {/* Clean Inbox Toolbar Header */}
        <header
          className={`shrink-0 px-4 pt-3 flex flex-col gap-2.5 bg-surface/95 backdrop-blur-sm md:bg-surface sticky md:static top-14 z-10 ${
            showCategoryTabs ? 'pb-0' : 'pb-2.5 border-b border-outline-variant/25'
          }`}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              {activeAccount && displayMode === 'selected-account' && (
                <span
                  className={`w-2 h-2 rounded-full ${activeAccount.color} shrink-0`}
                  aria-hidden="true"
                />
              )}
              <h1 className="font-headline text-title-lg text-on-surface leading-tight truncate">
                {headerTitle}
              </h1>
              <span className="font-body text-label-md text-primary tabular-nums whitespace-nowrap shrink-0">
                {unreadCount > 0 ? `${unreadCount} unread` : `${filteredEmails.length} messages`}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onMarkAllRead(activeFilter)}
              disabled={unreadCount === 0}
              aria-label="Mark all visible messages as read"
              title="Mark all as read"
              className="dvm-btn inline-flex shrink-0 items-center gap-1.5 px-2 py-1 rounded-md text-on-surface-variant hover:bg-surface-container/75 hover:text-primary font-body text-label-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <AppIcon icon={CheckCheck} size={15} />
              <span className="hidden @[380px]:inline">Mark read</span>
            </button>
          </div>

          {/* 3-Option Animated Radio Selector (All accounts / Selected account / Unread) */}
          <InboxModeSelector
            compact
            value={displayMode}
            onChange={(nextMode) => {
              onChangeDisplayMode(nextMode);
              if (nextMode === 'selected-account' && !selectedAccountId && accounts[0]?.id) {
                onChangeSelectedAccountId(accounts[0].id);
              }
            }}
            selectedAccountLabel={accountMap.get(selectedAccountId)?.name}
            unreadCount={totalConnectedUnread}
          />

          {/* Gmail-Inspired Horizontal Underline Category Tabs (when enabled in Settings) */}
          {showCategoryTabs && (
            <div
              role="tablist"
              aria-label="Inbox categories"
              className="flex items-center gap-1 border-b border-outline-variant/25 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'All'}
                onClick={() => onChangeSelectedCategory('All')}
                className={`relative px-3 py-2 border-b-2 font-body text-label-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedCategory === 'All'
                    ? 'border-primary text-primary font-medium'
                    : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container/35'
                }`}
              >
                All mail
              </button>
              {enabledCategories.map((cat) => {
                const catUnread = unreadByCategory.get(cat) ?? 0;
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeSelectedCategory(cat)}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-2 border-b-2 font-body text-label-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'border-primary text-primary font-medium'
                        : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container/35'
                    }`}
                  >
                    <span>{cat}</span>
                    {catUnread > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-primary' : 'text-outline'
                        }`}
                      >
                        {catUnread}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Active TopBar Search Filter Bar */}
        <AnimatePresence initial={false}>
          {trimmedQuery && (
            <motion.div
              key="inbox-search-filter"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="shrink-0 px-4 py-2 bg-surface-container-low/85 border-b border-outline-variant/20 flex items-center justify-between gap-2"
            >
              <span className="font-body text-label-sm text-on-surface-variant truncate">
                Filtering for{' '}
                <span className="text-on-surface font-medium">&ldquo;{searchQuery.trim()}&rdquo;</span>
                <span className="text-outline tabular-nums">
                  {' '}· {filteredEmails.length} {filteredEmails.length === 1 ? 'match' : 'matches'}
                </span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('search')}
                  className="font-body text-label-sm text-primary hover:underline cursor-pointer"
                >
                  Full search
                </button>
                <button
                  type="button"
                  onClick={onClearSearch}
                  aria-label="Clear filter"
                  className="dvm-btn w-6 h-6 rounded-full flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer"
                >
                  <AppIcon icon={X} size={13} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Subtle Refresh Bar + Animated Sync Status */}
        <AnimatePresence initial={false}>
          {showProgressBar && (
            <motion.div
              key="inbox-sync-bar"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="shrink-0 flex flex-col"
            >
              <div className="h-0.5 w-full bg-surface-container overflow-hidden">
                <div className="h-full w-1/2 bg-accent animate-bar" />
              </div>
              <div className="px-4 py-1.5 bg-surface-container-low/75 flex items-center justify-between gap-2">
                <AnimatedTextLoader prefix="Gmail:" className="border-0 bg-transparent px-0 py-0" />
                <span className="font-mono text-mono-sm text-outline tabular-nums">
                  {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Condition Banners (when triggered from States Gallery) */}
        <AnimatePresence initial={false}>
          {inboxCondition === 'connection-error' && (
            <motion.div
              key="banner-connection-error"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-3 mt-2.5 p-3 rounded-lg bg-error-container/40 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AppIcon icon={CloudOff} size="nav" className="text-error shrink-0" />
                <span className="font-body text-body-sm text-on-surface truncate">
                  {inboxError ?? 'Could not synchronize one or more Gmail accounts.'}
                </span>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                className="dvm-btn px-2.5 py-1 rounded-md bg-error text-on-error font-body text-label-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </motion.div>
          )}

          {inboxCondition === 'session-expired' && (
            <motion.div
              key="banner-session-expired"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-3 mt-2.5 p-3 rounded-lg bg-error-container/40 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AppIcon icon={Clock} size="nav" className="text-warning shrink-0" />
                <span className="font-body text-body-sm text-on-surface truncate">
                  A Gmail account needs to be reconnected.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const expiredAcc = accounts.find((a) => a.error);
                  if (expiredAcc) onReconnectAccount(expiredAcc.id);
                  onSetInboxCondition('normal');
                }}
                className="dvm-btn px-2.5 py-1 rounded-md bg-primary-container text-on-primary-container font-body text-label-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reconnect
              </button>
            </motion.div>
          )}

          {inboxCondition === 'offline' && (
            <motion.div
              key="banner-offline"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-3 mt-2.5 p-3 rounded-lg bg-surface-container/75 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AppIcon icon={WifiOff} size="nav" className="text-error shrink-0" />
                <span className="font-body text-body-sm text-on-surface-variant truncate">
                  Network offline. Showing cached messages.
                </span>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                className="dvm-btn px-2.5 py-1 rounded-md bg-surface-container-high text-on-surface font-body text-label-sm font-medium whitespace-nowrap shrink-0 cursor-pointer hover:bg-surface-bright"
              >
                Check
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Loading Skeleton / Empty / Continuous Gmail-Style Messages List */}
        <AnimatePresence mode="wait" initial={false}>
          {inboxCondition === 'loading' ? (
            <motion.div
              key="inbox-loading"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 p-gutter-lg flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-2 pb-1">
                <AnimatedTextLoader
                  prefix="Sync:"
                  words={['Loading emails', 'Syncing accounts', 'Fetching messages', 'Updating inbox']}
                />
              </div>
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="p-gutter-md rounded-lg bg-surface-container/70 flex flex-col gap-gutter-xs"
                >
                  <div className="h-3.5 w-1/3 rounded bg-surface-container-highest animate-pulse" />
                  <div className="h-3 w-4/5 rounded bg-surface-container-high animate-pulse" />
                  <div className="h-2.5 w-2/3 rounded bg-surface-container-high/60 animate-pulse" />
                </div>
              ))}
            </motion.div>
          ) : accounts.length === 0 ? (
            <motion.div
              key="inbox-no-accounts"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 p-section flex flex-col items-center justify-center text-center gap-gutter-md"
            >
              <div className="w-14 h-14 rounded-xl bg-surface-container/75 flex items-center justify-center text-primary">
                <AppIcon icon={UserX} size={26} />
              </div>
              <h2 className="font-body text-title-lg text-on-surface">No connected Gmail accounts</h2>
              <p className="font-body text-body-md text-on-surface-variant max-w-xs">
                Add a Gmail account via Google OAuth to start reading messages.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="dvm-btn min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-primary-container text-on-primary-container font-body text-label-md hover:bg-primary hover:text-on-primary cursor-pointer"
              >
                Add Gmail account
              </button>
            </motion.div>
          ) : filteredEmails.length === 0 ? (
            <motion.div
              key="inbox-empty"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 p-section flex flex-col items-center justify-center text-center gap-gutter-md"
            >
              <div className="w-14 h-14 rounded-xl bg-surface-container/75 flex items-center justify-center text-primary">
                <AppIcon icon={Inbox} size={26} />
              </div>
              <h2 className="font-body text-title-lg text-on-surface">
                {inboxCondition === 'empty'
                  ? 'Inbox is clear'
                  : trimmedQuery
                    ? 'No matching messages'
                    : displayMode === 'unread'
                      ? 'No unread messages'
                      : 'No matching messages'}
              </h2>
              <p className="font-body text-body-md text-on-surface-variant max-w-xs">
                {inboxCondition === 'empty'
                  ? 'No incoming messages across your connected Gmail accounts.'
                  : trimmedQuery
                    ? `No messages matched "${searchQuery.trim()}" in this view.`
                    : 'No messages match the current account or filter selection.'}
              </p>
              {canLoadMore && <button type="button" disabled={loadingMore} onClick={onLoadMore} className="dvm-btn min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface cursor-pointer">{loadingMore ? 'Loading…' : 'Load more messages'}</button>}
              {inboxCondition !== 'empty' &&
              (trimmedQuery ||
                displayMode !== 'all-accounts' ||
                (showCategoryTabs && selectedCategory !== 'All')) ? (
                <button
                  type="button"
                  onClick={() => {
                    if (trimmedQuery) onClearSearch();
                    onChangeDisplayMode('all-accounts');
                    onChangeSelectedCategory('All');
                  }}
                  className="dvm-btn min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high cursor-pointer"
                >
                  Show all messages
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="dvm-btn min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high cursor-pointer"
                >
                  Refresh inbox
                </button>
              )}
            </motion.div>
          ) : (
            <motion.ul
              key={`list-${displayMode}-${selectedCategory}-${activeFilter}`}
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-outline-variant/20 pb-20 md:pb-2"
              role="listbox"
              aria-label="Messages"
            >
              {filteredEmails.map((item) => {
                const isSelected = item.id === selectedId;
                const acc = accountMap.get(item.accountId);
                const rowBg = isSelected
                  ? 'bg-secondary-container/70 border-l-2 border-l-primary'
                  : item.unread
                    ? 'bg-surface-container/30 hover:bg-surface-container/60 border-l-2 border-l-transparent'
                    : 'bg-transparent hover:bg-surface-container/45 border-l-2 border-l-transparent';

                return (
                  <li
                    key={item.id}
                    ref={(el) => {
                      rowRefs.current[item.id] = el;
                    }}
                    role="option"
                    tabIndex={0}
                    aria-selected={isSelected}
                    onClick={() => handleOpenEmail(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenEmail(item.id);
                      }
                    }}
                    className={`group relative cursor-pointer px-4 ${
                      settings.density === 'compact'
                        ? 'py-2 gap-0.5'
                        : settings.density === 'spacious'
                          ? 'py-3.5 gap-1.5'
                          : 'py-2.5 gap-1'
                    } flex flex-col transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${rowBg}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.unread && (
                          <>
                            <span
                              className="w-2 h-2 rounded-full bg-accent shrink-0"
                              aria-hidden="true"
                            />
                            <span className="sr-only">Unread</span>
                          </>
                        )}
                        <span
                          className={`font-body text-title-md truncate ${
                            item.unread
                              ? 'text-on-surface font-semibold'
                              : 'text-on-surface-variant font-medium'
                          }`}
                        >
                          {item.sender}
                        </span>
                        {item.important && (
                          <AppIcon
                            icon={Bookmark}
                            size={13}
                            filled
                            className="text-warning shrink-0"
                            title="Important"
                          />
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <span
                          className={`font-body text-label-sm tabular-nums mr-1 ${
                            item.unread ? 'text-primary font-medium' : 'text-outline'
                          }`}
                        >
                          {item.time}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerStarPop(item.id);
                            onToggleStar(item.id);
                          }}
                          aria-label={item.starred ? 'Unstar message' : 'Star message'}
                          className="dvm-btn w-7 h-7 rounded-full flex items-center justify-center hover:bg-surface-container-highest text-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                        >
                          <span
                            className={`inline-flex items-center justify-center ${
                              starredPopId === item.id ? 'dvm-star-pop' : ''
                            } ${item.starred ? 'text-warning' : 'text-outline'}`}
                          >
                            <AppIcon icon={Star} size={15} filled={item.starred} />
                          </span>
                        </button>
                        <DropdownMenu
                          stopPropagation
                          triggerLabel={`Actions for ${item.subject}`}
                          triggerSize={15}
                          triggerClassName="w-7 h-7 rounded-full text-outline hover:text-on-surface hover:bg-surface-container-highest opacity-85 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 aria-[expanded=true]:opacity-100"
                          items={[
                            {
                              id: 'open',
                              label: 'Open email',
                              icon: MailOpen,
                              onSelect: () => handleOpenEmail(item.id),
                            },
                            {
                              id: 'copy-sender',
                              label: 'Copy email address',
                              icon: Copy,
                              onSelect: () =>
                                copyText(item.senderEmail, `Copied ${item.senderEmail}`),
                            },
                            {
                              id: 'star',
                              label: item.starred ? 'Remove star' : 'Star message',
                              icon: Star,
                              onSelect: () => onToggleStar(item.id),
                            },
                            ...(item.otp
                              ? [
                                  {
                                    id: 'copy-otp',
                                    label: `Copy code (${item.otp})`,
                                    icon: KeyRound,
                                    onSelect: () =>
                                      copyText(
                                        item.otp!,
                                        `Verification code ${item.otp} copied`
                                      ),
                                  } satisfies DropdownMenuEntry,
                                ]
                              : []),
                            ...(item.authLink
                              ? [
                                  {
                                    id: 'copy-link',
                                    label: 'Copy email link',
                                    icon: Link2,
                                    onSelect: () =>
                                      copyText(
                                        item.authLink!.url,
                                        'Authentication link copied'
                                      ),
                                  } satisfies DropdownMenuEntry,
                                ]
                              : []),
                          ]}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-body text-body-md truncate ${
                          item.unread
                            ? 'text-on-surface font-semibold'
                            : 'text-on-surface-variant'
                        }`}
                      >
                        {item.subject}
                      </span>
                      {activeFilter === 'all' && acc && (
                        <span className="inline-flex items-center gap-1.5 text-outline font-body text-label-sm shrink-0">
                          <span className={`w-1.5 h-1.5 rounded-full ${acc.color}`} aria-hidden="true" />
                          <span>{acc.name}</span>
                        </span>
                      )}
                    </div>

                    <p
                      className={`font-body text-body-sm text-on-surface-variant/85 ${
                        settings.density === 'spacious' ? 'line-clamp-2' : 'line-clamp-1'
                      }`}
                    >
                      {item.preview}
                    </p>
                  </li>
                );
              })}
              {canLoadMore && <li className="p-4"><button type="button" disabled={loadingMore} onClick={onLoadMore} className="px-4 py-2 rounded-md bg-surface-container text-primary">{loadingMore ? 'Loading…' : 'Load more messages'}</button></li>}
            </motion.ul>
          )}
        </AnimatePresence>
      </motion.section>

      {/* Draggable Resize Handle */}
      <div
        id="panel-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize email list and reading panel"
        tabIndex={0}
        onMouseDown={() => {
          draggingRef.current = true;
          document.body.style.userSelect = 'none';
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            setSplitPct((p) => Math.max(28, Number((p - 2).toFixed(1))));
          } else if (e.key === 'ArrowRight') {
            setSplitPct((p) => Math.min(62, Number((p + 2).toFixed(1))));
          }
        }}
        className="group relative hidden md:flex w-px md:h-full cursor-col-resize bg-outline-variant/25 hover:bg-accent/70 active:bg-accent focus-visible:outline-none focus-visible:bg-accent items-center justify-center transition-colors duration-150 shrink-0 z-10"
      >
        <div className="absolute inset-y-0 -inset-x-1.5 flex items-center justify-center">
          <div className="w-1 h-8 rounded-full bg-outline-variant/0 group-hover:bg-accent/80 group-active:bg-accent group-focus-visible:bg-accent transition-colors duration-150" />
        </div>
      </div>

      {/* Email Reading Panel */}
      <motion.section
        id="reading-panel"
        aria-label="Email reading panel"
        initial={
          portalReveal && motionMode === 'full'
            ? { opacity: 0, y: 14 }
            : portalReveal && motionMode === 'reduced'
              ? { opacity: 0 }
              : false
        }
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: motionMode === 'reduced' ? 0.18 : 0.38,
          delay: portalReveal && motionMode === 'full' ? 0.21 : 0,
          ease: [0.16, 1, 0.3, 1],
        }}
        className={`${
          mobileReadingOpen && selectedEmail ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 bg-surface-container-low flex-col md:min-w-[340px] min-h-screen md:min-h-0 md:h-full md:overflow-hidden`}
      >
        <EmailReaderPanel
          message={selectedEmail}
          account={selectedEmail ? accountMap.get(selectedEmail.accountId) : undefined}
          onToggleStar={onToggleStar}
          onClose={() => {
            setSelectedId(null);
            onSetMobileReadingOpen(false);
          }}
          onMobileBack={() => onSetMobileReadingOpen(false)}
          onShowToast={onShowToast}
          motionMode={motionMode}
        />
      </motion.section>
    </main>
  );
}
