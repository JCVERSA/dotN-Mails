/*
 * From Uiverse.io by Novaxlo - https://uiverse.io/Novaxlo/rotten-lionfish-4
 * MIT License — Copyright (c) Novaxlo (adapted to dotV Mails Midnight Purple theme)
 */

interface EarthLoaderProps {
  statusText?: string;
  size?: 'sm' | 'md';
  className?: string;
}

function ContinentShapes() {
  return (
    <svg
      viewBox="0 0 120 64"
      className="w-1/2 h-full shrink-0"
      fill="none"
      aria-hidden="true"
    >
      {/* Four stylized continent silhouettes in Midnight Purple lavender */}
      <path
        d="M8 14C15 10 25 12 28 19C30 25 23 30 25 36C27 42 20 49 14 45C9 41 6 24 8 14Z"
        fill="var(--theme-accent, #8B5CF6)"
        fillOpacity="0.82"
      />
      <path
        d="M42 10C51 7 63 11 66 18C68 23 59 27 54 25C49 23 40 16 42 10Z"
        fill="var(--theme-primary, #A78BFA)"
        fillOpacity="0.68"
      />
      <path
        d="M58 31C67 28 79 30 82 39C85 47 75 56 66 53C58 50 53 36 58 31Z"
        fill="var(--theme-accent-soft, #6D28D9)"
        fillOpacity="0.85"
      />
      <path
        d="M91 16C99 13 110 18 112 27C113 35 105 42 98 40C91 38 87 21 91 16Z"
        fill="var(--theme-primary, #A78BFA)"
        fillOpacity="0.62"
      />
    </svg>
  );
}

export function EarthLoader({
  statusText = 'Connecting to Google...',
  size = 'md',
  className = '',
}: EarthLoaderProps) {
  const globeSize = size === 'sm' ? 'w-14 h-14' : 'w-16 h-16';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-gutter-sm text-center ${className}`}
    >
      <div
        aria-hidden="true"
        className={`relative ${globeSize} rounded-full overflow-hidden border border-accent/45 bg-gradient-to-br from-surface-container-highest via-surface-container to-surface-dim shadow-[inset_-10px_-10px_18px_rgba(5,4,8,0.7),inset_6px_6px_14px_rgba(167,139,250,0.18),0_0_18px_rgba(139,92,246,0.18)]`}
      >
        {/* Scrolling continent track for continuous globe rotation */}
        <div className="dvm-earth-continents flex w-[200%] h-full">
          <ContinentShapes />
          <ContinentShapes />
        </div>

        {/* Spherical specular highlight & shadow overlay */}
        <div className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_28%,rgba(244,240,250,0.2),transparent_48%,rgba(11,9,18,0.76)_92%)]" />
      </div>

      <span className="font-body text-body-sm font-medium text-on-surface-variant">
        {statusText}
      </span>
    </div>
  );
}
