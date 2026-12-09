import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import {
  getModalBackdropVariants,
  getModalCardVariants,
  getMotionTransition,
  getPanelContentVariants,
} from '../motion/tokens';
import { Account, AccountColor, AppRoute, EmailMessage } from '../types';
import { AppIcon } from './AppIcon';
import { DropdownMenu } from './DropdownMenu';
import { Account3DCard } from './uiverse/Account3DCard';
import { EarthLoader } from './uiverse/EarthLoader';
import { ExpandingButton } from './uiverse/ExpandingButton';
import { GlassHoverButton } from './uiverse/GlassHoverButton';
import { SettingsGearButton } from './uiverse/SettingsGearButton';

interface AccountsScreenProps {
  accounts: Account[];
  emails: EmailMessage[];
  onRenameAccount: (id: string, name: string) => void;
  onChangeColor: (id: string, color: AccountColor) => void;
  onReconnectAccount: (id: string) => void;
  onRefreshAccount: (id: string) => void;
  onRemoveAccount: (id: string) => void;
  onAddAccount: (email: string, name: string) => void;
  onOpenAccountInbox: (accountId: string) => void;
  onNavigate: (route: AppRoute) => void;
  motionMode?: EffectiveMotionMode;
}

const SWATCHES: AccountColor[] = [
  'bg-acct-violet',
  'bg-acct-teal',
  'bg-acct-amber',
  'bg-acct-rose',
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AccountsScreen({
  accounts,
  emails,
  onRenameAccount,
  onChangeColor,
  onReconnectAccount,
  onRefreshAccount,
  onRemoveAccount,
  onAddAccount,
  onOpenAccountInbox,
  onNavigate,
  motionMode = 'full',
}: AccountsScreenProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('alex.studio.backup@gmail.com');
  const [newName, setNewName] = useState('Backup');
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [authStatusText, setAuthStatusText] = useState('Connecting to Google...');
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const accountNameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const authTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      authTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const unreadByAccount = useMemo(() => {
    const counts = new Map<string, number>();
    emails.forEach((e) => {
      if (e.unread) {
        counts.set(e.accountId, (counts.get(e.accountId) ?? 0) + 1);
      }
    });
    return counts;
  }, [emails]);

  useEffect(() => {
    if (!modalOpen) return;
    const timer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isAuthorizing) {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen, isAuthorizing]);

  const openModal = () => {
    setNameError(null);
    setEmailError(null);
    setIsAuthorizing(false);
    setAuthStatusText('Connecting to Google...');
    setModalOpen(true);
  };

  const handleConfirmOAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAuthorizing) return;
    const cleanName = newName.trim();
    const cleanEmail = newEmail.trim();

    let hasError = false;
    if (!cleanName) {
      setNameError('Enter a short label for this inbox.');
      hasError = true;
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setEmailError('Enter a valid Gmail address.');
      hasError = true;
    }
    if (hasError) return;

    setIsAuthorizing(true);
    setAuthStatusText('Connecting to Google...');

    const t1 = window.setTimeout(() => {
      setAuthStatusText('Authenticating...');
    }, 320);

    const t2 = window.setTimeout(() => {
      onAddAccount(cleanEmail, cleanName);
      setIsAuthorizing(false);
      setModalOpen(false);
      setNameError(null);
      setEmailError(null);
      setNewEmail('alex.archive.mail@gmail.com');
      setNewName('Archive');
    }, 760);

    authTimersRef.current = [t1, t2];
  };

  return (
    <main className="flex-1 bg-background p-gutter-lg md:p-section overflow-y-auto pb-24 md:pb-section">
      <div className="max-w-4xl mx-auto flex flex-col gap-gutter-xl">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-variant/30">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Gmail accounts
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Connect and customize multiple Gmail accounts independently.
            </p>
          </div>
          <div className="flex items-center gap-gutter-sm flex-wrap">
            <SettingsGearButton
              onClick={() => onNavigate('settings')}
              label="Settings"
              ariaLabel="Open application settings"
            />
            {accounts.length > 0 && (
              <ExpandingButton onClick={openModal}>
                <AppIcon icon={Plus} size="action" />
                <span>Add Gmail account</span>
              </ExpandingButton>
            )}
          </div>
        </header>

        {/* Connected Accounts List */}
        {!accounts.length ? (
          <div className="p-section rounded-xl bg-surface/85 flex flex-col items-center text-center gap-gutter-md">
            <div className="w-14 h-14 rounded-xl bg-surface-container/70 flex items-center justify-center text-accent">
              <AppIcon icon={UserX} size={26} />
            </div>
            <h2 className="font-body text-title-lg text-on-surface">
              No connected Gmail accounts
            </h2>
            <p className="font-body text-body-md text-on-surface-variant max-w-sm">
              Connect a Gmail account via Google OAuth to start reading messages.
            </p>
            <ExpandingButton onClick={openModal}>
              <AppIcon icon={Plus} size="action" />
              <span>Add Gmail account</span>
            </ExpandingButton>
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-md">
            <AnimatePresence initial={false}>
              {accounts.map((acc) => {
                const unread = unreadByAccount.get(acc.id) ?? 0;
                const isConfirming = confirmRemoveId === acc.id;
                return (
                  <motion.div
                    key={acc.id}
                    layout={motionMode === 'off' ? false : 'position'}
                    initial={motionMode === 'off' ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      motionMode === 'off'
                        ? undefined
                        : motionMode === 'reduced'
                          ? { opacity: 0 }
                          : { opacity: 0, y: -6 }
                    }
                    transition={getMotionTransition(motionMode, 'standard')}
                  >
                    <Account3DCard
                      account={acc}
                      unreadCount={unread}
                  actions={
                    <>
                      {/* Color Swatches */}
                      <div
                        className="flex items-center gap-gutter-xs"
                        role="group"
                        aria-label="Account badge color"
                      >
                        {SWATCHES.map((sw) => (
                          <button
                            key={sw}
                            type="button"
                            onClick={() => onChangeColor(acc.id, sw)}
                            aria-label={`Set color ${sw.replace('bg-acct-', '')}`}
                            aria-pressed={acc.color === sw}
                            className={`w-6 h-6 rounded-full ${sw} focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer transition-opacity ${
                              acc.color === sw
                                ? 'ring-2 ring-on-surface ring-offset-2 ring-offset-surface'
                                : 'opacity-65 hover:opacity-100'
                            }`}
                          />
                        ))}
                      </div>

                      {isConfirming ? (
                        <div className="flex items-center gap-gutter-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveAccount(acc.id);
                              setConfirmRemoveId(null);
                            }}
                            className="min-h-[36px] px-gutter-md py-1 rounded-md bg-error text-on-error font-body text-label-md hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-error cursor-pointer whitespace-nowrap"
                          >
                            Confirm remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="min-h-[36px] px-gutter-sm py-1 rounded-md bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high font-body text-label-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          {acc.error ? (
                            <button
                              type="button"
                              onClick={() => onReconnectAccount(acc.id)}
                              className="dvm-btn min-h-[36px] px-gutter-md py-gutter-xs rounded-md bg-error text-on-error font-body text-label-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-error cursor-pointer whitespace-nowrap"
                            >
                              Reconnect
                            </button>
                          ) : (
                            <GlassHoverButton onClick={() => onOpenAccountInbox(acc.id)}>
                              Open inbox
                            </GlassHoverButton>
                          )}

                          <DropdownMenu
                            triggerLabel={`Account actions for ${acc.name}`}
                            triggerSize={18}
                            triggerClassName="w-9 h-9 rounded-md text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                            items={[
                              {
                                id: 'edit-name',
                                label: 'Edit account name',
                                icon: Pencil,
                                onSelect: () => {
                                  const input = accountNameInputRefs.current[acc.id];
                                  input?.focus();
                                  input?.select();
                                },
                              },
                              {
                                id: 'cycle-color',
                                label: 'Change account color',
                                icon: Palette,
                                onSelect: () => {
                                  const curIdx = SWATCHES.indexOf(acc.color);
                                  const nextColor = SWATCHES[(curIdx + 1) % SWATCHES.length];
                                  onChangeColor(acc.id, nextColor);
                                },
                              },
                              {
                                id: 'refresh-account',
                                label: 'Refresh account',
                                icon: RefreshCw,
                                onSelect: () => onRefreshAccount(acc.id),
                              },
                              { id: 'sep-remove', type: 'separator' },
                              {
                                id: 'remove-account',
                                label: 'Remove account',
                                icon: Trash2,
                                destructive: true,
                                onSelect: () => setConfirmRemoveId(acc.id),
                              },
                            ]}
                          />
                        </>
                      )}
                    </>
                  }
                >
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <div className="flex items-center gap-gutter-sm flex-wrap">
                      <input
                        ref={(el) => {
                          accountNameInputRefs.current[acc.id] = el;
                        }}
                        type="text"
                        value={acc.name}
                        onChange={(e) => onRenameAccount(acc.id, e.target.value)}
                        aria-label={`Display name for ${acc.email}`}
                        className="bg-transparent rounded-md px-1.5 -ml-1.5 py-0.5 border border-transparent hover:bg-surface-container/60 focus:bg-surface-container focus:border-accent focus:outline-none font-body text-title-lg text-on-surface w-40 sm:w-44"
                      />
                      <span
                        className={`inline-flex items-center gap-1 font-body text-label-sm ${
                          acc.error ? 'text-error' : 'text-success'
                        }`}
                      >
                        {acc.error ? (
                          <AppIcon icon={AlertTriangle} size={13} />
                        ) : (
                          <AppIcon icon={CheckCircle2} size={13} />
                        )}
                        <span>{acc.status}</span>
                      </span>
                      <span className="text-outline text-label-sm" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-on-surface-variant font-body text-label-sm tabular-nums">
                        {unread} unread
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm text-on-surface-variant truncate">
                      {acc.email}
                    </span>
                  </div>
                </Account3DCard>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Google OAuth Connect Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            key="oauth-modal-backdrop"
            variants={getModalBackdropVariants(motionMode)}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-50 bg-scrim/70 flex items-center justify-center p-gutter-lg"
            role="dialog"
            aria-modal="true"
            aria-labelledby="oauth-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isAuthorizing) setModalOpen(false);
            }}
          >
            <motion.form
              key="oauth-modal-card"
              variants={getModalCardVariants(motionMode)}
              initial="initial"
              animate="animate"
              exit="exit"
              onSubmit={handleConfirmOAuth}
              noValidate
              className="w-full max-w-md rounded-xl bg-surface-container border border-outline-variant/40 p-gutter-xl flex flex-col gap-gutter-lg shadow-2xl shadow-shadow/70"
            >
              <div className="flex items-center justify-between">
                <h2 id="oauth-title" className="font-headline text-headline-md text-on-surface">
                  Connect Gmail account
                </h2>
                <button
                  type="button"
                  disabled={isAuthorizing}
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="dvm-btn w-8 h-8 rounded-md flex items-center justify-center hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 cursor-pointer"
                >
                  <AppIcon icon={X} size="action" />
                </button>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                {isAuthorizing ? (
                  <motion.div
                    key="oauth-authorizing"
                    variants={getPanelContentVariants(motionMode)}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="py-6 flex flex-col items-center justify-center gap-gutter-md"
                  >
                    <EarthLoader statusText={authStatusText} />
                    <p className="font-body text-body-sm text-outline">
                      Authorizing read-only access for {newEmail.trim()}
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="oauth-form-body"
                    variants={getPanelContentVariants(motionMode)}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="flex flex-col gap-gutter-lg"
                  >
                <p className="font-body text-body-md text-on-surface-variant">
                  Grant read-only access for incoming messages and verification codes via Google OAuth.
                </p>
                <div className="flex flex-col gap-gutter-md">
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-label-md text-on-surface-variant">
                      Account label
                    </span>
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={newName}
                      aria-invalid={Boolean(nameError)}
                      aria-describedby={nameError ? 'oauth-name-error' : undefined}
                      onChange={(e) => {
                        setNewName(e.target.value);
                        if (nameError) setNameError(null);
                      }}
                      className={`px-gutter-md py-gutter-sm rounded-md bg-surface border text-on-surface font-body text-body-md focus:outline-none ${
                        nameError
                          ? 'border-error focus:border-error'
                          : 'border-outline-variant/45 focus:border-accent'
                      }`}
                    />
                    {nameError && (
                      <span
                        id="oauth-name-error"
                        role="alert"
                        className="inline-flex items-center gap-1.5 font-body text-body-sm text-error"
                      >
                        <AppIcon icon={AlertTriangle} size={13} />
                        <span>{nameError}</span>
                      </span>
                    )}
                  </label>

                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-label-md text-on-surface-variant">
                      Gmail address
                    </span>
                    <input
                      type="email"
                      value={newEmail}
                      aria-invalid={Boolean(emailError)}
                      aria-describedby={emailError ? 'oauth-email-error' : undefined}
                      onChange={(e) => {
                        setNewEmail(e.target.value);
                        if (emailError) setEmailError(null);
                      }}
                      className={`px-gutter-md py-gutter-sm rounded-md bg-surface border text-on-surface font-mono text-mono-sm focus:outline-none ${
                        emailError
                          ? 'border-error focus:border-error'
                          : 'border-outline-variant/45 focus:border-accent'
                      }`}
                    />
                    {emailError && (
                      <span
                        id="oauth-email-error"
                        role="alert"
                        className="inline-flex items-center gap-1.5 font-body text-body-sm text-error"
                      >
                        <AppIcon icon={AlertTriangle} size={13} />
                        <span>{emailError}</span>
                      </span>
                    )}
                  </label>
                </div>
                <div className="flex justify-end gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-surface/80 text-on-surface font-body text-label-lg hover:bg-surface-container-high transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                  >
                    Cancel
                  </button>
                  <ExpandingButton type="submit">
                    Authorize account
                  </ExpandingButton>
                </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
