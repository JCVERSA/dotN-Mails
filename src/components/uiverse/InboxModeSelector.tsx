/*
 * From Uiverse.io by devsebastian44 - https://uiverse.io/devsebastian44/orange-badger-71
 * MIT License — Copyright (c) devsebastian44 (Sebastian Zhunaula)
 */

export type InboxDisplayMode = 'all-accounts' | 'selected-account' | 'unread';

interface InboxModeSelectorProps {
  value: InboxDisplayMode;
  onChange: (mode: InboxDisplayMode) => void;
  selectedAccountLabel?: string;
  unreadCount?: number;
  compact?: boolean;
  className?: string;
}

const MODE_ORDER: InboxDisplayMode[] = ['all-accounts', 'selected-account', 'unread'];

export function InboxModeSelector({
  value,
  onChange,
  selectedAccountLabel,
  unreadCount,
  compact = false,
  className = '',
}: InboxModeSelectorProps) {
  const activeIndex = Math.max(0, MODE_ORDER.indexOf(value));

  const options: Array<{ id: InboxDisplayMode; label: string }> = [
    { id: 'all-accounts', label: 'All accounts' },
    {
      id: 'selected-account',
      label: selectedAccountLabel ? selectedAccountLabel : 'Selected account',
    },
    {
      id: 'unread',
      label: typeof unreadCount === 'number' ? `Unread (${unreadCount})` : 'Unread',
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Inbox display mode"
      className={`relative grid grid-cols-3 ${
        compact ? 'p-0.5 rounded-md' : 'p-1 rounded-lg'
      } bg-surface-container/75 ${className}`}
    >
      {/* Animated sliding selection indicator */}
      <div
        aria-hidden="true"
        style={{ transform: `translateX(${activeIndex * 100}%)` }}
        className={`pointer-events-none absolute ${
          compact
            ? 'top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded'
            : 'top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-md'
        } bg-secondary-container/95 shadow-sm shadow-shadow/20 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none`}
      />

      {options.map((opt) => {
        const selected = opt.id === value;
        return (
          <label
            key={opt.id}
            className="relative z-10 flex items-center justify-center cursor-pointer select-none min-w-0"
          >
            <input
              type="radio"
              name="inbox-display-mode"
              value={opt.id}
              checked={selected}
              onChange={() => onChange(opt.id)}
              className="sr-only peer"
            />
            <span
              className={`w-full ${
                compact
                  ? 'px-1.5 py-1 rounded text-label-sm'
                  : 'px-2 py-1.5 rounded-md text-label-md'
              } text-center font-body tabular-nums truncate transition-colors duration-150 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-primary ${
                selected
                  ? 'text-on-secondary-container font-semibold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {opt.label}
            </span>
          </label>
        );
      })}
    </div>
  );
}
