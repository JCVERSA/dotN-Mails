/*
 * From Uiverse.io by ayman-ashine - https://uiverse.io/ayman-ashine/curvy-starfish-3
 * MIT License — Copyright (c) ayman-ashine
 */

import { useEffect, useId, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { HelpCircle } from 'lucide-react';
import { AppIcon } from '../AppIcon';

interface AnimatedTooltipProps {
  title: string;
  description: string;
  buttonLabel?: string;
  icon?: LucideIcon;
  align?: 'left' | 'right' | 'center';
  placement?: 'top' | 'bottom';
  compact?: boolean;
  className?: string;
}

export function AnimatedTooltip({
  title,
  description,
  buttonLabel = 'Quick tips',
  icon = HelpCircle,
  align = 'right',
  placement = 'bottom',
  compact = false,
  className = '',
}: AnimatedTooltipProps) {
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!pinnedOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setPinnedOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinnedOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pinnedOpen]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'right-0';

  const placementClass =
    placement === 'top'
      ? 'bottom-full mb-2.5 origin-bottom'
      : 'top-full mt-2.5 origin-top';

  const hiddenShiftClass =
    placement === 'top'
      ? 'opacity-0 translate-y-2 skew-y-3 pointer-events-none'
      : 'opacity-0 -translate-y-2 skew-y-3 pointer-events-none';

  return (
    <div
      ref={containerRef}
      className={`group/tip relative inline-flex items-center ${className}`}
    >
      <button
        type="button"
        aria-label={buttonLabel}
        aria-expanded={pinnedOpen}
        aria-describedby={tooltipId}
        onClick={() => setPinnedOpen((v) => !v)}
        className={`inline-flex items-center justify-center ${
          compact ? 'w-8 h-8 rounded-md' : 'w-9 h-9 rounded-md'
        } bg-surface-container/75 text-on-surface-variant hover:text-primary hover:bg-surface-container-high active:scale-95 transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer shrink-0`}
      >
        <AppIcon icon={icon} size={compact ? 16 : 17} />
      </button>

      <div
        id={tooltipId}
        role="tooltip"
        className={`absolute ${alignClass} ${placementClass} z-40 w-64 rounded-lg p-3 bg-surface-container border border-outline-variant/35 shadow-lg shadow-shadow/45 transition-all duration-200 ease-out motion-reduce:transition-none ${
          pinnedOpen
            ? 'opacity-100 translate-y-0 skew-y-0 pointer-events-auto'
            : `${hiddenShiftClass} group-hover/tip:opacity-100 group-hover/tip:translate-y-0 group-hover/tip:skew-y-0 group-focus-within/tip:opacity-100 group-focus-within/tip:translate-y-0 group-focus-within/tip:skew-y-0`
        }`}
      >
        <div className="flex flex-col gap-1 text-left">
          <span className="font-body text-label-md font-semibold text-primary">
            {title}
          </span>
          <p className="font-body text-body-sm text-on-surface-variant leading-relaxed">
            {description}
          </p>
        </div>
      </div>
    </div>
  );
}
