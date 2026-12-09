/*
 * From Uiverse.io by gharsh11032000 - https://uiverse.io/gharsh11032000/tiny-falcon-15
 * MIT License — Copyright (c) gharsh11032000 (Harsh Gupta)
 */

import { InboxDensity } from '../../types';

interface DensityNumberTabsProps {
  value: InboxDensity;
  onChange: (density: InboxDensity) => void;
  className?: string;
}

const DENSITY_ITEMS: Array<{
  value: InboxDensity;
  num: string;
  label: string;
}> = [
  { value: 'compact', num: '1', label: 'Compact' },
  { value: 'comfortable', num: '2', label: 'Comfortable' },
  { value: 'spacious', num: '3', label: 'Spacious' },
];

export function DensityNumberTabs({
  value,
  onChange,
  className = '',
}: DensityNumberTabsProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Message-list density"
      className={`inline-flex flex-wrap items-start gap-3 ${className}`}
    >
      {DENSITY_ITEMS.map((item) => {
        const selected = item.value === value;
        return (
          <label
            key={item.value}
            className="group/ntab relative flex flex-col items-center gap-1.5 cursor-pointer select-none"
          >
            <input
              type="radio"
              name="message-list-density"
              value={item.value}
              checked={selected}
              onChange={() => onChange(item.value)}
              className="sr-only peer"
            />
            <span
              className={`w-10 h-10 rounded-lg flex items-center justify-center font-mono text-title-md tabular-nums transition-all duration-150 ease-out peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary motion-reduce:transition-none ${
                selected
                  ? 'bg-secondary-container ring-1 ring-accent/55 text-primary shadow-sm shadow-shadow/20 font-semibold'
                  : 'bg-surface-container/75 text-on-surface-variant group-hover/ntab:bg-surface-container-high group-hover/ntab:text-on-surface'
              }`}
            >
              {item.num}
            </span>
            <span
              className={`font-body text-label-sm transition-colors duration-150 ${
                selected ? 'text-primary font-medium' : 'text-outline group-hover/ntab:text-on-surface-variant'
              }`}
            >
              {item.label}
            </span>
            {/* Small active indicator bar below selected option */}
            <span
              aria-hidden="true"
              className={`h-0.5 rounded-full bg-accent transition-all duration-150 ${
                selected ? 'w-6 opacity-100' : 'w-0 opacity-0'
              }`}
            />
          </label>
        );
      })}
    </div>
  );
}
