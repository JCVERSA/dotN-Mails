import { useId } from 'react';

export type BrandLogoVariant = 'monogram' | 'compact' | 'app-icon' | 'primary';
export type BrandLogoTone = 'brand' | 'white' | 'black' | 'monochrome';

interface MonogramLogoProps {
  width?: number;
  height?: number;
  variant?: 'monogram' | 'compact' | 'app-icon';
  tone?: BrandLogoTone;
  className?: string;
}

/**
 * Custom architectural DvM interlocking monogram & application icon family.
 *
 * Geometry (96x56 base grid):
 * - Uppercase D (x: 5..32.5, y: 10..46): sculpted super-ellipse with an open bottom-left portal
 * - Lowercase v (x: 34.2..52.4, y: 20..46): tapered violet blades aligned at 16.3deg
 * - Uppercase M (x: 48.8..91.2, y: 10..46): splayed 16.3deg limbs sharing a parallel 4px diagonal
 *   negative-space channel with the lowercase v, plus a balanced 22.5deg envelope chevron
 */
export function MonogramLogo({
  width,
  height,
  variant = 'monogram',
  tone = 'brand',
  className = '',
}: MonogramLogoProps) {
  const uid = useId().replace(/:/g, '');
  const primaryGradId = `dvm-primary-${uid}`;
  const violetGradId = `dvm-violet-${uid}`;
  const tileGradId = `dvm-tile-${uid}`;
  const glowGradId = `dvm-glow-${uid}`;

  const isBrand = tone === 'brand';
  const isCompact =
    variant === 'compact' || (variant === 'monogram' && width !== undefined && width <= 24);

  const solidFill =
    tone === 'white'
      ? '#FFFFFF'
      : tone === 'black'
        ? '#000000'
        : 'currentColor';

  // Full sculpted geometry (open-portal D + parallel-channeled vM) vs compact small-size geometry
  const pathD = isCompact
    ? 'M5 10H19C28.5 10 32.5 15.5 32.5 28C32.5 40.5 28.5 46 19 46H5V10ZM11.4 16V40H18.4C24.2 40 26 36.4 26 28C26 19.6 24.2 16 18.4 16H11.4Z'
    : 'M5 10H19.5C29 10 32.5 15.5 32.5 28C32.5 40.5 29 46 19.5 46H14.5V40.4H19.2C24.8 40.4 26.6 36.8 26.6 28C26.6 19.2 24.8 15.6 19.2 15.6H11V46H5V10Z';

  const pathV = isCompact
    ? 'M34 20H40L43.3 36.6L46.6 20H52.6L45 46H41.6L34 20Z'
    : 'M34.2 20H39.7L43.3 38.2L46.9 20H52.4L44.8 46H41.8L34.2 20Z';

  const pathM = isCompact
    ? 'M49.2 46L59.5 10H64.4L70 25.4L75.6 10H80.5L90.8 46H84.4L77.6 21.8L70 38.4L62.4 21.8L55.6 46H49.2Z'
    : 'M48.8 46L59.3 10H63.8L70 25L76.2 10H80.7L91.2 46H85.2L77.75 20.5L70 38.6L62.25 20.5L54.8 46H48.8Z';

  if (variant === 'app-icon') {
    const size = width ?? height ?? 48;
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={className}
      >
        {isBrand && (
          <defs>
            <linearGradient id={tileGradId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#241A35" />
              <stop offset="55%" stopColor="#15111F" />
              <stop offset="100%" stopColor="#0B0912" />
            </linearGradient>
            <radialGradient id={glowGradId} cx="32" cy="18" r="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={primaryGradId} x1="5" y1="10" x2="91" y2="46" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F4F0FA" />
              <stop offset="100%" stopColor="#CFC6DF" />
            </linearGradient>
            <linearGradient id={violetGradId} x1="43.3" y1="20" x2="43.3" y2="46" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
        )}

        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="15"
          fill={isBrand ? `url(#${tileGradId})` : solidFill}
          fillOpacity={isBrand ? 1 : 0.12}
          stroke={isBrand ? '#30263D' : solidFill}
          strokeOpacity={isBrand ? 0.95 : 0.3}
          strokeWidth="1.5"
        />

        {isBrand && (
          <>
            <rect x="2" y="2" width="60" height="60" rx="14" fill={`url(#${glowGradId})`} />
            <path
              d="M16 2.25H48"
              stroke="#A78BFA"
              strokeOpacity="0.3"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Centered sculpted DvM mark */}
        <g transform="translate(7.5, 17.7) scale(0.51)">
          <path d={pathD} fill={isBrand ? `url(#${primaryGradId})` : solidFill} />
          <path
            d={pathV}
            fill={isBrand ? `url(#${violetGradId})` : solidFill}
            fillOpacity={isBrand ? 1 : 0.72}
          />
          <path d={pathM} fill={isBrand ? `url(#${primaryGradId})` : solidFill} />
        </g>
      </svg>
    );
  }

  const w = width ?? 30;
  const h = height ?? Math.round((w * 56) / 96);

  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 96 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {isBrand && !isCompact && (
        <defs>
          <linearGradient id={primaryGradId} x1="5" y1="10" x2="91" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--theme-on-surface, #F4F0FA)" />
            <stop offset="100%" stopColor="var(--theme-on-surface-variant, #C9C0D6)" />
          </linearGradient>
          <linearGradient id={violetGradId} x1="43.3" y1="20" x2="43.3" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--theme-primary, #A78BFA)" />
            <stop offset="100%" stopColor="var(--theme-accent-soft, #6D28D9)" />
          </linearGradient>
        </defs>
      )}

      <path
        d={pathD}
        fill={
          isBrand
            ? isCompact
              ? 'var(--theme-on-surface, #F4F0FA)'
              : `url(#${primaryGradId})`
            : solidFill
        }
      />
      <path
        d={pathV}
        fill={
          isBrand
            ? isCompact
              ? 'var(--theme-primary, #A78BFA)'
              : `url(#${violetGradId})`
            : solidFill
        }
        fillOpacity={isBrand ? 1 : 0.72}
      />
      <path
        d={pathM}
        fill={
          isBrand
            ? isCompact
              ? 'var(--theme-on-surface, #F4F0FA)'
              : `url(#${primaryGradId})`
            : solidFill
        }
      />
    </svg>
  );
}

