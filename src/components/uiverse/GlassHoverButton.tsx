/*
 * From Uiverse.io by gagan-gv - https://uiverse.io/gagan-gv/stupid-parrot-100
 * MIT License, Copyright (c) gagan-gv (Gagan Chordia)
 */

import type { ReactNode } from 'react';

interface GlassHoverButtonProps {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  ariaExpanded?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function GlassHoverButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  ariaExpanded,
  ariaLabel,
  className = '',
}: GlassHoverButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-expanded={ariaExpanded}
      aria-label={ariaLabel}
      className={`group relative overflow-hidden inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-md bg-surface-container/80 text-on-surface font-body text-label-md hover:bg-surface-container active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap motion-reduce:transition-none ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-secondary-container/85 scale-0 opacity-0 group-hover:scale-[3.6] group-hover:opacity-100 group-focus-visible:scale-[3.6] group-focus-visible:opacity-100 transition-all duration-200 ease-out motion-reduce:transition-none"
      />
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </button>
  );
}
