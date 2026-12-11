import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Keyboard,
  KeyRound,
  PanelRightClose,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getMotionTransition } from '../motion/tokens';
import { Account, AppRoute, AppSettings, EmailMessage, InboxDensity, ToastTone } from '../types';
import { AppIcon } from './AppIcon';

type UtilityTab = 'codes' | 'accounts' | 'reading';

interface RightUtilityRailProps {
  accounts: Account[];
  emails: EmailMessage[];
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onOpenAccountInbox: (accountId: string) => void;
  onReconnectAccount: (accountId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onShowToast: (msg: string, tone?: ToastTone) => void;
  motionMode?: EffectiveMotionMode;
}

const SHORTCUT_ITEMS = [
  { key: 'J', desc: 'Next email' },
  { key: 'K', desc: 'Previous email' },
  { key: 'Enter', desc: 'Open message' },
  { key: 'Esc', desc: 'Close message' },
  { key: 'S', desc: 'Toggle star' },
  { key: '/', desc: 'Focus search' },
];

const DENSITY_OPTIONS: Array<{ value: InboxDensity; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'spacious', label: 'Spacious' },
];

export function RightUtilityRail({
  accounts,
  emails,
  settings,
  onUpdateSettings,
  onOpenAccountInbox,
  onReconnectAccount,
  onNavigate,
  onShowToast,
  motionMode = 'full',
}: RightUtilityRailProps) {
  const [activeTab, setActiveTab] = useState<UtilityTab | null>(null);
  const [railHidden, setRailHidden] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    accounts.forEach((a) => map.set(a.id, a));
    return map;
  }, [accounts]);

  const codeItems = useMemo(() => {
    const connectedIds = new Set(accounts.map((a) => a.id));
    return emails.filter((e) => connectedIds.has(e.accountId) && (e.otp || e.authLink));
  }, [accounts, emails]);

  const unreadOtpCount = useMemo(
    () => codeItems.filter((e) => e.unread && e.otp).length,
    [codeItems]
  );

  const unreadByAccount = useMemo(() => {
    const counts = new Map<string, number>();
    emails.forEach((e) => {
      if (e.unread) counts.set(e.accountId, (counts.get(e.accountId) ?? 0) + 1);
    });
    return counts;
  }, [emails]);

  const handleCopyCode = (id: string, code: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCodeId(id);
    onShowToast(`Verification code ${code} copied`, 'success');
    window.setTimeout(() => {
      setCopiedCodeId((prev) => (prev === id ? null : prev));
    }, 1600);
  };

  const toggleTab = (tab: UtilityTab) => {
    setActiveTab((cur) => (cur === tab ? null : tab));
  };

  if (railHidden) {
    return (
      <div className="hidden xl:flex flex-col items-center justify-end py-3 px-1 bg-surface-container-lowest/50">
        <button
          type="button"
          onClick={() => setRailHidden(false)}
          aria-label="Show utility rail"
          title="Show utility rail"
          className="dvm-btn w-8 h-8 rounded-full flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
        >
          <AppIcon icon={KeyRound} size={15} />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Quick utilities"
      className="hidden xl:flex shrink-0 h-full bg-surface-container-lowest/60 border-l border-outline-variant/25 z-10"
    >
      {/* Expandable Utility Drawer */}
      <AnimatePresence initial={false}>
        {activeTab && (
          <motion.div
            key="utility-drawer"
            initial={motionMode === 'off' ? false : { width: 0, opacity: 0 }}
            animate={{ width: 268, opacity: 1 }}
            exit={motionMode === 'off' ? undefined : { width: 0, opacity: 0 }}
            transition={getMotionTransition(motionMode, 'standard')}
            className="h-full overflow-hidden border-r border-outline-variant/20 bg-surface-container-low/95 flex flex-col"
          >
            <div className="w-[268px] h-full flex flex-col min-h-0">
              <div className="shrink-0 px-4 py-3 flex items-center justify-between border-b border-outline-variant/25">
                <h2 className="font-headline text-title-md text-on-surface">
                  {activeTab === 'codes'
                    ? 'Verification codes'
                    : activeTab === 'accounts'
                      ? 'Connected accounts'
                      : 'Reading & shortcuts'}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab(null)}
                  aria-label="Close utility drawer"
                  className="dvm-btn w-7 h-7 rounded-full flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer"
                >
                  <AppIcon icon={X} size={15} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
                {activeTab === 'codes' && (
                  <>
                    {codeItems.length === 0 ? (
                      <p className="font-body text-body-sm text-on-surface-variant p-2">
                        No verification codes or login links detected in active messages.
                      </p>
                    ) : (
                      codeItems.map((item) => {
                        const acc = accountMap.get(item.accountId);
                        const isCopied = copiedCodeId === item.id;
                        return (
                          <div
                            key={item.id}
                            className="p-3 rounded-xl bg-surface-container/70 flex flex-col gap-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-body text-label-md text-on-surface truncate">
                                {item.sender}
                              </span>
                              <span className="font-body text-label-sm text-outline tabular-nums shrink-0">
                                {item.time}
                              </span>
                            </div>

                            {item.otp && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-title-lg text-primary tracking-wider tabular-nums">
                                  {item.otp}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyCode(item.id, item.otp!)}
                                  className={`dvm-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-body text-label-sm cursor-pointer ${
                                    isCopied
                                      ? 'bg-success-container text-on-success-container'
                                      : 'bg-primary/15 text-primary hover:bg-primary hover:text-on-primary'
                                  }`}
                                >
                                  <AppIcon icon={isCopied ? Check : Copy} size={13} />
                                  <span>{isCopied ? 'Copied' : 'Copy'}</span>
                                </button>
                              </div>
                            )}

                            {item.authLink && (
                              <button
                                type="button"
                                onClick={() =>
                                  void navigator.clipboard?.writeText(item.authLink!.url).then(
                                    () => onShowToast('Authentication link copied', 'success'),
                                    () => onShowToast('Could not copy link', 'error')
                                  )
                                }
                                className="dvm-btn w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-surface-container-high/75 hover:bg-primary/15 text-on-surface-variant hover:text-primary font-body text-label-sm cursor-pointer"
                              >
                                <span className="truncate">{item.authLink.label}</span>
                                <AppIcon icon={ExternalLink} size={13} className="shrink-0" />
                              </button>
                            )}

                            {acc && (
                              <span className="inline-flex items-center gap-1.5 font-body text-label-sm text-outline">
                                <span className={`w-1.5 h-1.5 rounded-full ${acc.color}`} />
                                <span className="truncate">{acc.name}</span>
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </>
                )}

                {activeTab === 'accounts' && (
                  <>
                    {accounts.map((acc) => {
                      const unread = unreadByAccount.get(acc.id) ?? 0;
                      return (
                        <div
                          key={acc.id}
                          className="p-3 rounded-xl bg-surface-container/65 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenAccountInbox(acc.id)}
                              className="flex items-center gap-2 min-w-0 text-left hover:text-primary cursor-pointer"
                            >
                              <span className={`w-2 h-2 rounded-full ${acc.color} shrink-0`} />
                              <span className="font-body text-label-lg text-on-surface truncate">
                                {acc.name}
                              </span>
                            </button>
                            <span className="font-body text-label-sm text-outline tabular-nums shrink-0">
                              {unread} unread
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-on-surface-variant truncate">
                            {acc.email}
                          </span>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span
                              className={`inline-flex items-center gap-1 font-body text-label-sm ${
                                acc.error ? 'text-error' : 'text-success'
                              }`}
                            >
                              <AppIcon
                                icon={acc.error ? AlertTriangle : CheckCircle2}
                                size={12}
                              />
                              <span>{acc.status}</span>
                            </span>
                            {acc.error && (
                              <button
                                type="button"
                                onClick={() => onReconnectAccount(acc.id)}
                                className="dvm-btn px-2 py-0.5 rounded bg-error text-on-error font-body text-label-sm cursor-pointer"
                              >
                                Reconnect
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onNavigate('accounts')}
                      className="dvm-btn mt-1 w-full py-2 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-body text-label-md text-center cursor-pointer"
                    >
                      Manage all accounts
                    </button>
                  </>
                )}

                {activeTab === 'reading' && (
                  <>
                    <div className="p-3 rounded-xl bg-surface-container/65 flex flex-col gap-2">
                      <span className="font-body text-label-md text-on-surface">
                        Inbox list density
                      </span>
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-surface-container-lowest/70">
                        {DENSITY_OPTIONS.map((opt) => {
                          const active = settings.density === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                onUpdateSettings({ density: opt.value });
                                onShowToast(`Density set to ${opt.label}`, 'info');
                              }}
                              className={`py-1.5 px-1 rounded-md font-body text-[11px] transition-colors cursor-pointer ${
                                active
                                  ? 'bg-secondary-container text-primary font-medium'
                                  : 'text-on-surface-variant hover:text-on-surface'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-surface-container/65 flex flex-col gap-2">
                      <span className="inline-flex items-center gap-1.5 font-body text-label-md text-on-surface">
                        <AppIcon icon={Keyboard} size={14} className="text-primary" />
                        <span>Keyboard shortcuts</span>
                      </span>
                      <div className="flex flex-col gap-1.5">
                        {SHORTCUT_ITEMS.map((sc) => (
                          <div
                            key={sc.key}
                            className="flex items-center justify-between text-body-sm"
                          >
                            <span className="text-on-surface-variant">{sc.desc}</span>
                            <kbd className="px-1.5 py-0.5 rounded bg-surface-container-highest/80 font-mono text-[11px] text-primary">
                              {sc.key}
                            </kbd>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('settings')}
                      className="dvm-btn w-full py-2 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-body text-label-md text-center cursor-pointer"
                    >
                      All preferences
                    </button>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Narrow 44px Utility Strip */}
      <div className="w-[46px] h-full py-3 flex flex-col items-center justify-between">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => toggleTab('codes')}
            aria-label="Verification codes & auth links"
            aria-pressed={activeTab === 'codes'}
            title="Verification codes & links"
            className={`dvm-btn relative w-9 h-9 rounded-lg flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
              activeTab === 'codes'
                ? 'bg-primary/15 text-primary'
                : 'text-outline hover:text-on-surface hover:bg-surface-container/60'
            }`}
          >
            <AppIcon icon={KeyRound} size={17} />
            {unreadOtpCount > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-accent" />
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleTab('accounts')}
            aria-label="Connected accounts status"
            aria-pressed={activeTab === 'accounts'}
            title="Accounts status"
            className={`dvm-btn w-9 h-9 rounded-lg flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
              activeTab === 'accounts'
                ? 'bg-primary/15 text-primary'
                : 'text-outline hover:text-on-surface hover:bg-surface-container/60'
            }`}
          >
            <AppIcon icon={Users} size={17} />
          </button>

          <button
            type="button"
            onClick={() => toggleTab('reading')}
            aria-label="Density & keyboard shortcuts"
            aria-pressed={activeTab === 'reading'}
            title="Reading density & shortcuts"
            className={`dvm-btn w-9 h-9 rounded-lg flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
              activeTab === 'reading'
                ? 'bg-primary/15 text-primary'
                : 'text-outline hover:text-on-surface hover:bg-surface-container/60'
            }`}
          >
            <AppIcon icon={SlidersHorizontal} size={17} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab(null);
            setRailHidden(true);
          }}
          aria-label="Hide utility rail"
          title="Hide utility rail"
          className="dvm-btn w-8 h-8 rounded-lg flex items-center justify-center text-outline/80 hover:text-on-surface hover:bg-surface-container/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
        >
          <AppIcon icon={PanelRightClose} size={16} />
        </button>
      </div>
    </aside>
  );
}
