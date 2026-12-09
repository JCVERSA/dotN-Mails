import type { ReactNode } from 'react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { MoreHorizontal } from 'lucide-react';
import { AppIcon } from './AppIcon';

export type DropdownMenuEntry =
  | {
      id: string;
      type?: 'item';
      label: string;
      icon: LucideIcon;
      onSelect: () => void;
      disabled?: boolean;
      destructive?: boolean;
      shortcut?: string;
    }
  | {
      id: string;
      type: 'separator';
    };

interface DropdownMenuProps {
  items: DropdownMenuEntry[];
  triggerLabel: string;
  align?: 'left' | 'right';
  triggerIcon?: LucideIcon;
  triggerSize?: number;
  triggerClassName?: string;
  triggerContent?: ReactNode;
  stopPropagation?: boolean;
}

export function DropdownMenu({
  items,
  triggerLabel,
  align = 'right',
  triggerIcon = MoreHorizontal,
  triggerSize = 18,
  triggerClassName = '',
  triggerContent,
  stopPropagation = false,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; origin: 'top' | 'bottom' }>({
    top: 0,
    left: 0,
    origin: 'top',
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusFirstRef = useRef(false);
  const menuId = useId();
  const triggerId = useId();

  // Manage smooth entrance and exit animation lifecycle
  useEffect(() => {
    if (open) {
      setMounted(true);
      const raf = window.requestAnimationFrame(() => {
        setVisible(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open]);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    const menuEl = menuRef.current;
    if (!triggerEl || !menuEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const menuRect = menuEl.getBoundingClientRect();
    const margin = 8;
    const gap = 6;

    const spaceBelow = window.innerHeight - triggerRect.bottom - margin;
    const spaceAbove = triggerRect.top - margin;
    const flipUp = spaceBelow < menuRect.height && spaceAbove > spaceBelow;

    const top = flipUp
      ? Math.max(margin, triggerRect.top - menuRect.height - gap)
      : Math.min(window.innerHeight - menuRect.height - margin, triggerRect.bottom + gap);

    let left =
      align === 'right' ? triggerRect.right - menuRect.width : triggerRect.left;

    left = Math.max(margin, Math.min(left, window.innerWidth - menuRect.width - margin));

    setCoords({
      top: Math.round(top),
      left: Math.round(left),
      origin: flipUp ? 'bottom' : 'top',
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!mounted) return;
    updatePosition();
    if (pendingFocusFirstRef.current) {
      pendingFocusFirstRef.current = false;
      const firstEnabled = items.findIndex(
        (entry) => entry.type !== 'separator' && !entry.disabled
      );
      if (firstEnabled !== -1) {
        itemRefs.current[firstEnabled]?.focus();
      }
    }
  }, [mounted, items, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleViewportChange = () => {
      setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open]);

  const enabledIndices = items
    .map((entry, idx) => (entry.type !== 'separator' && !entry.disabled ? idx : -1))
    .filter((idx) => idx !== -1);

  const focusItemByOrder = (orderIndex: number) => {
    const targetIdx = enabledIndices[orderIndex];
    if (targetIdx !== undefined) {
      itemRefs.current[targetIdx]?.focus();
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!enabledIndices.length) return;
    const activeEl = document.activeElement;
    const currentItemIdx = itemRefs.current.findIndex((el) => el === activeEl);
    const currentOrder = enabledIndices.indexOf(currentItemIdx);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextOrder = currentOrder < 0 ? 0 : (currentOrder + 1) % enabledIndices.length;
      focusItemByOrder(nextOrder);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevOrder =
        currentOrder <= 0 ? enabledIndices.length - 1 : currentOrder - 1;
      focusItemByOrder(prevOrder);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusItemByOrder(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusItemByOrder(enabledIndices.length - 1);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (stopPropagation) e.stopPropagation();
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            pendingFocusFirstRef.current = true;
            setOpen(true);
          }
        }}
        className={`inline-flex shrink-0 items-center justify-center rounded transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary cursor-pointer ${triggerClassName}`}
      >
        {triggerContent ?? <AppIcon icon={triggerIcon} size={triggerSize} />}
      </button>

      {mounted &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-labelledby={triggerId}
            onKeyDown={handleMenuKeyDown}
            onClick={(e) => {
              if (stopPropagation) e.stopPropagation();
            }}
            style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
            className={`fixed z-50 min-w-[208px] max-w-[264px] rounded-lg p-1.5 flex flex-col gap-0.5 bg-gradient-to-b from-surface-container to-surface border border-outline-variant/35 shadow-xl shadow-shadow/55 transition-all duration-150 ease-out ${
              coords.origin === 'bottom' ? 'origin-bottom' : 'origin-top'
            } ${
              visible
                ? 'opacity-100 scale-100 translate-y-0'
                : coords.origin === 'bottom'
                  ? 'opacity-0 scale-95 translate-y-1 pointer-events-none'
                  : 'opacity-0 scale-95 -translate-y-1 pointer-events-none'
            }`}
          >
            {items.map((entry, idx) => {
              if (entry.type === 'separator') {
                return (
                  <div
                    key={entry.id}
                    role="separator"
                    className="my-1 h-px bg-outline-variant/35 mx-1"
                  />
                );
              }

              const isDestructive = Boolean(entry.destructive);
              const isDisabled = Boolean(entry.disabled);

              return (
                <button
                  key={entry.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  disabled={isDisabled}
                  onClick={(e) => {
                    if (stopPropagation) e.stopPropagation();
                    if (isDisabled) return;
                    setOpen(false);
                    entry.onSelect();
                  }}
                  className={`group w-full px-2.5 py-2 rounded-md flex items-center justify-between gap-2.5 text-left font-body text-label-md transition-all duration-150 focus-visible:outline-none ${
                    isDisabled
                      ? 'opacity-45 cursor-not-allowed text-outline'
                      : isDestructive
                        ? 'text-error hover:bg-error-container/80 hover:text-on-error-container focus-visible:bg-error-container/80 focus-visible:text-on-error-container cursor-pointer'
                        : 'text-on-surface-variant hover:bg-secondary-container hover:text-on-surface focus-visible:bg-secondary-container focus-visible:text-on-surface cursor-pointer'
                  }`}
                >
                  <span
                    className={`inline-flex items-center gap-2.5 min-w-0 transition-transform duration-150 ${
                      !isDisabled ? 'group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5' : ''
                    }`}
                  >
                    <AppIcon
                      icon={entry.icon}
                      size="inline"
                      className={`shrink-0 transition-colors duration-150 ${
                        isDisabled
                          ? 'text-outline'
                          : isDestructive
                            ? 'text-error group-hover:text-on-error-container'
                            : 'text-outline group-hover:text-primary group-focus-visible:text-primary'
                      }`}
                    />
                    <span className="truncate">{entry.label}</span>
                  </span>
                  {entry.shortcut && (
                    <kbd className="font-mono text-mono-sm text-outline/80 shrink-0">
                      {entry.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
