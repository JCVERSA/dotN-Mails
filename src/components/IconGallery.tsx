import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Search } from 'lucide-react';
import { AppRoute } from '../types';
import {
  AppIcon,
  DVM_ICON_CATALOG,
  ICON_SIZES,
  ICON_STROKE_WIDTH,
  IconCatalogEntry,
} from './AppIcon';

interface IconGalleryProps {
  onNavigate: (route: AppRoute) => void;
  onShowToast: (msg: string) => void;
}

const CATEGORIES: Array<'All' | IconCatalogEntry['category']> = [
  'All',
  'Navigation',
  'Actions',
  'Settings & UI',
  'Status & Empty States',
];

const PREVIEW_SIZES = [
  { label: '16px', sub: 'inline', px: ICON_SIZES.inline },
  { label: '18px', sub: 'action', px: ICON_SIZES.action },
  { label: '20px', sub: 'nav', px: ICON_SIZES.nav },
  { label: '40px', sub: 'empty', px: ICON_SIZES.empty },
];

export function IconGallery({ onNavigate, onShowToast }: IconGalleryProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | IconCatalogEntry['category']>('All');
  const [copiedName, setCopiedName] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DVM_ICON_CATALOG.filter((entry) => {
      const matchesCat = category === 'All' || entry.category === category;
      const matchesQ =
        !q ||
        entry.name.toLowerCase().includes(q) ||
        entry.usage.toLowerCase().includes(q);
      return matchesCat && matchesQ;
    });
  }, [category, query]);

  const handleCopyImport = (name: string) => {
    const snippet = `import { ${name} } from 'lucide-react';`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(snippet).catch(() => {});
    }
    setCopiedName(name);
    onShowToast(`Copied import for ${name}`);
    window.setTimeout(() => {
      setCopiedName((prev) => (prev === name ? null : prev));
    }, 1600);
  };

  return (
    <main className="flex-1 bg-background p-gutter-lg md:p-section overflow-y-auto pb-24 md:pb-section">
      <div className="max-w-6xl mx-auto flex flex-col gap-gutter-xl">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-variant/30">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-baseline gap-gutter-sm">
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
                Lucide icon reference
              </h1>
              <span className="font-mono text-mono-sm text-primary tabular-nums">
                · {DVM_ICON_CATALOG.length} icons
              </span>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              Standardized Lucide React icon system for dotV Mails · Stroke {ICON_STROKE_WIDTH}px · Midnight Purple palette.
            </p>
          </div>

          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => onNavigate('states')}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors cursor-pointer whitespace-nowrap"
            >
              <AppIcon icon={ArrowLeft} size="inline" />
              <span>States gallery</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="px-gutter-lg py-gutter-sm rounded-md bg-primary-container text-on-primary-container font-body text-label-lg hover:bg-primary hover:text-on-primary transition-colors cursor-pointer whitespace-nowrap"
            >
              Back to Inbox
            </button>
          </div>
        </header>

        {/* Filter & Search Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-gutter-md py-gutter-xs rounded-md font-body text-label-md whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-secondary-container/90 text-on-secondary-container font-medium'
                      : 'bg-surface/80 text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="relative flex items-center w-full md:w-72">
            <span className="text-outline absolute left-3 pointer-events-none inline-flex items-center">
              <AppIcon icon={Search} size="inline" />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name or usage..."
              className="w-full pl-9 pr-gutter-md py-gutter-xs rounded-md bg-surface border border-outline-variant/45 text-on-surface font-body text-body-md placeholder:text-outline focus:border-accent focus:ring-1 focus:ring-accent/30 focus:outline-none"
            />
          </div>
        </div>

        {/* Icon Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {filtered.map((entry) => {
            const isCopied = copiedName === entry.name;
            return (
              <article
                key={entry.name}
                className="p-gutter-lg rounded-xl bg-surface/85 flex flex-col gap-gutter-md"
              >
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <div className="w-11 h-11 rounded-lg bg-surface-container/70 flex items-center justify-center text-accent shrink-0">
                      <AppIcon icon={entry.icon} size={entry.defaultSize} />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-mono text-title-md text-on-surface truncate">
                        {entry.name}
                      </span>
                      <span className="font-body text-body-sm text-outline">
                        {entry.category} · default {ICON_SIZES[entry.defaultSize]}px
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopyImport(entry.name)}
                    aria-label={`Copy import for ${entry.name}`}
                    className="p-2 rounded-md bg-surface-container/70 hover:bg-surface-container-high text-on-surface-variant hover:text-primary transition-colors cursor-pointer shrink-0"
                  >
                    <AppIcon icon={isCopied ? Check : Copy} size="inline" />
                  </button>
                </div>

                <p className="font-body text-body-sm text-on-surface-variant">
                  {entry.usage}
                </p>

                {/* Available Size Previews */}
                <div className="pt-gutter-sm border-t border-outline-variant/30 flex items-end justify-between gap-gutter-sm">
                  {PREVIEW_SIZES.map((sz) => (
                    <div
                      key={sz.label}
                      className="flex flex-col items-center gap-1 text-on-surface"
                    >
                      <div className="h-11 flex items-center justify-center">
                        <AppIcon
                          icon={entry.icon}
                          size={sz.px}
                          className={
                            sz.sub === entry.defaultSize
                              ? 'text-primary'
                              : 'text-on-surface-variant'
                          }
                        />
                      </div>
                      <span className="font-mono text-label-sm text-outline tabular-nums">
                        {sz.label}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}
