import { executeSecurityAction } from './lib/securityAction';
import { executeAccountRemoval } from './lib/accountRemoval';
import { SessionRecovery } from './lib/sessionRecovery';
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
  INITIAL_SETTINGS,
} from './data/initialData';
import {
  DEFAULT_LOGO_VARIANT_ID,
  getLogoVariant,
  isLogoVariantId,
} from './data/logoVariants';
import * as api from './lib/api';
import { ApiError } from './lib/api';
import { mapApiAccountToAccount, mapApiMessageDetailToEmailMessage, mapApiMessageToEmailMessage } from './lib/mappers';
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
      // Wait for server authentication before exposing any mailbox view.
      return 'login';
    } catch {
      return 'login';
    }
  });

  // Never hydrate real sessions from legacy mock/localStorage data.
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [starredEmails, setStarredEmails] = useState<EmailMessage[]>([]);
  const [starredCursor, setStarredCursor] = useState<string | null>(null);
  const [starredLoading, setStarredLoading] = useState(false);
  const [nextInboxCursor, setNextInboxCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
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
  const [inboxError, setInboxError] = useState<string | null>(null);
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
  const [loginAuthError, setLoginAuthError] = useState<string | null>(null);
  const [autoCompleteOAuth, setAutoCompleteOAuth] = useState(false);
  const [backendAuthenticated, setBackendAuthenticated] = useState(false);
  const [isSessionLocked, setIsSessionLocked] = useState(false);
  const [sessionRecovering, setSessionRecovering] = useState(false);
  const [securityAction, setSecurityAction] = useState<'lock' | 'logout' | null>(() => {
    try { const value = sessionStorage.getItem('dotv_pending_security_action'); return value === 'lock' || value === 'logout' ? value : null; } catch { return null; }
  });
  const securityPending = useRef(securityAction !== null);
  const securityQueue = useRef<Promise<void>>(Promise.resolve());
  const securityVersion = useRef(0);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [enteredFromLoading, setEnteredFromLoading] = useState(false);
  const sessionRecovery = useRef(new SessionRecovery());
  const inboxGeneration = useRef(0);
  const settingsWrites = useRef<Promise<void>>(Promise.resolve());
  const settingsRevision = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const renameTimerRef = useRef<Record<string, number>>({});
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

  // Real account identities are loaded from the server and never persisted in
  // browser storage. Remove legacy real-session copies; retain demo fixtures.
  useEffect(() => {
    if (!(import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === 'true')) {
      try { localStorage.removeItem('dotv_accounts'); } catch {}
    }
  }, []);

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

  // A server lock is authoritative. Never call the lock endpoint here: doing
  // so would create a race with the separate unlock OAuth flow.
  useEffect(() => {
    let active = true;
    const recovery = sessionRecovery.current;
    api.setSessionFailureHandler((failure) => {
      if (securityPending.current) return;
      inboxGeneration.current++; setIsRefreshing(false); setSessionRecovering(true);
      setRoute('login'); setAutoCompleteOAuth(false); setMobileReadingOpen(false);
      setEmails([]); setStarredEmails([]); setNextInboxCursor(null);
      try { sessionStorage.removeItem('dotv_unlocked'); } catch {}
      recovery.fail(failure, () => api.getMe().then(me => {
        if (active) setOauthConfigured(Boolean(me.oauthConfigured));
        return me;
      }), state => {
        if (!active) return;
        const locked = state === 'locked';
        setBackendAuthenticated(locked); setIsSessionLocked(locked);
        setLockReason(locked ? 'Session locked' : null);
        if (!locked) setAccounts([]);
      }, () => { if (active) setSessionRecovering(false); });
    });
    return () => { active = false; recovery.invalidate(); api.setSessionFailureHandler(null); };
  }, []);

  // Inspect backend session and OAuth callback query parameters on mount
  useEffect(() => {
    let cancelled = false;
    const sessionVersion = sessionRecovery.current.version();
    const settingsVersion = settingsRevision.current;
    const params = new URLSearchParams(window.location.search);
    const authResult = params.get('auth');
    const authError = params.get('auth_error');

    if (authResult || authError) {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState(null, '', cleanUrl);
    }

    const formatOAuthError = (code: string): string => {
      switch (code) {
        case 'account_authorization_superseded':
          return 'Another authorization completed first. Please try again.';
        case 'account_revocation_pending':
          return 'Account removal is still finishing. Please try connecting again shortly.';
        case 'unlock_unrecognized_account':
          return 'Unlock failed: please sign in with the configured owner Google account.';
        case 'reconnect_email_mismatch':
          return 'Reconnect failed: Google account did not match the selected inbox.';
        case 'invalid_oauth_state':
          return 'Security check failed (invalid or expired OAuth state). Please try again.';
        case 'oauth_access_denied':
          return 'Google sign-in was cancelled.';
        default:
          return 'Google authentication could not be completed. Please try again.';
      }
    };

    api
      .getMe()
      .then((me) => {
        if (cancelled || sessionVersion !== sessionRecovery.current.version()) return;
        setOauthConfigured(Boolean(me.oauthConfigured));

        if (me.authenticated && me.locked) {
          if (sessionStorage.getItem('dotv_pending_security_action') === 'lock') { sessionStorage.removeItem('dotv_pending_security_action'); securityPending.current = false; setSecurityAction(null); }
          setBackendAuthenticated(true);
          setIsSessionLocked(true);
          setLockReason(me.lockReason ?? 'Session locked');
          if (authError) {
            setLoginAuthError(formatOAuthError(authError));
          }
          try {
            sessionStorage.removeItem('dotv_unlocked');
          } catch {
            // ignore
          }
          setRoute('login');
          return;
        }

        if (me.authenticated && !me.locked) {
          // A reload after an unconfirmed lock/logout must never silently enter.
          const pending = sessionStorage.getItem('dotv_pending_security_action');
          if (pending === 'lock' || pending === 'logout') {
            setSecurityAction(pending); setBackendAuthenticated(true); setIsSessionLocked(false);
            setLoginAuthError(`${pending === 'lock' ? 'Lock' : 'Logout'} was not confirmed. Retry to continue.`);
            setRoute('login'); return;
          }
          setBackendAuthenticated(true);
          setIsSessionLocked(false);
          const mappedAccounts = me.accounts.map(mapApiAccountToAccount);
          setAccounts(mappedAccounts);
          void api.getAutoLock().then(value => {
            if (!cancelled && sessionVersion === sessionRecovery.current.version() && settingsVersion === settingsRevision.current) setSettings(prev => ({...prev, autoLockMinutes:value.autoLockMinutes}));
          }).catch(() => { if (!cancelled) showToast('Could not load auto-lock setting', 'error'); });

          setEmails([]);

          if (authResult === 'authenticated' || authResult === 'unlocked') {
            setLockReason(null);
            setLoginAuthError(null);
            setAutoCompleteOAuth(true);
            setRoute('login');
          } else if (authResult === 'account_connected') {
            try {
              sessionStorage.setItem('dotv_unlocked', 'true');
            } catch {
              // ignore
            }
            setRoute('accounts');
            showToast('Gmail account connected', 'success');
          } else if (authResult === 'account_reconnected') {
            try {
              sessionStorage.setItem('dotv_unlocked', 'true');
            } catch {
              // ignore
            }
            setRoute('accounts');
            showToast('Gmail account reconnected', 'success');
          } else {
            try {
              sessionStorage.setItem('dotv_unlocked', 'true');
            } catch {
              // ignore
            }
            if (window.location.hash !== '#icons') {
              setRoute('inbox');
            }
            if (authError) {
              showToast(formatOAuthError(authError), 'error');
            }
          }
          return;
        }

        // Unauthenticated on backend
        sessionStorage.removeItem('dotv_pending_security_action'); securityPending.current = false; setSecurityAction(null);
        setBackendAuthenticated(false);
        setIsSessionLocked(false);
        if (authError) {
          setLoginAuthError(formatOAuthError(authError));
          setRoute('login');
        } else {
          try {
            sessionStorage.removeItem('dotv_unlocked');
          } catch {
            // ignore
          }
          if (window.location.hash !== '#icons') {
            setRoute('login');
          }
        }
      })
      .catch(() => {
        setRoute('login');
        setLoginAuthError('Unable to reach the server. Please try again.');
        if (authError) {
          setLoginAuthError(formatOAuthError(authError));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const performSecurityAction = useCallback((action:'lock' | 'logout', reason?:string) => {
    const version = ++securityVersion.current;
    securityPending.current = true; sessionRecovery.current.invalidate();
    try { sessionStorage.setItem('dotv_pending_security_action',action); sessionStorage.removeItem('dotv_unlocked'); } catch {}
    setSecurityAction(action); setSessionRecovering(true);
    inboxGeneration.current++; setIsRefreshing(false); setEmails([]); setStarredEmails([]);
    setAutoCompleteOAuth(false); setEnteredFromLoading(false); setMobileReadingOpen(false); setMobileDrawerOpen(false); setRoute('login');
    setLoginAuthError(`${action === 'lock' ? 'Lock' : 'Logout'} pending confirmation.`);
    securityQueue.current = securityQueue.current.then(async () => {
      const outcome = await executeSecurityAction(action, {
        lock: () => api.lockSession(reason), logout: api.logout, me: api.getMe,
      });
      if (version !== securityVersion.current) return;
      if (outcome.kind !== 'unconfirmed') {
        try {sessionStorage.removeItem('dotv_pending_security_action');} catch {}
        securityPending.current = false; setSecurityAction(null); setBackendAuthenticated(outcome.kind === 'locked'); setIsSessionLocked(outcome.kind === 'locked');
        setLockReason(outcome.kind === 'locked' ? (outcome.lockReason ?? reason ?? 'Session locked') : null);
        if (outcome.kind === 'logged_out') setAccounts([]);
        setLoginAuthError(null);
      } else {
        setIsSessionLocked(false);
        if (outcome.authenticated !== undefined) setBackendAuthenticated(outcome.authenticated);
        setLoginAuthError(`${action === 'lock' ? 'Lock' : 'Logout'} could not be confirmed. Retry to continue.`);
      }
      setSessionRecovering(false);
    });
  }, []);
  const handleLock = useCallback((reason?:string) => performSecurityAction('lock',reason),[performSecurityAction]);
  const handleLogout = useCallback(() => performSecurityAction('logout'),[performSecurityAction]);

  // Inactivity auto-lock timer
  useEffect(() => {
    if (route === 'login' || route === 'loading' || settings.autoLockMinutes <= 0) {
      return;
    }

    let timerId: number;
    let lastHeartbeat = 0;
    const resetTimer = (event?: Event) => {
      // Only genuine user input, never timer ticks or background refreshes,
      // may extend server activity. Throttle to one request per minute.
      if (event?.isTrusted && backendAuthenticated && !isSessionLocked && Date.now() - lastHeartbeat >= 60_000) {
        lastHeartbeat = Date.now();
        void api.recordActivity().catch(() => {});
      }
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
  }, [handleLock, route, settings.autoLockMinutes, backendAuthenticated, isSessionLocked]);

  const totalUnreadCount = useMemo(() => {
    const connectedIds = new Set(accounts.map((a) => a.id));
    return emails.filter((e) => connectedIds.has(e.accountId) && e.unread).length;
  }, [accounts, emails]);

  const refreshMessages = useCallback(async (background = false) => {
    if (!backendAuthenticated || isSessionLocked) return;
    const generation = ++inboxGeneration.current;
    const scope = inboxDisplayMode === 'selected-account' && selectedAccountId ? selectedAccountId : undefined;
    setIsRefreshing(true);
    try {
      if (!scope && accounts.length > 8) {
        setEmails([]); setNextInboxCursor(null); setInboxCondition('connection-error');
        setInboxError('Unified inbox supports up to eight connected accounts. Select one account to continue.');
        setSyncLabel('Select an account'); return;
      }
      const result = await api.syncMessages(scope, background);
      const page = await api.searchMessages('in:inbox', scope, undefined, undefined, background);
      if (generation !== inboxGeneration.current) return;
      setEmails(page.messages.map(m => mapApiMessageToEmailMessage(m)));
      setNextInboxCursor(page.nextCursor);
      if (result.results?.some(r => !r.ok) || page.failedAccounts.length) {
        setInboxCondition('connection-error');
        const failed = new Set([...(result.results ?? []).filter(r => !r.ok).map(r => r.accountId), ...page.failedAccounts]);
        const names = accounts.filter(a => failed.has(a.id)).map(a => a.name || a.email);
        setInboxError(`Could not load ${names.join(', ') || 'some accounts'}. Retry, or select an account.`);
        setSyncLabel('Some accounts could not sync');
        if (!background) showToast(result.results?.find(r => !r.ok)?.error ?? 'Some accounts could not load messages.', 'error');
      } else { setInboxError(null); setInboxCondition('normal'); setSyncLabel('Synced just now'); }
    } catch (err) {
      if (generation !== inboxGeneration.current) return;
      setInboxError(err instanceof ApiError ? err.message : 'Could not reach Gmail. Retry.');
      setInboxCondition(navigator.onLine ? 'connection-error' : 'offline');
      setSyncLabel('Sync unavailable');
      if (!background) showToast('Could not refresh inbox', 'error');
    } finally { if (generation === inboxGeneration.current) setIsRefreshing(false); }
  }, [backendAuthenticated, isSessionLocked, inboxDisplayMode, selectedAccountId, showToast, accounts]);
  const handleRefresh = useCallback(() => { void refreshMessages(); }, [refreshMessages]);
  const loadMoreInbox = useCallback(() => {
    if (!nextInboxCursor || loadingMore) return;
    setLoadingMore(true);
    const generation = inboxGeneration.current;
    const scope = inboxDisplayMode === 'selected-account' && selectedAccountId ? selectedAccountId : undefined;
    void api.searchMessages('in:inbox', scope, nextInboxCursor).then(page=>{
      if (generation !== inboxGeneration.current) return;
      setEmails(prev=>{const ids=new Set(prev.map(m=>m.id));return [...prev,...page.messages.map(m=>mapApiMessageToEmailMessage(m)).filter(m=>!ids.has(m.id))];});
      setNextInboxCursor(page.nextCursor);
      if (page.failedAccounts.length) showToast('Some accounts could not load more messages', 'error');
    }).catch((err)=>showToast(err instanceof ApiError && err.code === 'invalid_page_token' ? 'Page expired. Refresh the inbox to restart.' : 'Could not load more messages','error')).finally(()=>setLoadingMore(false));
  }, [nextInboxCursor,loadingMore,showToast,inboxDisplayMode,selectedAccountId]);

  useEffect(() => {
    if (!backendAuthenticated || isSessionLocked || route !== 'inbox') return;
    void refreshMessages(true);
  }, [backendAuthenticated, isSessionLocked, route, refreshMessages]);
  useEffect(() => {
    if (!backendAuthenticated || isSessionLocked || !settings.autoRefresh) return;
    const timer = window.setInterval(() => { if (!document.hidden) void refreshMessages(true); }, 300000);
    const visible = () => { if (!document.hidden) void refreshMessages(true); };
    document.addEventListener('visibilitychange', visible);
    return () => {window.clearInterval(timer); document.removeEventListener('visibilitychange',visible);};
  }, [backendAuthenticated, isSessionLocked, settings.autoRefresh, refreshMessages]);
  useEffect(() => {
    if (route !== 'starred' || !backendAuthenticated || isSessionLocked) return;
    let active = true;
    setStarredLoading(true); setStarredCursor(null);
    void api.listStarred().then(page => { if (active) { setStarredEmails(page.messages.map(m=>mapApiMessageToEmailMessage(m))); setStarredCursor(page.nextCursor); } })
      .catch(() => { if (active) showToast('Could not load starred messages', 'error'); })
      .finally(() => { if (active) setStarredLoading(false); });
    return () => { active=false; };
  }, [route, backendAuthenticated, isSessionLocked, showToast]);
  const loadMoreStarred = useCallback(() => {
    if (!starredCursor || starredLoading) return;
    setStarredLoading(true);
    void api.listStarred(starredCursor).then(page => {
      setStarredEmails(prev => {const ids=new Set(prev.map(m=>m.id)); return [...prev,...page.messages.map(m=>mapApiMessageToEmailMessage(m)).filter(m=>!ids.has(m.id))];});
      setStarredCursor(page.nextCursor);
    }).catch(() => showToast('Could not load more starred messages', 'error')).finally(() => setStarredLoading(false));
  }, [starredCursor, starredLoading, showToast]);
  const handleSelectEmail = useCallback((id: string) => {
    void api.getMessage(id).then(detail => {
      const mapped = mapApiMessageDetailToEmailMessage(detail);
      setEmails(prev => prev.map(m => m.id === id ? {...mapped, unread:false, starred:m.starred} : m));
      setStarredEmails(prev => prev.map(m => m.id === id ? {...mapped, unread:false, starred:m.starred} : m));
      return api.markMessageRead(id);
    }).catch(() => showToast('Could not load message', 'error'));
  }, [showToast]);
  const handleMarkAllRead = useCallback((accountId?: string) => {
    const pending = emails.filter(m => m.unread && (!accountId || accountId === 'all' || m.accountId === accountId));
    void Promise.all(pending.map(m => api.markMessageRead(m.id))).then(() => {
      const ids = new Set(pending.map(m => m.id)); setEmails(prev => prev.map(m => ids.has(m.id) ? {...m, unread:false}:m));
      showToast('Marked messages as read locally', 'success');
    }).catch(() => showToast('Could not update messages', 'error'));
  }, [emails, showToast]);
  const handleToggleStar = useCallback((id: string) => {
    const message = emails.find(m => m.id === id) ?? starredEmails.find(m => m.id === id); if (!message) return;
    void api.setMessageStar(id, !message.starred).then(() => {
      setEmails(prev => prev.map(m => m.id === id ? {...m, starred:!message.starred}:m));
      setStarredEmails(prev => prev.map(m => m.id === id ? {...m, starred:!message.starred}:m));
    }).catch(() => showToast('Could not update star', 'error'));
  }, [emails, starredEmails, showToast]);

  const handleRenameAccount = useCallback(
    (id: string, name: string) => {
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

      if (backendAuthenticated && name.trim().length > 0) {
        if (renameTimerRef.current[id]) {
          window.clearTimeout(renameTimerRef.current[id]);
        }
        renameTimerRef.current[id] = window.setTimeout(() => {
          void api
            .updateAccount(id, { displayName: name.trim() })
            .catch((err) => {
              if (err instanceof ApiError && err.status === 423) {
                handleLock('Session locked');
              }
            });
        }, 300);
      }
    },
    [backendAuthenticated, handleLock]
  );

  const handleChangeColor = useCallback(
    (id: string, color: AccountColor) => {
      setAccounts((prev) =>
        prev.map((acc) => (acc.id === id ? { ...acc, color } : acc))
      );
      if (backendAuthenticated) {
        void api.updateAccount(id, { color }).catch((err) => {
          if (err instanceof ApiError && err.status === 423) {
            handleLock('Session locked');
          }
        });
      }
    },
    [backendAuthenticated, handleLock]
  );

  const handleReconnectAccount = useCallback(
    (id: string) => {
      if (backendAuthenticated && oauthConfigured) {
        window.location.assign(api.reconnectUrl(id));
        return;
      }
      setAccounts((prev) =>
        prev.map((acc) =>
          acc.id === id ? { ...acc, error: false, status: 'Connected' } : acc
        )
      );
      showToast('Gmail account reconnected', 'success');
    },
    [backendAuthenticated, oauthConfigured, showToast]
  );

  const handleRefreshAccount = useCallback(
    (id: string) => {
      const target = accounts.find((acc) => acc.id === id);
      if (backendAuthenticated) {
        void api
          .refreshAccount(id)
          .then((updated) => {
            const mapped = mapApiAccountToAccount(updated);
            setAccounts((prev) =>
              prev.map((acc) => (acc.id === id ? mapped : acc))
            );
            showToast(`Refreshed ${mapped.email}`, 'info');
          })
          .catch((err: unknown) => {
            if (err instanceof ApiError) {
              if (err.status === 423) {
                handleLock('Session locked');
                return;
              }
              if (err.code === 'account_session_expired') {
                setAccounts((prev) =>
                  prev.map((acc) =>
                    acc.id === id
                      ? { ...acc, error: true, status: 'Session expired' }
                      : acc
                  )
                );
                showToast(
                  'Google authorization expired — please reconnect',
                  'error'
                );
                return;
              }
            }
            showToast('Could not refresh account', 'error');
          });
        return;
      }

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
    [accounts, backendAuthenticated, handleLock, showToast]
  );

  const handleRemoveAccount = useCallback(
    (id: string) => {
      if (!backendAuthenticated) {
        showToast('Sign in to remove an account', 'error');
        return;
      }
      void executeAccountRemoval(id, { remove: api.deleteAccount, list: api.listAccounts }).then(outcome => {
        if (outcome === 'removed') {
          setAccounts(prev => prev.filter(acc => acc.id !== id));
          showToast('Account removed', 'info');
        } else if (outcome === 'not_removed') {
          showToast('Could not remove account', 'error');
        } else if (outcome === 'unconfirmed') {
          showToast('Removal could not be confirmed. Reload or retry.', 'error');
        }
        // session_changed is already handled by the API's global recovery.
      });
    },
    [backendAuthenticated, showToast]
  );

  const handleAddAccount = useCallback(
    (email: string, name: string) => {
      if (backendAuthenticated && oauthConfigured) {
        window.location.assign(
          api.connectAccountStartUrl({
            label: name,
            loginHint: email,
          })
        );
        return;
      }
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
    [backendAuthenticated, oauthConfigured, showToast]
  );

  const handleToggleAccountNotification = useCallback(
    (accountId: string) => {
      let nextEnabled = true;
      setAccounts((prev) =>
        prev.map((acc) => {
          if (acc.id === accountId) {
            nextEnabled = !acc.notificationsEnabled;
            return { ...acc, notificationsEnabled: nextEnabled };
          }
          return acc;
        })
      );
      if (backendAuthenticated) {
        void api
          .updateAccount(accountId, { notificationsEnabled: nextEnabled })
          .catch((err) => {
            if (err instanceof ApiError && err.status === 423) {
              handleLock('Session locked');
            }
          });
      }
    },
    [backendAuthenticated, handleLock]
  );

  const handleUpdateSettings = useCallback((partial: Partial<AppSettings>) => {
    const {autoLockMinutes, ...other} = partial;
    setSettings(prev => ({...prev,...other}));
    if (autoLockMinutes !== undefined) {
      settingsRevision.current++;
      settingsWrites.current = settingsWrites.current.then(async () => {
        try {
          const value = await api.updateAutoLock(autoLockMinutes);
          setSettings(prev => ({...prev,autoLockMinutes:value.autoLockMinutes}));
        } catch { showToast('Could not save auto-lock setting', 'error'); }
      });
    }
  }, [showToast]);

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
            inboxError={inboxError}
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
            onLoadMore={loadMoreInbox}
            canLoadMore={!!nextInboxCursor}
            loadingMore={loadingMore}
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
            onLoadMore={loadMoreStarred}
            canLoadMore={!!starredCursor}
            loadingMore={starredLoading}
            onSelectEmail={handleSelectEmail}
            accounts={accounts}
            emails={starredEmails}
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
            onSelectEmail={handleSelectEmail}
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
              initialAuthError={loginAuthError}
              autoCompleteOAuth={autoCompleteOAuth}
              motionMode={effectiveMotion}
              onStartOAuthRedirect={() => {
                if (sessionRecovering) return false;
                if (securityAction) { performSecurityAction(securityAction); return false; }
                if (!oauthConfigured) return false;
                if (isSessionLocked) {
                  window.location.assign(api.unlockStartUrl());
                } else {
                  window.location.assign(api.authStartUrl());
                }
                return true;
              }}
              onConfirmOAuthSession={() => {
                if (!backendAuthenticated || isSessionLocked || securityAction || sessionRecovering || securityPending.current) {
                  return false;
                }
                return true;
              }}
              onEnterPortal={() => {
                setAutoCompleteOAuth(false);
                setLockReason(null);
                setLoginAuthError(null);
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
              onLogout={handleLogout}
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
