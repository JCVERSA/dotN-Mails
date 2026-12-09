/*
 * From Uiverse.io by gharsh11032000 - https://uiverse.io/gharsh11032000/selfish-owl-57
 * MIT License — Copyright (c) gharsh11032000 (Harsh Gupta)
 */

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Account } from '../../types';

interface Account3DCardProps {
  account: Account;
  unreadCount: number;
  children: ReactNode;
  actions?: ReactNode;
}

export function Account3DCard({
  account,
  unreadCount,
  children,
  actions,
}: Account3DCardProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <article
      className={`group/acct3d [perspective:1000px] p-gutter-lg rounded-xl bg-surface/85 hover:bg-surface transition-all duration-200 ease-out hover:shadow-md hover:shadow-shadow/30 ${
        account.error
          ? 'ring-1 ring-error/50'
          : ''
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
        {/* Left: 3D Hover / Tap Avatar Tile + Always-visible Account Details */}
        <div className="flex items-start sm:items-center gap-gutter-md min-w-0">
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-pressed={revealed}
            aria-label={`Inspect ${account.name} (${account.status}, ${unreadCount} unread)`}
            className="group/tile relative w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden shrink-0 bg-gradient-to-br from-surface-container/85 to-surface-container-lowest [transform-style:preserve-3d] transition-transform duration-200 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer"
          >
            {/* Front face: Account initial avatar (scales away on hover/tap) */}
            <span
              className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                revealed
                  ? 'scale-0 opacity-0'
                  : 'scale-100 opacity-100 group-hover/tile:scale-0 group-hover/tile:opacity-0 group-hover/acct3d:scale-0 group-hover/acct3d:opacity-0 group-focus-visible/tile:scale-0 group-focus-visible/tile:opacity-0'
              }`}
            >
              <span
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full ${account.color} text-surface-dim font-headline font-semibold text-title-lg flex items-center justify-center shadow-sm`}
              >
                {account.initial}
              </span>
            </span>

            {/* 3D Rotated Back Face: Quick Account Status & Unread Snapshot */}
            <span
              style={{ transformOrigin: 'bottom' }}
              className={`absolute inset-0 p-1.5 flex flex-col items-center justify-center text-center bg-gradient-to-br from-secondary-container to-surface-container-highest transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                revealed
                  ? '[transform:rotateX(0deg)] opacity-100'
                  : '[transform:rotateX(-90deg)] opacity-0 group-hover/tile:[transform:rotateX(0deg)] group-hover/tile:opacity-100 group-hover/acct3d:[transform:rotateX(0deg)] group-hover/acct3d:opacity-100 group-focus-visible/tile:[transform:rotateX(0deg)] group-focus-visible/tile:opacity-100'
              }`}
            >
              <span className="font-mono text-[12px] font-semibold text-primary leading-none tabular-nums">
                {unreadCount}
              </span>
              <span className="font-body text-[10px] text-on-surface-variant mt-0.5 leading-tight">
                Unread
              </span>
              <span
                className={`font-body text-[10px] mt-0.5 truncate max-w-full ${
                  account.error ? 'text-error' : 'text-success'
                }`}
              >
                {account.error ? 'Expired' : 'Connected'}
              </span>
            </span>
          </button>

          {/* Always-visible identity, inline editor, and email */}
          <div className="min-w-0 flex-1">{children}</div>
        </div>

        {/* Right: Color swatches and account actions */}
        {actions && (
          <div className="flex items-center gap-gutter-md flex-wrap shrink-0">
            {actions}
          </div>
        )}
      </div>
    </article>
  );
}
