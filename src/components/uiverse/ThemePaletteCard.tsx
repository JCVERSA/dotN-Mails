/*
 * From Uiverse.io by arshshaikh06 - https://uiverse.io/arshshaikh06/hard-cobra-69
 * MIT License, Copyright (c) https://codepen.io/arsh-shaikh/pen/ZELZwWq?editors=1100, arshshaikh06 (Arsh Shaikh)
 */

import { Check } from 'lucide-react';
import { ThemeId } from '../../types';

export interface PaletteColor {
  hex: string;
  label: string;
  textDark?: boolean;
}

export interface ThemePaletteDefinition {
  id: ThemeId;
  name: string;
  desc: string;
  isDefault?: boolean;
  colors: [PaletteColor, PaletteColor, PaletteColor, PaletteColor, PaletteColor];
}

interface ThemePaletteCardProps {
  palette: ThemePaletteDefinition;
  active: boolean;
  onSelect: (id: ThemeId) => void;
}

export function ThemePaletteCard({
  palette,
  active,
  onSelect,
}: ThemePaletteCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(palette.id)}
      aria-pressed={active}
      aria-label={`${palette.name} theme${palette.isDefault ? ' (Default)' : ''}${active ? ' — Active' : ''}`}
      className={`group/card w-full text-left rounded-xl overflow-hidden flex flex-col transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer ${
        active
          ? 'bg-surface-container ring-2 ring-accent/80 shadow-md shadow-shadow/30'
          : 'bg-surface-container/75 hover:bg-surface-container'
      }`}
    >
      {/* Five expandable color sections */}
      <div className="flex w-full h-24 overflow-hidden bg-surface-dim">
        {palette.colors.map((swatch) => (
          <div
            key={swatch.hex}
            style={{ backgroundColor: swatch.hex }}
            className={`group/strip relative flex-1 hover:flex-[2.4] flex flex-col items-center justify-center px-1 transition-[flex-grow] duration-300 ease-out motion-reduce:transition-none ${
              swatch.textDark ? 'text-surface-dim' : 'text-on-surface'
            }`}
          >
            <span className="font-mono text-[10px] font-semibold tracking-wide uppercase opacity-0 group-hover/strip:opacity-100 transition-opacity duration-200 select-none whitespace-nowrap">
              {swatch.hex}
            </span>
            <span className="font-body text-[10px] opacity-0 group-hover/strip:opacity-80 transition-opacity duration-200 select-none whitespace-nowrap">
              {swatch.label}
            </span>
          </div>
        ))}
      </div>

      {/* Palette Info Section */}
      <div className="p-gutter-md flex flex-col gap-2 bg-surface-container">
        <div className="flex items-center justify-between gap-2">
          <span className="font-body text-title-md text-on-surface truncate">
            {palette.name}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {palette.isDefault && (
              <span className="font-body text-label-sm text-outline">
                Default
              </span>
            )}
            {active && (
              <span className="inline-flex items-center gap-1 font-body text-label-sm text-primary font-medium">
                <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                <span>Active</span>
              </span>
            )}
          </div>
        </div>

        <p className="font-body text-body-sm text-on-surface-variant line-clamp-2">
          {palette.desc}
        </p>

        {/* Touch-friendly hex & accent summary (visible without hover) */}
        <div className="pt-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1" aria-hidden="true">
            {palette.colors.map((swatch) => (
              <span
                key={swatch.hex}
                className="w-3 h-3 rounded-[3px]"
                style={{ backgroundColor: swatch.hex }}
              />
            ))}
          </div>
          <span className="font-mono text-[11px] text-outline tabular-nums truncate">
            {palette.colors[2].hex} · {palette.colors[3].hex}
          </span>
        </div>
      </div>
    </button>
  );
}
