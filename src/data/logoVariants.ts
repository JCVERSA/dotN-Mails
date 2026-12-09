import originalVioletSvg from '../assets/logos/01-original-violet.svg';
import electricPurpleSvg from '../assets/logos/02-electric-purple.svg';
import lavenderSilverSvg from '../assets/logos/03-lavender-silver.svg';
import neonOrchidSvg from '../assets/logos/04-neon-orchid.svg';
import { LogoVariantId } from '../types';

export interface LogoVariantDefinition {
  id: LogoVariantId;
  name: string;
  description: string;
  src: string;
  accentHex: string;
  isDefault?: boolean;
}

export const DEFAULT_LOGO_VARIANT_ID: LogoVariantId = 'original-violet';

export const LOGO_VARIANTS: readonly LogoVariantDefinition[] = [
  {
    id: 'original-violet',
    name: 'Original Violet',
    description: 'Signature six-tile Midnight Purple mark',
    src: originalVioletSvg,
    accentHex: '#A879FF',
    isDefault: true,
  },
  {
    id: 'electric-purple',
    name: 'Electric Purple',
    description: 'Crisp faceted planes in vivid purple',
    src: electricPurpleSvg,
    accentHex: '#B45CFF',
  },
  {
    id: 'lavender-silver',
    name: 'Lavender Silver',
    description: 'Cool silver highlights on muted lavender',
    src: lavenderSilverSvg,
    accentHex: '#C4B5FD',
  },
  {
    id: 'neon-orchid',
    name: 'Neon Orchid',
    description: 'High-contrast orchid tones for dark surfaces',
    src: neonOrchidSvg,
    accentHex: '#E879F9',
  },
] as const;

export function isLogoVariantId(value: unknown): value is LogoVariantId {
  return (
    typeof value === 'string' &&
    LOGO_VARIANTS.some((variant) => variant.id === value)
  );
}

export function getLogoVariant(id?: LogoVariantId | string | null): LogoVariantDefinition {
  return (
    LOGO_VARIANTS.find((variant) => variant.id === id) ??
    LOGO_VARIANTS[0]
  );
}
