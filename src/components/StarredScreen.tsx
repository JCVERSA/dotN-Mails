import { useEffect, useMemo, useState } from 'react';
import { Copy, KeyRound, Link2, MailOpen, Star, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getMotionTransition, getPanelContentVariants } from '../motion/tokens';
import { Account, AppRoute, EmailMessage, ToastTone } from '../types';
import { AppIcon } from './AppIcon';
import { DropdownMenu, DropdownMenuEntry } from './DropdownMenu';
import { EmailReaderPanel } from './EmailReaderPanel';

interface StarredScreenProps {
  accounts: Account[];
  emails: EmailMessage[];
  searchQuery?: string;
  onClearSearch?: () => void;
  onToggleStar: (id: string) => void;
  onLoadMore: () => void;
  canLoadMore: boolean;
  loadingMore: boolean;
  onSelectEmail: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
  onShowToast: (msg: string, tone?: ToastTone) => void;
  motionMode?: EffectiveMotionMode;
}

export function StarredScreen({
  accounts,
  emails,
  searchQuery = '',
  onClearSearch,
  onToggleStar,
  onLoadMore,
  canLoadMore,
  loadingMore,
  onSelectEmail,
  onNavigate,
  onShowToast,
  motionMode = 'full',
}: StarredScreenProps) {
  const trimmedQuery = searchQuery.trim().toLowerCase();

  const starredEmails = useMemo(() => {
    const base = emails.filter((e) => e.starred);
    if (!trimmedQuery) return base;
    return base.filter((e) =>
      [e.sender, e.senderEmail, e.subject, e.preview, e.otp ?? '', ...e.body].some((field) =>
        field.toLowerCase().includes(trimmedQuery)
      )
    );
  }, [emails, trimmedQuery]);

  const [selectedId, setSelectedId] = useState<string | null>(
    starredEmails[0]?.id ?? null
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!starredEmails.length) {
      setSelectedId(null);
      setMobileOpen(false);
    } else if (!selectedId || !starredEmails.some((e) => e.id === selectedId)) {
      setSelectedId(starredEmails[0].id);
    }
  }, [selectedId, starredEmails]);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    accounts.forEach((a) => map.set(a.id, a));
    return map;
  }, [accounts]);

  const activeEmail = useMemo(
    () => starredEmails.find((e) => e.id === selectedId) ?? null,
    [selectedId, starredEmails]
  );

  useEffect(() => { if (selectedId) onSelectEmail(selectedId); }, [selectedId, onSelectEmail]);

  const copyText = (value: string, toastMessage: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    onShowToast(toastMessage, 'success');
  };

  const panelVariants = getPanelContentVariants(motionMode);
  const rowTransition = getMotionTransition(motionMode, 'fast');

  return (
    <main className="flex-1 flex flex-col md:flex-row min-w-0 min-h-screen md:h-full md:min-h-0 md:overflow-hidden">
      {/* Starred List (40%) */}
      <section
        aria-label="Starred messages"
        style={{ flexBasis: '40%' }}
        className={`${
          mobileOpen && activeEmail ? 'hidden md:flex' : 'flex'
        } w-full md:w-auto flex-col bg-surface md:border-r border-outline-variant/25 md:min-w-[300px] min-h-screen md:min-h-0 md:h-full md:overflow-hidden`}
      >
        <header className="shrink-0 px-4 py-3 border-b border-outline-variant/25 flex items-center justify-between bg-surface/95 backdrop-blur-sm md:bg-surface sticky md:static top-14 z-10">
          <div className="flex items-baseline gap-2">
            <h1 className="font-headline text-title-lg text-on-surface">Starred</h1>
            <span className="font-body text-label-md text-outline tabular-nums">
              {starredEmails.length} {starredEmails.length === 1 ? 'message' : 'messages'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inbox')}
            className="font-body text-label-sm text-primary hover:underline cursor-pointer"
          >
            All Inbox
          </button>
        </header>

        {trimmedQuery && (
          <div className="shrink-0 px-4 py-2 bg-surface-container-low/85 border-b border-outline-variant/20 flex items-center justify-between gap-2">
            <span className="font-body text-label-sm text-on-surface-variant truncate">
              Filtering starred for{' '}
              <span className="text-on-surface font-medium">&ldquo;{searchQuery.trim()}&rdquo;</span>
            </span>
            {onClearSearch && (
              <button
                type="button"
                onClick={onClearSearch}
                aria-label="Clear filter"
                className="dvm-btn w-6 h-6 rounded-full flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer shrink-0"
              >
                <AppIcon icon={X} size={13} />
              </button>
            )}
          </div>
        )}

        <AnimatePresence mode="wait" initial={false}>
          {!starredEmails.length ? (
            <motion.div
              key="starred-empty"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="p-section flex-1 flex flex-col items-center justify-center text-center gap-gutter-md pb-24 md:pb-section"
            >
              <div className="w-14 h-14 rounded-xl bg-surface-container/70 flex items-center justify-center text-outline">
                <AppIcon icon={Star} size={26} />
              </div>
              {canLoadMore && <button type="button" onClick={onLoadMore} disabled={loadingMore} className="px-4 py-2 rounded-md bg-surface-container text-primary">{loadingMore ? 'Loading…' : 'Load more starred messages'}</button>}
              <h2 className="font-body text-title-lg text-on-surface">
                {loadingMore ? 'Loading starred messages…' : trimmedQuery ? 'No matching starred messages' : 'No starred messages'}
              </h2>
              <p className="font-body text-body-md text-on-surface-variant max-w-xs">
                {trimmedQuery
                  ? `No starred messages matched "${searchQuery.trim()}".`
                  : 'Star important emails or press S in your inbox to keep them here.'}
              </p>
              {trimmedQuery && onClearSearch ? (
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="dvm-btn min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-lg hover:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                >
                  Clear filter
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('inbox')}
                  className="dvm-btn min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-primary-container text-on-primary-container font-body text-label-lg hover:bg-primary hover:text-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                >
                  Back to Inbox
                </button>
              )}
            </motion.div>
          ) : (
            <motion.ul
              key="starred-list"
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-outline-variant/20 pb-20 md:pb-2"
              role="listbox"
              aria-label="Starred messages list"
            >
              <AnimatePresence initial={false}>
                {starredEmails.map((item) => {
                  const acc = accountMap.get(item.accountId);
                  const isSelected = item.id === activeEmail?.id;
                  return (
                    <motion.li
                      key={item.id}
                      layout={motionMode === 'off' ? false : 'position'}
                      initial={motionMode === 'off' ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={
                        motionMode === 'off'
                          ? undefined
                          : motionMode === 'reduced'
                            ? { opacity: 0 }
                            : { opacity: 0, x: -8 }
                      }
                      transition={rowTransition}
                      role="option"
                      tabIndex={0}
                      aria-selected={isSelected}
                      onClick={() => {
                        setSelectedId(item.id);
                        setMobileOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedId(item.id);
                          setMobileOpen(true);
                        }
                      }}
                      className={`group cursor-pointer px-4 py-3 flex flex-col gap-1 border-l-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
                        isSelected
                          ? 'bg-secondary-container/70 border-l-primary'
                          : 'border-l-transparent hover:bg-surface-container/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-body text-title-md text-on-surface font-medium truncate">
                          {item.sender}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <span className="font-body text-label-sm text-outline tabular-nums mr-1">
                            {item.time}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleStar(item.id);
                            }}
                            aria-label="Unstar message"
                            className="dvm-btn w-7 h-7 rounded-full flex items-center justify-center hover:bg-surface-container-highest focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer text-warning"
                          >
                            <AppIcon icon={Star} size={15} filled />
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
                                onSelect: () => {
                                  setSelectedId(item.id);
                                  setMobileOpen(true);
                                },
                              },
                              {
                                id: 'copy-sender',
                                label: 'Copy email address',
                                icon: Copy,
                                onSelect: () =>
                                  copyText(item.senderEmail, `Copied ${item.senderEmail}`),
                              },
                              {
                                id: 'unstar',
                                label: 'Remove star',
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
                        <span className="font-body text-body-md text-on-surface font-medium truncate">
                          {item.subject}
                        </span>
                        {acc && (
                          <span className="inline-flex items-center gap-1.5 text-outline font-body text-label-sm shrink-0">
                            <span className={`w-1.5 h-1.5 rounded-full ${acc.color}`} aria-hidden="true" />
                            <span>{acc.name}</span>
                          </span>
                        )}
                      </div>
                      <p className="font-body text-body-sm text-on-surface-variant/85 truncate">
                        {item.preview}
                      </p>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
              {canLoadMore && <li className="p-4"><button type="button" onClick={onLoadMore} disabled={loadingMore} className="px-4 py-2 rounded-md bg-surface-container text-primary">{loadingMore ? 'Loading…' : 'Load more starred messages'}</button></li>}
            </motion.ul>
          )}
        </AnimatePresence>
      </section>

      {/* Starred Reader (60%) */}
      <section
        aria-label="Starred message detail"
        style={{ flexBasis: '60%' }}
        className={`${
          mobileOpen && activeEmail ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 bg-surface-container-low flex-col min-h-screen md:min-h-0 md:h-full md:overflow-hidden`}
      >
        <EmailReaderPanel
          message={activeEmail}
          account={activeEmail ? accountMap.get(activeEmail.accountId) : undefined}
          onToggleStar={onToggleStar}
          onMobileBack={() => setMobileOpen(false)}
          mobileBackLabel="Starred"
          onShowToast={onShowToast}
          motionMode={motionMode}
          emptyTitle="No starred message selected"
          emptySubtitle="Star important emails in your inbox to pin them here."
        />
      </section>
    </main>
  );
}
