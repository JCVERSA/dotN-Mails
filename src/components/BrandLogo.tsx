import { createContext, ReactNode, useContext } from 'react';
import { DEFAULT_LOGO_VARIANT_ID, getLogoVariant } from '../data/logoVariants';
import { LogoVariantId } from '../types';

const LogoContext = createContext<LogoVariantId>(DEFAULT_LOGO_VARIANT_ID);

interface LogoProviderProps {
  variant: LogoVariantId;
  children: ReactNode;
}

export function LogoProvider({ variant, children }: LogoProviderProps) {
  return (
    <LogoContext.Provider value={variant}>
      {children}
    </LogoContext.Provider>
  );
}

export function useLogoVariant(): LogoVariantId {
  return useContext(LogoContext);
}

interface BrandLogoProps {
  variant?: LogoVariantId;
  width?: number;
  height?: number;
  decorative?: boolean;
  alt?: string;
  className?: string;
}

export function BrandLogo({
  variant,
  width = 32,
  height = 16,
  decorative = true,
  alt,
  className = '',
}: BrandLogoProps) {
  const activeVariantId = useLogoVariant();
  const resolved = getLogoVariant(variant ?? activeVariantId);

  return (
    <img
      src={resolved.src}
      width={width}
      height={height}
      alt={decorative ? '' : (alt ?? `dotV Mails — ${resolved.name}`)}
      aria-hidden={decorative ? true : undefined}
      draggable={false}
      style={{ width: `${width}px`, height: `${height}px` }}
      className={`inline-block shrink-0 object-contain select-none ${className}`}
    />
  );
}
