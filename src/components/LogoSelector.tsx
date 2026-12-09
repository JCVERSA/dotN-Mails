import { useRef } from 'react';
import { Check } from 'lucide-react';
import { LOGO_VARIANTS } from '../data/logoVariants';
import { LogoVariantId } from '../types';
import { BrandLogo } from './BrandLogo';

interface LogoSelectorProps {
  value: LogoVariantId;
  onChange: (variant: LogoVariantId) => void;
}

export function LogoSelector({ value, onChange }: LogoSelectorProps) {
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    const count = LOGO_VARIANTS.length;
    let nextIndex: number | null = null;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (index + 1) % count;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (index - 1 + count) % count;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = count - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const target = LOGO_VARIANTS[nextIndex];
      onChange(target.id);
      optionRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label="Brand identity logo"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md"
    >
      {LOGO_VARIANTS.map((variant, index) => {
        const active = value === variant.id;
        return (
          <button
            key={variant.id}
            ref={(el) => {
              optionRefs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            aria-label={`${variant.name}${variant.isDefault ? ' (Default)' : ''}${active ? ' — Active' : ''}`}
            onClick={() => onChange(variant.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`group/logo w-full text-left rounded-xl overflow-hidden flex flex-col transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer motion-reduce:transition-none ${
              active
                ? 'bg-surface-container ring-2 ring-accent/80 shadow-md shadow-shadow/30'
                : 'bg-surface-container/75 hover:bg-surface-container'
            }`}
          >
            {/* Preview Stage */}
            <div className="relative w-full h-24 px-gutter-md flex items-center justify-center bg-surface-dim overflow-hidden">
              <div
                aria-hidden="true"
                style={{
                  background: `radial-gradient(circle at center, ${variant.accentHex}24 0%, transparent 70%)`,
                }}
                className={`absolute inset-0 transition-opacity duration-200 motion-reduce:transition-none ${
                  active ? 'opacity-100' : 'opacity-40 group-hover/logo:opacity-90'
                }`}
              />
              <div className="relative z-10 flex items-center justify-center transition-transform duration-200 ease-out group-hover/logo:scale-105 group-focus-visible/logo:scale-105 motion-reduce:transition-none motion-reduce:transform-none">
                <BrandLogo variant={variant.id} width={104} height={50} decorative />
              </div>
            </div>

            {/* Metadata & Active State */}
            <div className="p-gutter-md flex-1 flex flex-col justify-between gap-2 bg-surface-container">
              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-title-md text-on-surface truncate">
                  {variant.name}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {active && (
                    <span className="inline-flex items-center gap-1 font-body text-label-sm text-primary font-medium">
                      <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                      <span>Active</span>
                    </span>
                  )}
                </div>
              </div>

              <p className="font-body text-body-sm text-on-surface-variant line-clamp-2">
                {variant.description}
              </p>

              <div className="pt-1 flex items-center justify-between gap-2">
                <span
                  aria-hidden="true"
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] text-outline tabular-nums"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: variant.accentHex }}
                  />
                  {variant.accentHex}
                </span>
                {variant.isDefault && (
                  <span className="font-body text-[11px] text-outline">
                    Default
                  </span>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
