/*
 * From Uiverse.io by RaspberryBee - https://uiverse.io/RaspberryBee/calm-deer-81
 * MIT License, Copyright (c) RaspberryBee
 */

interface AnimatedSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

export function AnimatedSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: AnimatedSwitchProps) {
  return (
    <span className="relative inline-flex items-center shrink-0">
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <span
        aria-hidden="true"
        className={`w-12 h-6 rounded-full p-[3px] flex items-center border transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        } ${
          checked
            ? 'bg-primary-container border-accent/60'
            : 'bg-surface-container-high border-outline-variant'
        }`}
      >
        <span
          className={`w-[18px] h-[18px] rounded-full shadow-sm flex items-center justify-center transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            checked
              ? 'translate-x-6 rotate-0 bg-on-primary-container'
              : 'translate-x-0 -rotate-90 bg-on-surface-variant'
          }`}
        >
          <span
            className={`block rounded-full transition-all duration-150 ${
              checked
                ? 'w-2 h-1 border-b-2 border-l-2 border-primary-container -rotate-45 -translate-y-[0.5px]'
                : 'w-2 h-0.5 bg-surface-container-highest'
            }`}
          />
        </span>
      </span>
    </span>
  );
}
