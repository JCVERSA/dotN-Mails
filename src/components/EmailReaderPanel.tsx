import { useEffect, useMemo, useRef, useState } from 'react';
import { isolatedEmailDocument, sanitizeEmailHtml } from '../lib/sanitizeEmail';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  MailOpen,
  Paperclip,
  Shield,
  Star,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { EffectiveMotionMode } from '../motion/tokens';
import { getMotionTransition, getPanelContentVariants } from '../motion/tokens';
import { Account, Attachment, EmailMessage, ToastTone } from '../types';
import { AppIcon } from './AppIcon';
import { DropdownMenu, DropdownMenuEntry } from './DropdownMenu';
import { ThreeBarLoader } from './uiverse/ThreeBarLoader';

interface EmailReaderPanelProps {
  message: EmailMessage | null;
  account: Account | undefined;
  onToggleStar: (id: string) => void;
  onClose?: () => void;
  onMobileBack?: () => void;
  onShowToast: (msg: string, tone?: ToastTone) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
  mobileBackLabel?: string;
  motionMode?: EffectiveMotionMode;
}

export function EmailReaderPanel({
  message,
  account,
  onToggleStar,
  onClose,
  onMobileBack,
  onShowToast,
  emptyTitle = 'No message selected',
  emptySubtitle = 'Select an email from the list or press J / K and Enter to read.',
  mobileBackLabel = 'Inbox',
  motionMode = 'full',
}: EmailReaderPanelProps) {
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [copiedOtp, setCopiedOtp] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const [loadingAttachmentName, setLoadingAttachmentName] = useState<string | null>(null);
  const [starPopKey, setStarPopKey] = useState(0);
  const attachmentTimerRef = useRef<number | null>(null);
  const prevStarredRef = useRef<{ id: string; starred: boolean } | null>(null);

  useEffect(() => {
    setPreviewAttachment(null);
    setLoadingAttachmentName(null);
    setDetailsExpanded(false);
    if (attachmentTimerRef.current) {
      window.clearTimeout(attachmentTimerRef.current);
      attachmentTimerRef.current = null;
    }
  }, [message?.id]);

  useEffect(() => {
    if (!message) {
      prevStarredRef.current = null;
      return;
    }
    const prev = prevStarredRef.current;
    if (prev && prev.id === message.id && prev.starred !== message.starred) {
      setStarPopKey((k) => k + 1);
    }
    prevStarredRef.current = { id: message.id, starred: message.starred };
  }, [message]);

  useEffect(() => {
    return () => {
      if (attachmentTimerRef.current) {
        window.clearTimeout(attachmentTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!previewAttachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPreviewAttachment(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewAttachment]);

  const htmlDocument = useMemo(() => message?.bodyHtml ? isolatedEmailDocument(sanitizeEmailHtml(message.bodyHtml)) : null, [message?.bodyHtml]);

  const contentVariants = getPanelContentVariants(motionMode);
  const fastTransition = getMotionTransition(motionMode, 'fast');

  if (!message) {
    return (
      <motion.div
        key="reader-empty"
        variants={contentVariants}
        initial="initial"
        animate="animate"
        className="flex-1 flex flex-col items-center justify-center p-section text-center gap-gutter-md"
      >
        <div className="w-14 h-14 rounded-xl bg-surface-container/75 flex items-center justify-center text-outline">
          <AppIcon icon={MailOpen} size={26} />
        </div>
        <h2 className="font-body text-title-lg text-on-surface">{emptyTitle}</h2>
        <p className="font-body text-body-md text-on-surface-variant max-w-sm">{emptySubtitle}</p>
      </motion.div>
    );
  }

  const copyText = (value: string, toastMessage: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    onShowToast(toastMessage, 'success');
  };

  const handleCopyOtp = (code: string) => {
    copyText(code, `Verification code ${code} copied`);
    setCopiedOtp(code);
    window.setTimeout(() => {
      setCopiedOtp((prev) => (prev === code ? null : prev));
    }, 1800);
  };

  const domain = message.senderEmail.split('@')[1] || 'gmail.com';
  const accountLabel = account?.name ?? 'Inbox';
  const accountColor = account?.color ?? 'bg-acct-violet';
  const accountEmail = account?.email ?? 'alex.chen.work@gmail.com';

  const menuItems: DropdownMenuEntry[] = [
    {
      id: 'copy-sender',
      label: 'Copy sender address',
      icon: Copy,
      onSelect: () => copyText(message.senderEmail, `Copied ${message.senderEmail}`),
    },
    {
      id: 'toggle-star',
      label: message.starred ? 'Remove star' : 'Star message',
      icon: Star,
      shortcut: 'S',
      onSelect: () => onToggleStar(message.id),
    },
    ...(message.otp
      ? [
          {
            id: 'copy-otp',
            label: `Copy code (${message.otp})`,
            icon: KeyRound,
            onSelect: () => handleCopyOtp(message.otp!),
          } satisfies DropdownMenuEntry,
        ]
      : []),
    ...(message.authLink
      ? [
          {
            id: 'copy-link',
            label: 'Copy email link',
            icon: Link2,
            onSelect: () => copyText(message.authLink!.url, 'Authentication link copied'),
          } satisfies DropdownMenuEntry,
        ]
      : []),
    ...((onClose || onMobileBack)
      ? [
          { id: 'sep-close', type: 'separator' } satisfies DropdownMenuEntry,
          {
            id: 'close-email',
            label: 'Close email',
            icon: X,
            shortcut: 'Esc',
            onSelect: () => {
              if (onClose) onClose();
              else if (onMobileBack) onMobileBack();
            },
          } satisfies DropdownMenuEntry,
        ]
      : []),
  ];

  return (
    <motion.div
      key={message.id}
      variants={contentVariants}
      initial="initial"
      animate="animate"
      className="flex-1 flex flex-col min-h-0"
    >
      {/* Mobile-only Back Header */}
      {onMobileBack && (
        <header className="md:hidden shrink-0 px-gutter-lg py-gutter-sm border-b border-outline-variant/25 flex items-center justify-between bg-surface-container-lowest/95 backdrop-blur-sm sticky top-14 z-20">
          <button
            type="button"
            onClick={onMobileBack}
            className="dvm-btn inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs min-h-[40px] rounded-md text-primary hover:bg-surface-container font-body text-label-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
          >
            <AppIcon icon={ArrowLeft} size="action" />
            <span>{mobileBackLabel}</span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleStar(message.id)}
              aria-label={message.starred ? 'Unstar message' : 'Star message'}
              className="dvm-btn w-11 h-11 rounded-md flex items-center justify-center hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
            >
              <span
                key={`mstar-${starPopKey}`}
                className={`inline-flex items-center justify-center ${
                  starPopKey > 0 ? 'dvm-star-pop' : ''
                } ${message.starred ? 'text-warning' : 'text-on-surface-variant'}`}
              >
                <AppIcon icon={Star} size="nav" filled={message.starred} />
              </span>
            </button>
            <DropdownMenu
              items={menuItems}
              triggerLabel="Email actions"
              triggerSize={19}
              triggerClassName="w-11 h-11 rounded-md text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
            />
          </div>
        </header>
      )}

      {/* Desktop & Shared Reading Header */}
      <header className="shrink-0 px-5 md:px-7 py-5 border-b border-outline-variant/25 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap font-body text-label-md">
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                <span className={`w-2 h-2 rounded-full ${accountColor}`} aria-hidden="true" />
                <span>{accountLabel}</span>
              </span>
              <span className="text-outline" aria-hidden="true">·</span>
              <span className="text-outline tabular-nums">
                {message.time}
              </span>
            </div>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-md text-on-surface text-balance">
              {message.subject}
            </h2>
          </div>

          <div className="hidden md:flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleStar(message.id)}
              aria-label={message.starred ? 'Unstar message' : 'Star message'}
              className="dvm-btn w-9 h-9 rounded-full hover:bg-surface-container/75 flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
            >
              <span
                key={`dstar-${starPopKey}`}
                className={`inline-flex items-center justify-center transition-colors duration-150 ${
                  starPopKey > 0 ? 'dvm-star-pop' : ''
                } ${message.starred ? 'text-warning' : 'text-on-surface-variant'}`}
              >
                <AppIcon icon={Star} size="nav" filled={message.starred} />
              </span>
            </button>
            <DropdownMenu
              items={menuItems}
              triggerLabel="More email actions"
              triggerSize={19}
              triggerClassName="w-9 h-9 rounded-full text-on-surface-variant hover:bg-surface-container/75 hover:text-on-surface"
            />
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close email"
                className="dvm-btn w-9 h-9 rounded-full hover:bg-surface-container/75 text-on-surface-variant hover:text-on-surface flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
              >
                <span className="inline-flex items-center justify-center">
                  <AppIcon icon={X} size={19} />
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Gmail-Inspired Compact Sender / Recipient Row with Quiet Details Toggle */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-secondary-container text-primary flex items-center justify-center font-headline text-title-md shrink-0">
              {message.sender.charAt(0)}
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="font-body text-title-md text-on-surface font-medium">
                  {message.sender}
                </span>
                <span className="font-mono text-mono-sm text-outline truncate">
                  &lt;{message.senderEmail}&gt;
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-body text-body-sm text-on-surface-variant truncate">
                  to {accountEmail}
                </span>
                <button
                  type="button"
                  aria-expanded={detailsExpanded}
                  onClick={() => setDetailsExpanded((v) => !v)}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-outline hover:text-primary hover:bg-surface-container/60 font-body text-label-sm transition-colors cursor-pointer"
                >
                  <span>{detailsExpanded ? 'Hide details' : 'Show details'}</span>
                  <AppIcon icon={detailsExpanded ? ChevronUp : ChevronDown} size={13} />
                </button>
              </div>
            </div>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {detailsExpanded && (
            <motion.div
              key="sender-details"
              variants={contentVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="p-3.5 rounded-xl bg-surface-container/70 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 font-body text-body-sm"
            >
              <span className="text-outline">From</span>
              <span className="text-on-surface font-mono text-mono-sm break-all">
                {message.sender} &lt;{message.senderEmail}&gt;
              </span>
              <span className="text-outline">To</span>
              <span className="text-on-surface font-mono text-mono-sm break-all">
                {accountEmail}
              </span>
              <span className="text-outline">Security</span>
              <span className="text-success">Email security not verified</span>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Body Content (Immediate non-blocking render) */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 md:px-7 py-6 pb-24 md:pb-8 flex flex-col gap-6">
        {message.otp && (
          <div className="px-5 py-4 rounded-xl bg-surface-container/85 flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-1">
              <span className="font-body text-label-md text-primary">
                Detected verification code
              </span>
              <span className="font-mono text-headline-lg-mobile md:text-headline-lg text-on-surface tracking-widest tabular-nums">
                {message.otp}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleCopyOtp(message.otp!)}
              className={`dvm-btn min-h-[40px] inline-flex items-center gap-gutter-sm px-4 py-2 rounded-lg font-body font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer whitespace-nowrap ${
                copiedOtp === message.otp
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-primary-container text-on-primary-container hover:bg-primary hover:text-on-primary'
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={copiedOtp === message.otp ? 'copied' : 'copy'}
                  initial={motionMode === 'off' ? false : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={motionMode === 'off' ? undefined : { opacity: 0, scale: 0.9 }}
                  transition={fastTransition}
                  className="inline-flex items-center gap-gutter-sm"
                >
                  <AppIcon icon={copiedOtp === message.otp ? Check : Copy} size="action" />
                  <span className="text-label-lg">
                    {copiedOtp === message.otp ? 'Copied!' : 'Copy code'}
                  </span>
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        )}

        {message.authLink && (
          <div className="px-4 py-3.5 rounded-xl bg-surface-container/55 flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <span className="inline-flex items-center justify-center text-primary shrink-0">
                <AppIcon icon={Shield} size="nav" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-body text-label-md text-on-surface">
                  Authentication link detected
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant truncate">
                  {message.authLink.url}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                copyText(message.authLink!.url, 'Authentication link copied')
              }
              className="dvm-btn min-h-[38px] inline-flex items-center gap-gutter-xs px-3.5 py-2 rounded-lg bg-secondary-container/85 text-primary hover:bg-primary hover:text-on-primary font-body text-label-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary shrink-0 cursor-pointer whitespace-nowrap"
            >
              <span>Copy link</span>
              <span className="inline-flex items-center justify-center">
                <AppIcon icon={ExternalLink} size="inline" />
              </span>
            </button>
          </div>
        )}

        {htmlDocument ? <iframe title="Email content (isolated; remote content blocked)" sandbox="" referrerPolicy="no-referrer" srcDoc={htmlDocument} className="w-full min-h-[420px] border-0" /> : <article className="max-w-prose flex flex-col gap-gutter-md text-on-surface">
          {message.body.map((paragraph, idx) => (
            <p key={idx} className="font-body text-body-lg text-on-surface/95 text-pretty">
              {paragraph}
            </p>
          ))}
        </article>}

        {message.attachments.length > 0 && (
          <div className="pt-gutter-lg border-t border-outline-variant/30 flex flex-col gap-gutter-sm">
            <span className="font-body text-label-md text-on-surface-variant">
              Attachments ({message.attachments.length}) · Downloads not supported
            </span>
            <div className="flex flex-wrap gap-gutter-sm">
              {message.attachments.map((att) => (
                <button
                  key={att.name}
                  type="button"
                  onClick={() => {
                    if (attachmentTimerRef.current) {
                      window.clearTimeout(attachmentTimerRef.current);
                    }
                    setPreviewAttachment(null);
                    setLoadingAttachmentName(att.name);
                    attachmentTimerRef.current = window.setTimeout(() => {
                      setLoadingAttachmentName((cur) => (cur === att.name ? null : cur));
                      setPreviewAttachment(att);
                      onShowToast(`Attachment metadata: ${att.name}`, 'info');
                    }, 260);
                  }}
                  className="dvm-btn inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-lg bg-surface-container/75 hover:bg-surface-container-high text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
                >
                  <AppIcon icon={Paperclip} size="nav" className="text-primary" />
                  <div className="flex flex-col text-left">
                    <span className="font-body text-label-md text-on-surface">{att.name}</span>
                    <span className="font-body text-body-sm text-outline tabular-nums">
                      {att.size}{att.contentType ? ` · ${att.contentType}` : ''}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait">
              {loadingAttachmentName ? (
                <motion.div
                  key={`att-load-${loadingAttachmentName}`}
                  variants={contentVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="mt-gutter-sm p-gutter-md rounded-lg bg-surface-container/75 flex items-center justify-center gap-gutter-md"
                >
                  <ThreeBarLoader size="sm" label={`Loading ${loadingAttachmentName}`} />
                  <span className="font-body text-body-sm text-on-surface-variant">
                    Loading attachment info for {loadingAttachmentName}...
                  </span>
                </motion.div>
              ) : previewAttachment ? (
                <motion.div
                  key={`att-preview-${previewAttachment.name}`}
                  variants={contentVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="mt-gutter-sm p-gutter-md rounded-lg bg-surface-container/85 flex items-center justify-between gap-gutter-md"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-body text-label-md text-primary truncate">
                      Attachment information · {previewAttachment.name}
                    </span>
                    <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                      File size: {previewAttachment.size} · Metadata only
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewAttachment(null)}
                    aria-label="Close attachment preview"
                    className="dvm-btn w-8 h-8 rounded flex items-center justify-center hover:bg-surface-container-highest text-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer shrink-0"
                  >
                    <AppIcon icon={X} size="inline" />
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.div>
  );
}
