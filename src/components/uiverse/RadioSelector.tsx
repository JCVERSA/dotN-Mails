/*
 * From Uiverse.io by Pradeepsaranbishnoi - https://uiverse.io/Pradeepsaranbishnoi/slimy-warthog-37
 * MIT License, Copyright (c) Pradeepsaranbishnoi (Pradeep Saran)
 */

export interface RadioOption<T extends string | number> {
  value: T;
  label: string;
}

interface RadioSelectorProps<T extends string | number> {
  name: string;
  value: T;
  options: readonly RadioOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function RadioSelector<T extends string | number>({
  name,
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
}: RadioSelectorProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-surface-container/75 ${className}`}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={String(option.value)}
            className="relative inline-flex items-center cursor-pointer select-none"
          >
            <input
              type="radio"
              name={name}
              value={String(option.value)}
              checked={selected}
              onChange={() => onChange(option.value)}
              className="sr-only peer"
            />
            <span
              className={`px-3 py-1.5 rounded-md font-body text-label-md whitespace-nowrap transition-colors duration-150 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-primary ${
                selected
                  ? 'bg-secondary-container/95 text-on-secondary-container font-medium shadow-sm shadow-shadow/20'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/60'
              }`}
            >
              {option.label}
            </span>
          </label>
        );
      })}
    </div>
  );
}
