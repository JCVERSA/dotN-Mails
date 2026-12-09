/*
 * From Uiverse.io by Donewenfu - https://uiverse.io/Donewenfu/massive-badger-47
 * MIT License, Copyright (c) Donewenfu
 */

interface ThreeBarLoaderProps {
  label?: string;
  className?: string;
  size?: 'sm' | 'md';
}

export function ThreeBarLoader({
  label = 'Loading content',
  className = '',
  size = 'md',
}: ThreeBarLoaderProps) {
  const barSizeClass = size === 'sm' ? 'w-1 h-3.5' : 'w-1.5 h-5';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`inline-flex items-center justify-center gap-1.5 ${className}`}
    >
      <span
        aria-hidden="true"
        style={{ animationDelay: '0s' }}
        className={`dvm-three-bar-item ${barSizeClass} rounded-full bg-primary`}
      />
      <span
        aria-hidden="true"
        style={{ animationDelay: '0.16s' }}
        className={`dvm-three-bar-item ${barSizeClass} rounded-full bg-primary-container`}
      />
      <span
        aria-hidden="true"
        style={{ animationDelay: '0.32s' }}
        className={`dvm-three-bar-item ${barSizeClass} rounded-full bg-primary`}
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}
