/*
 * From Uiverse.io by Smit-Prajapati - https://uiverse.io/Smit-Prajapati/spicy-rat-83
 * MIT License — Copyright (c) Smit-Prajapati
 */

import { useState } from 'react';
import { getLogoVariant } from '../../data/logoVariants';
import { BrandLogo, useLogoVariant } from '../BrandLogo';
import { BrandWordmark } from '../MonogramLogo';

interface AnimatedBrandCardProps {
  version?: string;
}

export function AnimatedBrandCard({ version = 'Release 1.4.2' }: AnimatedBrandCardProps) {
  const [activated, setActivated] = useState(false);
  const activeVariantId = useLogoVariant();
  const activeLogo = getLogoVariant(activeVariantId);

  return (
    <div
      role="button"
      tabIndex={0}
      data-active={activated ? 'true' : 'false'}
      aria-pressed={activated}
      aria-label="dotV Mails — Private Gmail Reader"
      onClick={() => setActivated((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setActivated((v) => !v);
        }
      }}
      className={`dvm-brand-card group relative overflow-hidden rounded-2xl bg-gradient-to-br from-surface-container-lowest via-surface/95 to-surface-container/70 px-6 py-5 md:px-7 md:py-6 transition-all duration-200 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer ${
        activated
          ? 'ring-1 ring-accent/45 shadow-xl shadow-shadow/45'
          : 'hover:bg-surface/95 hover:shadow-lg hover:shadow-shadow/30'
      }`}
    >
      {/* Unified ambient emblem aura fused directly into the card surface */}
      <div
        aria-hidden="true"
        style={{
          background: `radial-gradient(280px 160px at 56px 50%, ${activeLogo.accentHex}${activated ? '2e' : '1d'}, transparent 72%)`,
        }}
        className="pointer-events-none absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none"
      />

      {/* Animated diagonal light trail */}
      <div
        aria-hidden="true"
        className="dvm-brand-trail pointer-events-none absolute -top-12 left-0 w-24 h-[220%] bg-gradient-to-r from-transparent via-primary/12 to-transparent -translate-x-[140%] rotate-[22deg]"
      />

      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        {/* Fused Emblem + Wordmark Lockup (no nested box) */}
        <div className="flex items-center gap-5 min-w-0">
          <BrandLogo
            width={76}
            height={38}
            className={`shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none ${
              activated
                ? 'scale-105'
                : 'group-hover:scale-105 group-focus-visible:scale-105'
            }`}
          />

          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h2 className="leading-tight">
                <BrandWordmark size="md" />
              </h2>
              <span
                className={`font-body text-label-md font-medium transition-colors duration-200 ${
                  activated
                    ? 'text-primary'
                    : 'text-primary/80 group-hover:text-primary'
                }`}
              >
                Private Gmail reader
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant text-pretty max-w-lg">
              Lightweight, zero-bloat multi-account inbox built for speed and verification codes.
            </p>
          </div>
        </div>

        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 sm:pl-4">
          <span className="font-mono text-mono-sm text-on-surface-variant/85 tabular-nums">
            {version}
          </span>
          <span
            className={`font-body text-label-sm transition-colors duration-200 ${
              activated ? 'text-primary' : 'text-outline group-hover:text-on-surface-variant'
            }`}
          >
            {activeLogo.name}
          </span>
        </div>
      </div>
    </div>
  );
}
