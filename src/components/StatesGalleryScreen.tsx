import {
  Clock,
  CloudOff,
  Inbox,
  SearchX,
  Star,
  UserX,
  WifiOff,
} from 'lucide-react';
import { AppRoute, InboxCondition } from '../types';
import { AppIcon } from './AppIcon';
import { AnimatedTextLoader } from './uiverse/AnimatedTextLoader';
import { ThreeBarLoader } from './uiverse/ThreeBarLoader';

interface StatesGalleryScreenProps {
  onNavigate: (route: AppRoute) => void;
  onPreviewCondition: (condition: InboxCondition) => void;
  onLock: () => void;
}

export function StatesGalleryScreen({
  onNavigate,
  onPreviewCondition,
  onLock,
}: StatesGalleryScreenProps) {
  return (
    <main className="flex-1 bg-background p-gutter-lg md:p-section overflow-y-auto pb-24 md:pb-section">
      <div className="max-w-6xl mx-auto flex flex-col gap-section">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-variant/30">
          <div>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Empty, loading &amp; error states
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              All system feedback states in the Midnight Purple design language.
            </p>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => onNavigate('icons')}
              className="px-gutter-md py-gutter-sm rounded-md bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high font-body text-label-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Icon reference
            </button>
            <button
              type="button"
              onClick={() => {
                onPreviewCondition('normal');
                onNavigate('inbox');
              }}
              className="px-gutter-lg py-gutter-sm rounded-md bg-primary-container text-on-primary-container font-body text-label-lg hover:bg-primary hover:text-on-primary transition-colors cursor-pointer whitespace-nowrap"
            >
              Back to Inbox
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">
          {/* 1. Empty Inbox */}
          <section className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col items-center text-center gap-gutter-md">
            <div className="w-12 h-12 rounded-xl bg-surface-container/70 flex items-center justify-center text-accent">
              <AppIcon icon={Inbox} size={24} />
            </div>
            <h2 className="font-body text-title-lg text-on-surface">Inbox is clear</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              No incoming messages across your connected Gmail accounts.
            </p>
            <button
              type="button"
              onClick={() => {
                onPreviewCondition('empty');
                onNavigate('inbox');
              }}
              className="px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              Preview in Inbox
            </button>
          </section>

          {/* 2. No Search Results */}
          <section className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col items-center text-center gap-gutter-md">
            <div className="w-12 h-12 rounded-xl bg-surface-container/70 flex items-center justify-center text-outline">
              <AppIcon icon={SearchX} size={24} />
            </div>
            <h2 className="font-body text-title-lg text-on-surface">No search results</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Try another sender address, subject keyword, or switch to Unified Inbox.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              Open Search
            </button>
          </section>

          {/* 3. No Starred Messages */}
          <section className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col items-center text-center gap-gutter-md">
            <div className="w-12 h-12 rounded-xl bg-surface-container/70 flex items-center justify-center text-outline">
              <AppIcon icon={Star} size={24} />
            </div>
            <h2 className="font-body text-title-lg text-on-surface">No starred messages</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Star verification codes or important emails to keep them handy.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('starred')}
              className="px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              Open Starred
            </button>
          </section>

          {/* 4. No Connected Accounts */}
          <section className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col items-center text-center gap-gutter-md">
            <div className="w-12 h-12 rounded-xl bg-surface-container/70 flex items-center justify-center text-accent">
              <AppIcon icon={UserX} size={24} />
            </div>
            <h2 className="font-body text-title-lg text-on-surface">
              No connected Gmail accounts
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Add a Gmail account via Google OAuth to start reading messages.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="px-gutter-lg py-gutter-sm rounded-md bg-primary-container text-on-primary-container font-body text-label-md hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
            >
              Add Gmail account
            </button>
          </section>

          {/* 5. Loading Messages */}
          <section className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h2 className="font-body text-title-md text-on-surface">Loading messages</h2>
                <span className="inline-flex items-center gap-2 font-body text-label-sm text-primary">
                  <ThreeBarLoader size="sm" label="Fetching messages" />
                  <span>Fetching...</span>
                </span>
              </div>
              <div className="flex flex-col gap-gutter-sm">
                <div className="p-gutter-md rounded-lg bg-surface-container/70 flex flex-col gap-gutter-xs">
                  <div className="h-3.5 w-1/3 rounded bg-surface-container-highest" />
                  <div className="h-3 w-4/5 rounded bg-surface-container-high" />
                </div>
                <div className="p-gutter-md rounded-lg bg-surface-container/70 flex flex-col gap-gutter-xs">
                  <div className="h-3.5 w-2/5 rounded bg-surface-container-highest" />
                  <div className="h-3 w-3/4 rounded bg-surface-container-high" />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onPreviewCondition('loading');
                onNavigate('inbox');
              }}
              className="self-start px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
            >
              Preview loading skeleton
            </button>
          </section>

          {/* 6. Refreshing Messages (Preserved Content) */}
          <section className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-body text-title-md text-on-surface">Refreshing messages</h2>
                <AnimatedTextLoader
                  prefix="Status:"
                  words={['Syncing accounts', 'Fetching messages', 'Updating inbox', 'Checking codes']}
                />
              </div>
              <div className="h-0.5 w-full bg-surface-container-highest overflow-hidden">
                <div className="h-full w-1/2 bg-accent animate-bar" />
              </div>
              <div className="p-gutter-md rounded-lg bg-surface-container/70 flex flex-col gap-gutter-xs">
                <span className="font-body text-title-md text-on-surface">Linear Security</span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Displayed emails remain readable while syncing.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onPreviewCondition('refreshing');
                onNavigate('inbox');
              }}
              className="self-start px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
            >
              Preview refreshing state
            </button>
          </section>

          {/* 7. Gmail Account Connection Error */}
          <section className="p-gutter-xl rounded-xl bg-error-container/30 flex flex-col items-start gap-gutter-md">
            <div className="flex items-center gap-gutter-sm text-error">
              <AppIcon icon={CloudOff} size="nav" />
              <h2 className="font-body text-title-lg text-on-surface">
                Gmail connection error
              </h2>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              Could not reach Gmail API for alex.dev.alerts@gmail.com.
            </p>
            <button
              type="button"
              onClick={() => {
                onPreviewCondition('connection-error');
                onNavigate('inbox');
              }}
              className="px-gutter-lg py-gutter-sm rounded-md bg-error text-on-error font-body text-label-md hover:opacity-90 transition-opacity cursor-pointer"
            >
              Preview error banner
            </button>
          </section>

          {/* 8. Expired Authentication Session */}
          <section className="p-gutter-xl rounded-xl bg-error-container/30 flex flex-col items-start gap-gutter-md">
            <div className="flex items-center gap-gutter-sm text-warning">
              <AppIcon icon={Clock} size="nav" />
              <h2 className="font-body text-title-lg text-on-surface">Session expired</h2>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              Your Google OAuth token expired for alex.personal.mail@gmail.com.
            </p>
            <button
              type="button"
              onClick={onLock}
              className="px-gutter-lg py-gutter-sm rounded-md bg-primary-container text-on-primary-container font-body text-label-md hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
            >
              Sign in again
            </button>
          </section>

          {/* 9. Network Connection Error */}
          <section className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col items-start gap-gutter-md">
            <div className="flex items-center gap-gutter-sm text-error">
              <AppIcon icon={WifiOff} size="nav" />
              <h2 className="font-body text-title-lg text-on-surface">Network offline</h2>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              Showing cached messages. Reconnect to fetch new emails.
            </p>
            <button
              type="button"
              onClick={() => {
                onPreviewCondition('offline');
                onNavigate('inbox');
              }}
              className="px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              Preview offline mode
            </button>
          </section>
        </div>
      </div>
    </main>
  );
}
