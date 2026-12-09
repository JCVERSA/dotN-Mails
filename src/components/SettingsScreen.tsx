import { useEffect, useRef, useState } from 'react';
import { Bell, Check, Lock, Mail, Palette, Shield, Users } from 'lucide-react';
import { getLogoVariant } from '../data/logoVariants';
import type { EffectiveMotionMode } from '../motion/tokens';
import {
  Account,
  AppRoute,
  AppSettings,
  GmailCategory,
  InboxDensity,
  InboxViewMode,
  LogoVariantId,
  MotionPreference,
  ThemeId,
  ToastTone,
} from '../types';
import { AppIcon } from './AppIcon';
import { LogoSelector } from './LogoSelector';
import { AnimatedBrandCard } from './uiverse/AnimatedBrandCard';
import { AnimatedSaveButton } from './uiverse/AnimatedSaveButton';
import { AnimatedSwitch } from './uiverse/AnimatedSwitch';
import { AnimatedTooltip } from './uiverse/AnimatedTooltip';
import { DensityNumberTabs } from './uiverse/DensityNumberTabs';
import { GlassHoverButton } from './uiverse/GlassHoverButton';
import { RadioSelector, RadioOption } from './uiverse/RadioSelector';
import { ThemePaletteCard, ThemePaletteDefinition } from './uiverse/ThemePaletteCard';

interface SettingsScreenProps {
  accounts: Account[];
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onToggleAccountNotification: (accountId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onLock: () => void;
  onShowToast: (msg: string, tone?: ToastTone) => void;
  motionMode?: EffectiveMotionMode;
}

const THEMES: ThemePaletteDefinition[] = [
  {
    id: 'midnight-purple',
    name: 'Midnight Purple',
    desc: 'Deep plum surfaces with violet accents',
    isDefault: true,
    colors: [
      { hex: '#0B0912', label: 'Canvas' },
      { hex: '#15111F', label: 'Surface' },
      { hex: '#8B5CF6', label: 'Accent' },
      { hex: '#A78BFA', label: 'Hover', textDark: true },
      { hex: '#F4F0FA', label: 'Text', textDark: true },
    ],
  },
  {
    id: 'obsidian-slate',
    name: 'Obsidian Slate',
    desc: 'Neutral charcoal with cool silver',
    colors: [
      { hex: '#0F1115', label: 'Surface' },
      { hex: '#1C2029', label: 'Card' },
      { hex: '#475569', label: 'Accent' },
      { hex: '#CBD5E1', label: 'Primary', textDark: true },
      { hex: '#E2E8F0', label: 'Text', textDark: true },
    ],
  },
  {
    id: 'deep-indigo',
    name: 'Deep Indigo',
    desc: 'Night navy with electric indigo',
    colors: [
      { hex: '#0B1021', label: 'Surface' },
      { hex: '#161E3A', label: 'Card' },
      { hex: '#4F46E5', label: 'Accent' },
      { hex: '#A5B4FC', label: 'Primary', textDark: true },
      { hex: '#E0E7FF', label: 'Text', textDark: true },
    ],
  },
];

const INBOX_MODE_OPTIONS: readonly RadioOption<InboxViewMode>[] = [
  { value: 'unified', label: 'Unified Inbox' },
  { value: 'per-account', label: 'Per-account' },
];

const AUTOLOCK_OPTIONS: readonly RadioOption<number>[] = [
  { value: 5, label: '5 min' },
  { value: 15, label: '15 min (Default)' },
  { value: 30, label: '30 min' },
  { value: 0, label: 'Off' },
];

const MOTION_OPTIONS: readonly RadioOption<MotionPreference>[] = [
  { value: 'system', label: 'System (OS)' },
  { value: 'full', label: 'Full Motion' },
  { value: 'reduced', label: 'Reduced Motion' },
  { value: 'off', label: 'Animations Off' },
];

const SHORTCUTS = [
  { label: 'Next email', key: 'J' },
  { label: 'Previous email', key: 'K' },
  { label: 'Open selected', key: 'Enter' },
  { label: 'Close email', key: 'Esc' },
  { label: 'Focus search', key: '/' },
  { label: 'Star / unstar', key: 'S' },
];

interface CustomCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}

function CustomCheckbox({ checked, onChange, ariaLabel }: CustomCheckboxProps) {
  return (
    <span className="relative inline-flex items-center justify-center w-5 h-5 shrink-0">
      <input
        type="checkbox"
        aria-label={ariaLabel}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className={`appearance-none w-5 h-5 rounded-sm border transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer ${
          checked
            ? 'bg-primary-container border-accent/60'
            : 'bg-surface-container-high border-outline-variant hover:border-accent/65'
        }`}
      />
      {checked && (
        <Check
          size={13}
          strokeWidth={2.6}
          aria-hidden="true"
          className="pointer-events-none absolute text-on-primary-container"
        />
      )}
    </span>
  );
}

