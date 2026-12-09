import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AccountsScreen } from './components/AccountsScreen';
import { LogoProvider } from './components/BrandLogo';
import { IconGallery } from './components/IconGallery';
import { InboxScreen } from './components/InboxScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { LoginScreen } from './components/LoginScreen';
import { RightUtilityRail } from './components/RightUtilityRail';
import { SearchScreen } from './components/SearchScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { Sidebar } from './components/Sidebar';
import { StarredScreen } from './components/StarredScreen';
import { StatesGalleryScreen } from './components/StatesGalleryScreen';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import type { InboxDisplayMode } from './components/uiverse/InboxModeSelector';
import {
  INITIAL_ACCOUNTS,
  INITIAL_EMAILS,
  INITIAL_SETTINGS,
} from './data/initialData';
import {
  DEFAULT_LOGO_VARIANT_ID,
  getLogoVariant,
  isLogoVariantId,
} from './data/logoVariants';
import { getPageVariants } from './motion/tokens';
import { useEffectiveMotion } from './motion/useMotionPreference';
import {
  Account,
  AccountColor,
  AppRoute,
  AppSettings,
  EmailMessage,
  GmailCategory,
  InboxCondition,
  ToastPayload,
  ToastTone,
} from './types';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => {
    try {
      if (window.location.hash === '#icons') {
        return 'icons';
      }
      const signedIn = sessionStorage.getItem('dotv_unlocked') === 'true';
      return signedIn ? 'inbox' : 'login';
    } catch {
      return 'login';
    }
  });

  const [accounts, setAccounts] = useState<Account[]>(() =>
    readStorage('dotv_accounts', INITIAL_ACCOUNTS)
  );
  const [emails, setEmails] = useState<EmailMessage[]>(() =>
    readStorage('dotv_emails', INITIAL_EMAILS)
  );
  const [settings, setSettings] = useState<AppSettings>(() => {
    const stored = readStorage<Partial<AppSettings>>('dotv_settings', {});
    return {
      ...INITIAL_SETTINGS,
      ...stored,
      logoVariant: isLogoVariantId(stored.logoVariant)
        ? stored.logoVariant
        : DEFAULT_LOGO_VARIANT_ID,
    };
  });

  const effectiveMotion = useEffectiveMotion(settings.motionPreference);

  const [inboxCondition, setInboxCondition] = useState<InboxCondition>('normal');
  const [inboxDisplayMode, setInboxDisplayMode] = useState<InboxDisplayMode>(() =>
    settings.defaultInboxMode === 'per-account' && accounts[0]?.id
      ? 'selected-account'
      : 'all-accounts'
  );
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    () => accounts[0]?.id ?? ''
  );
  const [selectedCategory, setSelectedCategory] = useState<'All' | GmailCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [secondaryNavOpen, setSecondaryNavOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dotv_secondary_nav');
      if (saved === 'true') return true;
      if (saved === 'false') return false;
      return typeof window !== 'undefined' ? window.innerWidth >= 1280 : true;
    } catch {
      return true;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncLabel, setSyncLabel] = useState('Synced 1m ago');
  const [mobileReadingOpen, setMobileReadingOpen] = useState(false);
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const [lockReason, setLockReason] = useState<string | null>(null);
  const [enteredFromLoading, setEnteredFromLoading] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const prevDefaultInboxModeRef = useRef(settings.defaultInboxMode);

  // Keep selectedAccountId valid if accounts change
  useEffect(() => {
    if (!accounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(accounts[0]?.id ?? '');
    }
  }, [accounts, selectedAccountId]);

  // Sync defaultInboxMode preference changes
  useEffect(() => {
    if (prevDefaultInboxModeRef.current === settings.defaultInboxMode) return;
    prevDefaultInboxModeRef.current = settings.defaultInboxMode;
    setInboxDisplayMode(
      settings.defaultInboxMode === 'per-account' && accounts[0]?.id
        ? 'selected-account'
        : 'all-accounts'
    );
  }, [settings.defaultInboxMode, accounts]);

  // Persist secondary navigation drawer toggle
  useEffect(() => {
    try {
      localStorage.setItem('dotv_secondary_nav', String(secondaryNavOpen));
    } catch {
      // ignore
    }
  }, [secondaryNavOpen]);

  // Auto-refresh interval
  useEffect(() => {
    if (!settings.autoRefresh) return;
    const intervalId = window.setInterval(() => {
      setSyncLabel('Synced just now');
    }, 60000);
    return () => window.clearInterval(intervalId);
  }, [settings.autoRefresh]);

  // Sync theme attribute on root element
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'midnight-purple') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', settings.theme);
    }
  }, [settings.theme]);

  // Sync browser tab favicon with active logo variant
  useEffect(() => {
    const activeLogo = getLogoVariant(settings.logoVariant);
    const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]');
    if (iconLinks.length > 0) {
      iconLinks.forEach((link) => {
        link.type = 'image/svg+xml';
        link.href = activeLogo.src;
      });
    } else {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/svg+xml';
      link.href = activeLogo.src;
      document.head.appendChild(link);
    }
  }, [settings.logoVariant]);

  // Persist accounts, emails, settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('dotv_accounts', JSON.stringify(accounts));
    } catch {
      // ignore
    }
  }, [accounts]);

  useEffect(() => {
    try {
      localStorage.setItem('dotv_emails', JSON.stringify(emails));
    } catch {
      // ignore
    }
  }, [emails]);

  useEffect(() => {
    try {
      localStorage.setItem('dotv_settings', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback(
    (msg: string, tone: ToastTone = 'success') => {
      if (!settings.inAppNotifications && tone !== 'error') return;
      setToast({ id: Date.now(), message: msg, tone });
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      const durationMs = tone === 'error' ? 4500 : 2500;
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, durationMs);
    },
    [settings.inAppNotifications]
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const handleLock = useCallback((reason?: string) => {
    try {
      sessionStorage.removeItem('dotv_unlocked');
    } catch {
      // ignore
    }
    setEnteredFromLoading(false);
    setLockReason(reason ?? null);
    setMobileReadingOpen(false);
    setMobileDrawerOpen(false);
    setRoute('login');
  }, []);

  // Inactivity auto-lock timer
  useEffect(() => {
    if (route === 'login' || route === 'loading' || settings.autoLockMinutes <= 0) {
      return;
    }

    let timerId: number;
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        handleLock(`Locked after ${settings.autoLockMinutes}m of inactivity`);
      }, settings.autoLockMinutes * 60 * 1000);
    };

    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [handleLock, route, settings.autoLockMinutes]);

  const totalUnreadCount = useMemo(() => {
    const connectedIds = new Set(accounts.map((a) => a.id));
    return emails.filter((e) => connectedIds.has(e.accountId) && e.unread).length;
  }, [accounts, emails]);

  const handleRefresh = useCallback(() => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setSyncLabel('Refreshing...');
    window.setTimeout(() => {
      setIsRefreshing(false);
      setSyncLabel('Synced just now');
      setInboxCondition((cur) => (cur !== 'normal' ? 'normal' : cur));
      showToast('Inbox up to date', 'info');
    }, 700);
  }, [isRefreshing, showToast]);

  const handleSelectEmail = useCallback((id: string) => {
    setEmails((prev) =>
      prev.map((m) => (m.id === id && m.unread ? { ...m, unread: false } : m))
    );
  }, []);

  const handleMarkAllRead = useCallback(
    (accountId?: string) => {
      setEmails((prev) =>
        prev.map((m) => {
          if (!m.unread) return m;
          if (!accountId || accountId === 'all' || m.accountId === accountId) {
            return { ...m, unread: false };
          }
          return m;
        })
      );
      showToast('Marked messages as read', 'success');
    },
    [showToast]
  );

  const handleToggleStar = useCallback(
    (id: string) => {
      let nextStarred = false;
      setEmails((prev) =>
        prev.map((m) => {
          if (m.id === id) {
            nextStarred = !m.starred;
            return { ...m, starred: nextStarred };
          }
          return m;
        })
      );
      showToast(
        nextStarred ? 'Added to Starred' : 'Removed from Starred',
        nextStarred ? 'success' : 'info'
      );
    },
    [showToast]
  );

  const handleRenameAccount = useCallback((id: string, name: string) => {
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === id
          ? {
              ...acc,
              name,
              initial: (name.trim().charAt(0) || acc.email.charAt(0)).toUpperCase(),
            }
          : acc
      )
    );
  }, []);

  const handleChangeColor = useCallback((id: string, color: AccountColor) => {
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === id ? { ...acc, color } : acc))
    );
  }, []);

  const handleReconnectAccount = useCallback(
    (id: string) => {
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === id ? { ...acc, error: false, status: 'Connected' } : acc
        )
      );
      showToast('Gmail account reconnected', 'success');
    },
    [showToast]
  );

  const handleRefreshAccount = useCallback(
    (id: string) => {
      const target = accounts.find((acc) => acc.id === id);
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === id ? { ...acc, error: false, status: 'Connected' } : acc
        )
      );
      showToast(
        target ? `Refreshed ${target.email}` : 'Account refreshed',
        'info'
      );
    },
    [accounts, showToast]
  );

  const handleRemoveAccount = useCallback(
    (id: string) => {
      setAccounts((prev) => prev.filter((acc) => acc.id !== id));
      showToast('Account removed', 'info');
    },
    [showToast]
  );

  const handleAddAccount = useCallback(
    (email: string, name: string) => {
      const id = `a${Date.now()}`;
      const newAcc: Account = {
        id,
        key: name.toLowerCase().replace(/[^a-z0-9]/g, '') || id,
        email,
        name,
        initial: name.charAt(0).toUpperCase() || 'G',
        color: 'bg-acct-rose',
        status: 'Connected',
        error: false,
        notificationsEnabled: true,
      };
      setAccounts((prev) => [...prev, newAcc]);
      showToast(`Connected ${email}`, 'success');
    },
    [showToast]
  );

  const handleToggleAccountNotification = useCallback((accountId: string) => {
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === accountId
          ? { ...acc, notificationsEnabled: !acc.notificationsEnabled }
          : acc
      )
    );
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#icons') {
        setRoute('icons');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleNavigate = useCallback((nextRoute: AppRoute) => {
    setMobileReadingOpen(false);
    if (nextRoute !== 'icons' && window.location.hash === '#icons') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } else if (nextRoute === 'icons' && window.location.hash !== '#icons') {
      window.history.replaceState(null, '', '#icons');
    }
    setRoute(nextRoute);
  }, []);

  const handleSelectMailbox = useCallback((mode: InboxDisplayMode) => {
    setMobileReadingOpen(false);
    setInboxCondition('normal');
    setInboxDisplayMode(mode);
    setSelectedCategory('All');
    setRoute('inbox');
  }, []);

  const handleOpenAccountInbox = useCallback((accountId: string) => {
    setMobileReadingOpen(false);
    setInboxCondition('normal');
    setSelectedAccountId(accountId);
    setInboxDisplayMode('selected-account');
    if (window.location.hash === '#icons') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setRoute('inbox');
  }, []);

  const handleSelectCategory = useCallback((category: 'All' | GmailCategory) => {
    setMobileReadingOpen(false);
    setInboxCondition('normal');
    setSelectedCategory(category);
    setRoute('inbox');
  }, []);

  const pageVariants = getPageVariants(effectiveMotion);

  const renderWorkspaceScreen = () => {
    switch (route) {
      case 'inbox':
        return (
          <InboxScreen
            accounts={accounts}
            emails={emails}
            settings={settings}
            inboxCondition={inboxCondition}
            displayMode={inboxDisplayMode}
            onChangeDisplayMode={setInboxDisplayMode}
            selectedAccountId={selectedAccountId}
            onChangeSelectedAccountId={setSelectedAccountId}
            selectedCategory={selectedCategory}
            onChangeSelectedCategory={setSelectedCategory}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
            isRefreshing={isRefreshing}
            onRefresh={handleRefresh}
            onSetInboxCondition={setInboxCondition}
            onSelectEmail={handleSelectEmail}
            onMarkAllRead={handleMarkAllRead}
            onToggleStar={handleToggleStar}
            onNavigate={handleNavigate}
            onReconnectAccount={handleReconnectAccount}
            onShowToast={showToast}
            mobileReadingOpen={mobileReadingOpen}
            onSetMobileReadingOpen={setMobileReadingOpen}
            motionMode={effectiveMotion}
          />
        );
      case 'starred':
        return (
          <StarredScreen
            accounts={accounts}
            emails={emails}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
            onToggleStar={handleToggleStar}
            onNavigate={handleNavigate}
            onShowToast={showToast}
            motionMode={effectiveMotion}
          />
        );
      case 'search':
        return (
          <SearchScreen
            accounts={accounts}
            emails={emails}
            query={searchQuery}
            onQueryChange={setSearchQuery}
            onToggleStar={handleToggleStar}
            onShowToast={showToast}
            motionMode={effectiveMotion}
          />
        );
      case 'accounts':
        return (
          <AccountsScreen
            accounts={accounts}
            emails={emails}
            onRenameAccount={handleRenameAccount}
            onChangeColor={handleChangeColor}
            onReconnectAccount={handleReconnectAccount}
            onRefreshAccount={handleRefreshAccount}
            onRemoveAccount={handleRemoveAccount}
            onAddAccount={handleAddAccount}
            onOpenAccountInbox={handleOpenAccountInbox}
            onNavigate={handleNavigate}
            motionMode={effectiveMotion}
          />
        );
      case 'settings':
        return (
          <SettingsScreen
            accounts={accounts}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onToggleAccountNotification={handleToggleAccountNotification}
            onNavigate={handleNavigate}
            onLock={() => handleLock()}
            onShowToast={showToast}
            motionMode={effectiveMotion}
          />
        );
      case 'states':
        return (
          <StatesGalleryScreen
            onNavigate={handleNavigate}
            onPreviewCondition={setInboxCondition}
            onLock={() => handleLock('Session expired — please sign in again')}
          />
        );
      case 'icons':
        return <IconGallery onNavigate={handleNavigate} onShowToast={showToast} />;
      default:
        return null;
    }
  };

  return (
    <LogoProvider variant={settings.logoVariant}>
      <MotionConfig reducedMotion={effectiveMotion === 'full' ? 'never' : 'always'}>
        {route === 'login' ? (
          <>
            <LoginScreen
              lockReason={lockReason}
              motionMode={effectiveMotion}
              onContinueWithGoogle={() => {
                setLockReason(null);
                setRoute('loading');
              }}
            />
            <Toast toast={toast} motionMode={effectiveMotion} onDismiss={dismissToast} />
          </>
        ) : route === 'loading' ? (
          <LoadingScreen
            motionMode={effectiveMotion}
            onComplete={() => {
              try {
                sessionStorage.setItem('dotv_unlocked', 'true');
              } catch {
                // ignore
              }
              setEnteredFromLoading(true);
              setRoute('inbox');
            }}
          />
        ) : (
          <motion.div
            initial={
              enteredFromLoading && effectiveMotion !== 'off'
                ? { opacity: 0, scale: effectiveMotion === 'full' ? 0.992 : 1 }
                : false
            }
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              duration:
                effectiveMotion === 'off'
                  ? 0
                  : effectiveMotion === 'reduced'
                    ? 0.16
                    : 0.28,
              ease: [0.16, 1, 0.3, 1],
            }}
            onAnimationComplete={() => {
              if (enteredFromLoading) setEnteredFromLoading(false);
            }}
            className="min-h-screen md:h-screen md:overflow-hidden w-full flex flex-col bg-background text-on-surface font-body dvm-surface-theme"
          >
            <TopBar
              activeRoute={route}
              accounts={accounts}
              primaryAccount={accounts[0]}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onSearchSubmit={() => handleNavigate('search')}
              secondaryNavOpen={secondaryNavOpen}
              onToggleSecondaryNav={() => setSecondaryNavOpen((v) => !v)}
              onToggleMobileDrawer={() => setMobileDrawerOpen((v) => !v)}
              isRefreshing={isRefreshing}
              syncLabel={syncLabel}
              onRefresh={handleRefresh}
              onNavigate={handleNavigate}
              onSelectAccountInbox={handleOpenAccountInbox}
              onLock={() => handleLock()}
            />

            <div className="flex-1 flex min-h-0 md:overflow-hidden">
              <Sidebar
                activeRoute={route}
                accounts={accounts}
                emails={emails}
                settings={settings}
                unreadCount={totalUnreadCount}
                inboxDisplayMode={inboxDisplayMode}
                selectedAccountId={selectedAccountId}
                selectedCategory={selectedCategory}
                secondaryNavOpen={secondaryNavOpen}
                mobileDrawerOpen={mobileDrawerOpen}
                onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
                onNavigate={handleNavigate}
                onSelectMailbox={handleSelectMailbox}
                onSelectAccountInbox={handleOpenAccountInbox}
                onSelectCategory={handleSelectCategory}
                onLock={() => handleLock()}
                hideMobileNav={route === 'inbox' && mobileReadingOpen}
                motionMode={effectiveMotion}
              />

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={route}
                  variants={pageVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="flex-1 flex min-w-0 min-h-screen md:min-h-0 md:h-full md:overflow-hidden"
                >
                  {renderWorkspaceScreen()}
                </motion.div>
              </AnimatePresence>

              <RightUtilityRail
                accounts={accounts}
                emails={emails}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onOpenAccountInbox={handleOpenAccountInbox}
                onReconnectAccount={handleReconnectAccount}
                onNavigate={handleNavigate}
                onShowToast={showToast}
                motionMode={effectiveMotion}
              />
            </div>

            <Toast toast={toast} motionMode={effectiveMotion} onDismiss={dismissToast} />
          </motion.div>
        )}
      </MotionConfig>
    </LogoProvider>
  );
}
