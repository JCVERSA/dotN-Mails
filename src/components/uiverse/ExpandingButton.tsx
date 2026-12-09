/*
 * From Uiverse.io by Gaurav-WebDev - https://uiverse.io/Gaurav-WebDev/tall-mayfly-60
 * MIT License, Copyright (c) Gaurav-WebDev (Gaurav Sharma)
 */

import type { ReactNode } from 'react';

interface ExpandingButtonProps {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function ExpandingButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  ariaLabel,
  className = '',
}: ExpandingButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`group relative overflow-hidden inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 rounded-md bg-primary/14 text-primary font-body font-medium text-label-lg hover:text-on-primary focus-visible:text-on-primary active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-colors duration-200 ease-out disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap motion-reduce:transition-none ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-primary scale-x-0 origin-center group-hover:scale-x-100 group-focus-visible:scale-x-100 transition-transform duration-200 ease-out motion-reduce:transition-none"
      />
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  );
}