export function SettingsScreen({
  accounts,
  settings,
  onUpdateSettings,
  onToggleAccountNotification,
  onNavigate,
  onLock,
  onShowToast,
  motionMode: _motionMode = 'full',
}: SettingsScreenProps) {
  const [isSavingAppearance, setIsSavingAppearance] = useState(false);
  const [saveSucceeded, setSaveSucceeded] = useState(false);
  const [hasUnsavedAppearance, setHasUnsavedAppearance] = useState(false);
  const saveTimerRef = useRef<number | null>(null);
  const resetSavedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (resetSavedTimerRef.current) window.clearTimeout(resetSavedTimerRef.current);
    };
  }, []);

  const toggleCategory = (cat: GmailCategory) => {
    onUpdateSettings({
      categories: {
        ...settings.categories,
        [cat]: !settings.categories[cat],
      },
    });
  };

  const handleSelectTheme = (themeId: ThemeId) => {
    onUpdateSettings({ theme: themeId });
    setSaveSucceeded(false);
    setHasUnsavedAppearance(true);
    const chosen = THEMES.find((t) => t.id === themeId);
    if (chosen) {
      onShowToast(`Theme switched to ${chosen.name}`, 'info');
    }
  };

  const handleSelectLogo = (logoVariant: LogoVariantId) => {
    if (settings.logoVariant === logoVariant) return;
    onUpdateSettings({ logoVariant });
    setSaveSucceeded(false);
    setHasUnsavedAppearance(true);
    const chosen = getLogoVariant(logoVariant);
    onShowToast(`Logo switched to ${chosen.name}`, 'info');
  };

  const handleChangeDensity = (density: InboxDensity) => {
    onUpdateSettings({ density });
    setSaveSucceeded(false);
    setHasUnsavedAppearance(true);
  };

  const handleSaveAppearance = () => {
    if (isSavingAppearance) return;
    setIsSavingAppearance(true);
    setSaveSucceeded(false);

    saveTimerRef.current = window.setTimeout(() => {
      try {
        localStorage.setItem('dotv_settings', JSON.stringify(settings));
      } catch {
        // ignore storage errors
      }
      setIsSavingAppearance(false);
      setHasUnsavedAppearance(false);
      setSaveSucceeded(true);
      onShowToast('Appearance preferences saved');

      if (resetSavedTimerRef.current) window.clearTimeout(resetSavedTimerRef.current);
      resetSavedTimerRef.current = window.setTimeout(() => {
        setSaveSucceeded(false);
      }, 2200);
    }, 320);
  };

  return (
    <main className="flex-1 bg-background p-gutter-lg md:p-section overflow-y-auto pb-24 md:pb-section dvm-surface-theme">
      <div className="max-w-4xl mx-auto flex flex-col gap-section">
        <header className="pb-gutter-lg border-b border-outline-variant/30 flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Settings
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Appearance, notifications, inbox behavior, privacy lock, and keyboard shortcuts.
            </p>
          </div>
          <div className="flex items-center gap-gutter-sm flex-wrap">
            <GlassHoverButton onClick={() => onNavigate('accounts')}>
              <AppIcon icon={Users} size="inline" className="text-primary" />
              <span>Manage accounts</span>
            </GlassHoverButton>
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="min-h-[40px] px-gutter-lg py-gutter-sm rounded-md bg-surface-container text-on-surface font-body text-label-lg hover:bg-surface-container-high transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer whitespace-nowrap"
            >
              Back to Inbox
            </button>
          </div>
        </header>

        {/* 1. Appearance */}
        <section
          aria-labelledby="sec-appearance"
          className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col gap-gutter-lg dvm-surface-theme"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2
              id="sec-appearance"
              className="font-headline text-headline-md text-on-surface flex items-center gap-gutter-sm"
            >
              <AppIcon icon={Palette} size="nav" className="text-primary" />
              <span>Appearance</span>
            </h2>
            <span className="font-body text-body-sm text-outline">
              Hover or tap palette swatches to inspect colors
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            {THEMES.map((palette) => (
              <ThemePaletteCard
                key={palette.id}
                palette={palette}
                active={settings.theme === palette.id}
                onSelect={handleSelectTheme}
              />
            ))}
          </div>

          {/* Brand Identity / Logo Variant Selector */}
          <div className="pt-gutter-md border-t border-outline-variant/30 flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm">
              <div>
                <h3 className="font-body text-title-md text-on-surface">
                  Brand Identity
                </h3>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Choose the emblem displayed across the sidebar, login, loading screen, and browser tab
                </p>
              </div>
              <span className="font-body text-body-sm text-outline">
                {getLogoVariant(settings.logoVariant).name}
              </span>
            </div>

            <LogoSelector
              value={settings.logoVariant}
              onChange={handleSelectLogo}
            />
          </div>

          {/* Motion & Reduced Motion Preference */}
          <div className="pt-gutter-md border-t border-outline-variant/30 flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <span className="font-body text-title-md text-on-surface block">
                Motion &amp; animations
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                Follows your OS reduced-motion setting by default
              </span>
            </div>
            <RadioSelector
              name="motion-preference"
              ariaLabel="Motion preference"
              value={settings.motionPreference}
              options={MOTION_OPTIONS}
              onChange={(motionPreference) => {
                onUpdateSettings({ motionPreference });
                setSaveSucceeded(false);
                setHasUnsavedAppearance(true);
                const selectedLabel =
                  MOTION_OPTIONS.find((opt) => opt.value === motionPreference)?.label ??
                  motionPreference;
                onShowToast(`Motion set to ${selectedLabel}`, 'info');
              }}
            />
          </div>

          {/* Appearance Footer Save Action */}
          <div className="pt-gutter-md border-t border-outline-variant/30 flex flex-wrap items-center justify-between gap-gutter-md">
            <span className="font-body text-body-sm text-on-surface-variant">
              {saveSucceeded
                ? 'Preferences saved to your workspace profile.'
                : hasUnsavedAppearance
                  ? 'Changes applied live — click Save changes to confirm.'
                  : 'Theme, brand logo, and motion preferences are saved locally.'}
            </span>
            <AnimatedSaveButton
              onClick={handleSaveAppearance}
              isSaving={isSavingAppearance}
              isSaved={saveSucceeded}
            />
          </div>
        </section>

        {/* 2. Notifications */}
        <section
          aria-labelledby="sec-notifications"
          className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col gap-gutter-lg"
        >
          <h2
            id="sec-notifications"
            className="font-headline text-headline-md text-on-surface flex items-center gap-gutter-sm"
          >
            <AppIcon icon={Bell} size="nav" className="text-primary" />
            <span>Notifications</span>
          </h2>

          <div className="flex flex-col gap-gutter-md">
            <label className="flex items-center justify-between gap-gutter-md cursor-pointer">
              <div>
                <span className="font-body text-title-md text-on-surface block">
                  In-app notifications
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Show compact toast alerts for new verification codes
                </span>
              </div>
              <AnimatedSwitch
                checked={settings.inAppNotifications}
                onChange={(checked) => onUpdateSettings({ inAppNotifications: checked })}
              />
            </label>

            <label className="flex items-center justify-between gap-gutter-md cursor-pointer">
              <div>
                <span className="font-body text-title-md text-on-surface block">
                  Browser notifications
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Deliver desktop alerts when dotV Mails is in a background tab
                </span>
              </div>
              <AnimatedSwitch
                checked={settings.browserNotifications}
                onChange={(checked) => onUpdateSettings({ browserNotifications: checked })}
              />
            </label>
          </div>

          {/* Per-Account Notification Toggles */}
          <div className="pt-gutter-md border-t border-outline-variant/30 flex flex-col gap-gutter-sm">
            <span className="font-body text-label-md text-on-surface-variant">
              Per-account notifications
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              {accounts.map((acc) => (
                <label
                  key={acc.id}
                  className="p-gutter-md rounded-lg bg-surface-container/65 hover:bg-surface-container flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-body text-body-md text-on-surface truncate">
                    <span className={`w-2 h-2 rounded-full ${acc.color} shrink-0`} aria-hidden="true" />
                    <span className="truncate">{acc.name}</span>
                  </span>
                  <CustomCheckbox
                    checked={acc.notificationsEnabled}
                    onChange={() => onToggleAccountNotification(acc.id)}
                  />
                </label>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Inbox & Optional Gmail Categories */}
        <section
          aria-labelledby="sec-inbox"
          className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col gap-gutter-lg"
        >
          <div className="flex items-center justify-between gap-gutter-md">
            <div>
              <h2
                id="sec-inbox"
                className="font-headline text-headline-md text-on-surface flex items-center gap-gutter-sm"
              >
                <AppIcon icon={Mail} size="nav" className="text-primary" />
                <span>Inbox &amp; optional categories</span>
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                By default, dotV Mails displays a single chronological inbox.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <span className="font-body text-title-md text-on-surface block">
                Default inbox view
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                Choose whether Inbox opens combined or scoped to your primary account
              </span>
            </div>
            <RadioSelector
              name="default-inbox-mode"
              ariaLabel="Default inbox view"
              value={settings.defaultInboxMode}
              options={INBOX_MODE_OPTIONS}
              onChange={(mode) => {
                onUpdateSettings({ defaultInboxMode: mode });
                onShowToast(
                  mode === 'unified'
                    ? 'Default view set to Unified Inbox'
                    : 'Default view set to Per-account'
                );
              }}
            />
          </div>

          <div className="pt-gutter-md border-t border-outline-variant/30 flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <span className="font-body text-title-md text-on-surface block">
                Message-list density
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                Choose row padding and preview lines: 1 Compact, 2 Comfortable, 3 Spacious
              </span>
            </div>
            <DensityNumberTabs
              value={settings.density}
              onChange={(density) => {
                handleChangeDensity(density);
                onShowToast(`List density set to ${density}`);
              }}
            />
          </div>

          <label className="pt-gutter-md border-t border-outline-variant/30 flex items-center justify-between gap-gutter-md cursor-pointer">
            <div>
              <span className="font-body text-title-md text-on-surface block">
                Automatic inbox refresh
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                Periodically check connected Gmail accounts in the background
              </span>
            </div>
            <AnimatedSwitch
              checked={settings.autoRefresh}
              onChange={(checked) => onUpdateSettings({ autoRefresh: checked })}
            />
          </label>

          <div className="pt-gutter-md border-t border-outline-variant/30 flex flex-col gap-gutter-sm">
            <span className="font-body text-label-md text-on-surface-variant">
              Optional Gmail category tabs
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
              {(['Primary', 'Updates', 'Social', 'Promotions'] as GmailCategory[]).map((cat) => (
                <label
                  key={cat}
                  className="p-gutter-md rounded-lg bg-surface-container/65 hover:bg-surface-container flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="font-body text-body-md text-on-surface">{cat}</span>
                  <CustomCheckbox
                    checked={settings.categories[cat]}
                    onChange={() => toggleCategory(cat)}
                  />
                </label>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Privacy & Security */}
        <section
          aria-labelledby="sec-privacy"
          className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <h2
                id="sec-privacy"
                className="font-headline text-headline-md text-on-surface flex items-center gap-gutter-sm"
              >
                <AppIcon icon={Shield} size="nav" className="text-primary" />
                <span>Privacy &amp; security</span>
              </h2>
              <AnimatedTooltip
                title="Private OAuth & Local Lock"
                description="dotV Mails uses read-only Gmail access and locks your session locally after your chosen inactivity window."
                buttonLabel="Privacy and OAuth details"
                align="left"
                placement="bottom"
              />
            </div>
            <button
              type="button"
              onClick={onLock}
              className="min-h-[36px] inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-md bg-surface-container text-on-surface font-body text-label-md hover:bg-surface-container-high transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
            >
              <AppIcon icon={Lock} size="inline" />
              <span>Lock now</span>
            </button>
          </div>

          <div className="flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div>
                <span className="font-body text-title-md text-on-surface block">
                  Auto-lock after inactivity
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Lock reading session automatically when idle
                </span>
              </div>
              <RadioSelector
                name="auto-lock-minutes"
                ariaLabel="Auto-lock after inactivity"
                value={settings.autoLockMinutes}
                options={AUTOLOCK_OPTIONS}
                onChange={(minutes) => onUpdateSettings({ autoLockMinutes: minutes })}
              />
            </div>

            <label className="flex items-center justify-between gap-gutter-md p-gutter-md rounded-lg bg-surface-container/65 hover:bg-surface-container transition-colors cursor-pointer">
              <div>
                <span className="font-body text-title-md text-on-surface block">
                  Remember me session
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Keep encrypted session token across restarts
                </span>
              </div>
              <AnimatedSwitch
                checked={settings.rememberSession}
                onChange={(checked) => onUpdateSettings({ rememberSession: checked })}
              />
            </label>
          </div>
        </section>

        {/* 5. Keyboard Shortcuts */}
        <section
          aria-labelledby="sec-shortcuts"
          className="p-gutter-xl rounded-xl bg-surface/85 flex flex-col gap-gutter-md"
        >
          <h2 id="sec-shortcuts" className="font-headline text-headline-md text-on-surface">
            Keyboard shortcuts
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-gutter-sm">
            {SHORTCUTS.map((sc) => (
              <div
                key={sc.key}
                className="p-gutter-md rounded-lg bg-surface-container/65 flex items-center justify-between"
              >
                <span className="font-body text-body-md text-on-surface-variant">
                  {sc.label}
                </span>
                <kbd className="px-gutter-sm py-0.5 rounded-sm bg-surface-container-highest/80 font-mono text-mono-sm text-primary">
                  {sc.key}
                </kbd>
              </div>
            ))}
          </div>
        </section>

        {/* 6. About */}
        <section aria-label="About dotV Mails">
          <AnimatedBrandCard version="Release 1.4.2" />
        </section>
      </div>
    </main>
  );
}
