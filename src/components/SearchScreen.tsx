import { useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../lib/api';
import { ApiError } from '../lib/api';
import { mapApiMessageDetailToEmailMessage, mapApiMessageToEmailMessage } from '../lib/mappers';
import { Copy, KeyRound, Link2, MailOpen, Search, SearchX, Star, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getPanelContentVariants } from '../motion/tokens';
import { Account, EmailMessage, ToastTone } from '../types';
import { AppIcon } from './AppIcon';
import { DropdownMenu, DropdownMenuEntry } from './DropdownMenu';
import { EmailReaderPanel } from './EmailReaderPanel';
import { AnimatedTextLoader } from './uiverse/AnimatedTextLoader';

interface SearchScreenProps {
  accounts: Account[];
  emails: EmailMessage[];
  query: string;
  onQueryChange: (q: string) => void;
  onToggleStar: (id: string) => void;
  onSelectEmail: (id: string) => void;
  onShowToast: (msg: string, tone?: ToastTone) => void;
  motionMode?: EffectiveMotionMode;
}

const SUGGESTIONS = [
  'verification',
  'github',
  'security@linear.app',
  'nonexistent-query',
];

export function SearchScreen({
  accounts,
  emails,
  query,
  onQueryChange,
  onToggleStar,
  onSelectEmail,
  onShowToast,
  motionMode = 'full',
}: SearchScreenProps) {
  const [scope, setScope] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(emails[0]?.id ?? null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<EmailMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const activeRequest = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const activeTag = (document.activeElement?.tagName || '').toUpperCase();
    if (activeTag !== 'INPUT') {
      inputRef.current?.focus();
    }
    return () => {
      if (searchTimerRef.current) {
        window.clearTimeout(searchTimerRef.current);
      }
    };
  }, []);

  const triggerSearchPulse = () => {};
  useEffect(() => {
    const current = ++generation.current;
    activeRequest.current?.abort();
    setResults([]); setCursor(null); setSearchError(null); setSelectedId(null);
    if (!query.trim()) { setIsSearching(false); return; }
    const controller = new AbortController(); activeRequest.current = controller;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      void api.searchMessages(query.trim(), scope === 'all' ? undefined : scope, undefined, controller.signal)
        .then(page => { if (generation.current !== current) return; setResults(page.messages.map(m => mapApiMessageToEmailMessage(m))); setCursor(page.nextCursor); if(page.failedAccounts.length) setSearchError('Some accounts could not be searched. Select an account or use Load more to retry.'); })
        .catch((err) => { if (!controller.signal.aborted && generation.current === current) setSearchError(err instanceof ApiError ? err.message : 'Search unavailable. Please try again.'); })
        .finally(() => { if (generation.current === current) setIsSearching(false); });
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query,scope,retryVersion]);
  const loadMore = () => {
    if (!cursor || isSearching) return;
    const current=generation.current; const controller=new AbortController(); activeRequest.current=controller; setIsSearching(true);
    void api.searchMessages(query.trim(),scope === 'all' ? undefined : scope,cursor,controller.signal).then(page=>{
      if(generation.current !== current) return;
      setResults(prev => { const ids=new Set(prev.map(m=>m.id)); return [...prev,...page.messages.map(m=>mapApiMessageToEmailMessage(m)).filter(m=>!ids.has(m.id))]; });
      setCursor(page.nextCursor); if(page.failedAccounts.length) setSearchError('Some accounts could not be searched. Select an account or use Load more to retry.');
    }).catch((err)=> {if(!controller.signal.aborted && generation.current===current) setSearchError(err instanceof ApiError ? err.message : 'Could not load more results.');}).finally(()=>{if(generation.current===current) setIsSearching(false);});
  };
  const toggleResultStar = (id:string) => {
    const item=results.find(m=>m.id===id); if(!item) return;
    void api.setMessageStar(id,!item.starred).then(()=>setResults(prev=>prev.map(m=>m.id===id?{...m,starred:!item.starred}:m))).catch(()=>onShowToast('Could not update star','error'));
  };

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    accounts.forEach((a) => map.set(a.id, a));
    return map;
  }, [accounts]);

  const filtered = results;

  useEffect(() => {
    if (filtered.length > 0 && (!selectedId || !filtered.some((m) => m.id === selectedId))) {
      setSelectedId(filtered[0].id);
    } else if (filtered.length === 0) {
      setSelectedId(null);
    }
  }, [filtered, selectedId]);

  const selectedEmail = useMemo(
    () => filtered.find((e) => e.id === selectedId) ?? null,
    [filtered, selectedId]
  );

  useEffect(() => {
    if (!selectedId) return;
    let cancelled=false;
    void api.getMessage(selectedId).then(message=>{
      if(cancelled) return;
      const mapped=mapApiMessageDetailToEmailMessage(message);
      setResults(prev=>prev.map(m=>m.id===selectedId?{...mapped,starred:m.starred,unread:false}:m));
      return api.markMessageRead(selectedId);
    }).catch(()=> {if(!cancelled) onShowToast('Could not load message','error');});
    return ()=>{cancelled=true;};
  }, [selectedId]);

  const copyText = (value: string, message: string) => {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    onShowToast(message, 'success');
  };

  const panelVariants = getPanelContentVariants(motionMode);

  return (
    <main className="flex-1 flex flex-col md:flex-row min-w-0 min-h-screen md:h-full md:min-h-0 md:overflow-hidden">
      {/* Search & Results Panel (40%) */}
      <section
        aria-label="Search messages"
        style={{ flexBasis: '40%' }}
        className={`${
          mobileOpen && selectedEmail ? 'hidden md:flex' : 'flex'
        } w-full md:w-auto flex-col bg-surface md:border-r border-outline-variant/25 md:min-w-[300px] min-h-screen md:min-h-0 md:h-full md:overflow-hidden`}
      >
        <header className="shrink-0 p-4 border-b border-outline-variant/25 flex flex-col gap-3 bg-surface/95 backdrop-blur-sm md:bg-surface sticky md:static top-14 z-10">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <h1 className="font-headline text-title-lg text-on-surface">Search</h1>
              <span className="font-body text-label-md text-outline tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
              </span>
            </div>
            <select
              aria-label="Search scope"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                triggerSearchPulse();
              }}
              className="px-2.5 py-1.5 rounded-lg bg-surface-container/75 hover:bg-surface-container text-on-surface font-body text-label-md transition-colors duration-150 focus-visible:ring-1 focus-visible:ring-accent/50 focus:outline-none cursor-pointer"
            >
              <option value="all">All connected accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} only
                </option>
              ))}
            </select>
          </div>

          {/* Tonal Search Input */}
          <div className="group/searchbox relative flex items-center">
            <span className="text-outline group-focus-within/searchbox:text-primary transition-colors duration-150 absolute left-3.5 pointer-events-none inline-flex items-center">
              <AppIcon icon={Search} size={16} />
            </span>
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => {
                onQueryChange(e.target.value);
                triggerSearchPulse();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.preventDefault();
                  onQueryChange('');
                }
              }}
              placeholder="Search sender, email, subject, or body..."
              className="w-full pl-10 pr-9 py-2 rounded-full bg-surface-container/75 hover:bg-surface-container focus:bg-surface-container-high text-on-surface font-body text-body-md placeholder:text-outline transition-colors duration-150 focus:ring-1 focus:ring-accent/45 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onQueryChange('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search query"
                className="dvm-btn absolute right-1.5 w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
              >
                <AppIcon icon={X} size={15} />
              </button>
            )}
          </div>

          {/* Quick Suggestions */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-body text-label-sm text-outline">Try:</span>
            {SUGGESTIONS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  onQueryChange(chip);
                  triggerSearchPulse();
                }}
                className={`dvm-btn px-2.5 py-1 rounded-md font-body text-label-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${
                  query === chip
                    ? 'bg-secondary-container/90 text-on-secondary-container font-medium'
                    : 'bg-surface-container/60 hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>

          <AnimatePresence>
            {isSearching && (
              <motion.div
                key="searching-status"
                variants={panelVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="pt-0.5"
              >
                <AnimatedTextLoader
                  prefix="Search:"
                  words={[
                    'Scanning senders',
                    'Checking subjects',
                    'Matching codes',
                    'Indexing threads',
                  ]}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-20 md:pb-0">
          {searchError && <div role="alert" className="p-3 text-error">{searchError} <button type="button" onClick={() => setRetryVersion(v => v + 1)} className="underline cursor-pointer">Retry search</button></div>}
          <AnimatePresence mode="wait" initial={false}>
            {!filtered.length ? (
              <motion.div
                key="search-empty"
                variants={panelVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="p-section flex flex-col items-center justify-center text-center gap-gutter-md"
              >
                <div className="w-14 h-14 rounded-xl bg-surface-container/70 flex items-center justify-center text-outline">
                  <AppIcon icon={SearchX} size={26} />
                </div>
                <h2 className="font-body text-title-lg text-on-surface">{isSearching ? 'Searching Gmail…' : query.trim() ? 'No search results' : 'Search Gmail'}</h2>
                <p className="font-body text-body-md text-on-surface-variant max-w-xs">
                  No messages matched &ldquo;{query}&rdquo; in this scope.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onQueryChange('');
                    inputRef.current?.focus();
                  }}
                  className="dvm-btn min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-lg hover:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                >
                  Clear search
                </button>
              </motion.div>
            ) : (
              <motion.ul
                key={`search-list-${scope}-${filtered.length === 0 ? 'empty' : 'has'}`}
                variants={panelVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="divide-y divide-outline-variant/20"
                role="listbox"
                aria-label="Search results"
              >
                {filtered.map((item) => {
                  const acc = accountMap.get(item.accountId);
                  const isSelected = item.id === selectedEmail?.id;
                  return (
                    <li
                      key={item.id}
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
                      className={`group px-4 py-3 cursor-pointer flex flex-col gap-1 border-l-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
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
                                id: 'toggle-star',
                                label: item.starred ? 'Remove star' : 'Star message',
                                icon: Star,
                                onSelect: () => toggleResultStar(item.id),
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
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>
          {cursor && <button type="button" disabled={isSearching} onClick={loadMore} className="m-4 px-4 py-2 rounded-md bg-surface-container text-primary">{isSearching ? 'Loading…' : 'Load more'}</button>}
        </div>
      </section>

      {/* Reading Panel (60%) */}
      <section
        aria-label="Selected result"
        style={{ flexBasis: '60%' }}
        className={`${
          mobileOpen && selectedEmail ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 bg-surface-container-low flex-col min-h-screen md:min-h-0 md:h-full md:overflow-hidden`}
      >
        <EmailReaderPanel
          message={selectedEmail}
          account={selectedEmail ? accountMap.get(selectedEmail.accountId) : undefined}
          onToggleStar={toggleResultStar}
          onMobileBack={() => setMobileOpen(false)}
          mobileBackLabel="Search"
          onShowToast={onShowToast}
          motionMode={motionMode}
          emptyTitle="No message selected"
          emptySubtitle="Select a matching message from the search results."
        />
      </section>
    </main>
  );
}
