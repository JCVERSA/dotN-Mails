/*
 * From Uiverse.io by Nawsome - https://uiverse.io/Nawsome/blue-dragon-70
 * MIT License — Copyright (c) Nawsome (adapted to dotV Mails Midnight Purple theme)
 */

interface NineBoxesLoaderProps {
  label?: string;
  className?: string;
}

const BOX_DELAYS = [
  '0ms',
  '120ms',
  '240ms',
  '120ms',
  '240ms',
  '360ms',
  '240ms',
  '360ms',
  '480ms',
];

export function NineBoxesLoader({
  label = 'Initializing dotV Mails',
  className = '',
}: NineBoxesLoaderProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={`inline-flex items-center justify-center p-2 [perspective:220px] ${className}`}
    >
      <div className="dvm-nine-grid grid grid-cols-3 gap-1.5" aria-hidden="true">
        {BOX_DELAYS.map((delay, index) => (
          <span
            key={index}
            style={{ animationDelay: delay }}
            className={`dvm-nine-box block w-3.5 h-3.5 rounded-[3px] border border-accent/40 shadow-sm shadow-shadow/30 ${
              index === 4
                ? 'bg-primary'
                : index % 2 === 0
                  ? 'bg-primary-container'
                  : 'bg-secondary-container'
            }`}
          />
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