interface BrandWordmarkProps {
  size?: 'sm' | 'md' | 'lg';
  tone?: BrandLogoTone;
  className?: string;
}

export function BrandWordmark({
  size = 'md',
  tone = 'brand',
  className = '',
}: BrandWordmarkProps) {
  const sizeClasses =
    size === 'lg'
      ? 'text-[34px] leading-[40px]'
      : size === 'sm'
        ? 'text-[17px] leading-[22px]'
        : 'text-[26px] leading-[32px]';

  const baseColor =
    tone === 'white'
      ? 'text-white'
      : tone === 'black'
        ? 'text-black'
        : tone === 'monochrome'
          ? 'text-current'
          : 'text-on-surface';

  const dotColor =
    tone === 'brand' ? 'text-on-surface-variant font-semibold' : `${baseColor} opacity-80 font-semibold`;

  const vColor =
    tone === 'brand' ? 'text-primary font-bold' : `${baseColor} font-bold`;

  const mailsColor =
    tone === 'brand' ? 'text-on-surface font-semibold' : `${baseColor} font-semibold`;

  return (
    <span
      className={`inline-flex items-baseline font-headline select-none tracking-[-0.025em] ${sizeClasses} ${className}`}
    >
      <span className={dotColor}>dot</span>
      <span className={`${vColor} tracking-tight`}>V</span>
      <span className={`ml-[0.22em] tracking-[0.015em] ${mailsColor}`}>Mails</span>
    </span>
  );
}

interface BrandPrimaryLogoProps {
  layout?: 'stacked' | 'horizontal';
  size?: 'sm' | 'md' | 'lg';
  tone?: BrandLogoTone;
  className?: string;
}

export function BrandPrimaryLogo({
  layout = 'horizontal',
  size = 'md',
  tone = 'brand',
  className = '',
}: BrandPrimaryLogoProps) {
  if (layout === 'stacked') {
    const w = size === 'lg' ? 108 : size === 'sm' ? 76 : 96;
    const h = Math.round((w * 56) / 96);
    return (
      <div className={`inline-flex flex-col items-center gap-gutter-sm ${className}`}>
        <MonogramLogo variant="monogram" width={w} height={h} tone={tone} />
        <BrandWordmark size={size} tone={tone} />
      </div>
    );
  }

  const w = size === 'lg' ? 68 : size === 'sm' ? 48 : 58;
  const h = Math.round((w * 56) / 96);
  return (
    <div className={`inline-flex items-center gap-gutter-md ${className}`}>
      <MonogramLogo variant="monogram" width={w} height={h} tone={tone} />
      <BrandWordmark size={size} tone={tone} />
    </div>
  );
}
