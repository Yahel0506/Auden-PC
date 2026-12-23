import { SfCheck } from '@/components/icons/mobile';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { enterPopup, leavePopup, menuMotion } from './popup';

export type MenuPlacement = 'above-start' | 'above-end' | 'below-start' | 'below-end';

interface MenuProps {
  /** The element the menu opens from. */
  anchor: HTMLElement;
  placement?: MenuPlacement;
  onClose: () => void;
  label: string;
  /** At least as wide as the anchor (a pop-up button's menu). */
  matchWidth?: boolean;
  /** Extra classes for the panel. */
  panelClassName?: string;
  /**
   * An element the menu must stay clear of (the player pill): for the 'above-*' placements the menu's bottom
   * edge sits 8px above its top edge instead of at the anchor's bottom, so the bar stays visible.
   */
  clearOf?: HTMLElement | null;
  /** Where a right click landed: the menu opens there, and the anchor (the row) stays in sight. */
  at?: MenuPoint | null;
  children: ReactNode;
}

export interface MenuPoint {
  x: number;
  y: number;
}

/** IosMenuPopover keeps this far from the window's edges. */
const EDGE = 8;

function originFor(placement: MenuPlacement): string {
  if (placement === 'above-start') return 'bottom left';
  if (placement === 'above-end') return 'bottom right';
  if (placement === 'below-start') return 'top left';
  return 'top right';
}

/**
 * The app's menu (IosMenuPopover on the phone): a 256 px panel of glass over the button, or the pointer, that opened it,
 * growing from that corner.
 */
export function Menu({
  anchor,
  placement = 'below-end',
  onClose,
  label,
  matchWidth,
  panelClassName = '',
  clearOf,
  at,
  children,
}: MenuProps) {
  const [point] = useState(at ?? null);
  const originRect = useCallback(
    () => (point ? new DOMRect(point.x, point.y, 0, 0) : anchor.getBoundingClientRect()),
    [anchor, point],
  );
  const panel = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const origin = originFor(point ? 'below-start' : placement);

  const [position] = useState<React.CSSProperties>(() => {
    const rect = originRect();
    const pad = EDGE;
    const width = matchWidth ? { minWidth: rect.width } : {};
    // Above the cleared element (its top edge minus the gap) when given, else above the anchor itself.
    const aboveEdge = clearOf ? clearOf.getBoundingClientRect().top - pad : rect.bottom;
    if (placement === 'above-start') {
      const bottom = Math.max(pad, window.innerHeight - aboveEdge);
      return { left: Math.max(pad, rect.left), bottom, maxHeight: window.innerHeight - bottom - pad, ...width };
    }
    if (placement === 'above-end') {
      const bottom = Math.max(pad, window.innerHeight - aboveEdge);
      return { right: Math.max(pad, window.innerWidth - rect.right), bottom, maxHeight: window.innerHeight - bottom - pad, ...width };
    }
    // The layout effect below moves these up when the menu, once measured, would run past the bottom.
    const below = { top: Math.max(pad, rect.top), maxHeight: window.innerHeight - 2 * pad, ...width };
    if (point || placement === 'below-start') return { left: Math.max(pad, rect.left), ...below };
    return { right: Math.max(pad, window.innerWidth - rect.right), ...below };
  });

  const requestClose = useCallback(
    (refocus = false) => {
      onClose();
      if (refocus) anchor.focus();
    },
    [anchor, onClose],
  );

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    // Keep it whole inside the window: slide it up (and, at a pointer, left) by just what its real size needs.
    if (point || placement.startsWith('below')) {
      const top = Math.max(EDGE, Math.min(originRect().top, window.innerHeight - EDGE - el.offsetHeight));
      el.style.top = `${top}px`;
      el.style.maxHeight = `${window.innerHeight - top - EDGE}px`;
    }
    const left = el.offsetLeft;
    const inside = Math.max(EDGE, Math.min(left, window.innerWidth - EDGE - el.offsetWidth));
    if (inside !== left) {
      el.style.right = 'auto';
      el.style.left = `${inside}px`;
    }
  }, [originRect, placement, point]);

  useLayoutEffect(() => {
    const layer = root.current!;
    const motion = menuMotion(origin);
    enterPopup(panel.current!, scrim.current, motion);
    return () => leavePopup(layer, motion);
  }, [origin]);

  useEffect(() => {
    // A menu with a field of its own (autoFocus) keeps it: on an item, the first space typed would choose that item.
    if (!panel.current?.contains(document.activeElement)) {
      panel.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        requestClose(true);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])];
        const index = items.indexOf(document.activeElement as HTMLElement);
        const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
        items[(next + items.length) % items.length]?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) requestClose();
    };
    const onScroll = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) requestClose();
    };
    const onResize = () => requestClose();
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [requestClose]);

  return createPortal(
    <div ref={root} className="fixed inset-0 z-(--z-contextual-menus)">
      <div ref={scrim} data-popup-scrim="" className="absolute inset-0 bg-black/14 in-data-[theme=dark]:bg-black/30" onPointerDown={() => requestClose()} aria-hidden="true" />
      <div
        ref={panel}
        data-popup-card=""
        className={`glass-menu fixed flex w-64 flex-col rounded-[33px] ${panelClassName}`}
        style={position}
        role="menu"
        aria-label={label}
      >
        {/* The rim sits on the panel, which does not scroll; the items scroll inside it. */}
        <GlassRim />
        <div className="min-h-0 flex-1 overflow-y-auto rounded-inherit py-2 [scrollbar-width:none]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

interface MenuItemProps {
  onSelect: () => void;
  icon?: ReactNode;
  /** Optional subtitle below the label (Android's IosMenuRow description). */
  description?: string | null;
  /** Shows a checkmark (a radio-style choice); null leaves the space empty. */
  checked?: boolean | null;
  destructive?: boolean;
  /** The current choice: its label takes the key colour (the check already does). */
  active?: boolean;
  disabled?: boolean;
  /** Extra text at the trailing edge. */
  trailing?: ReactNode;
  children: ReactNode;
}

export function MenuItem({
  onSelect,
  icon,
  description,
  checked,
  destructive,
  active,
  disabled,
  trailing,
  children,
}: MenuItemProps) {
  const check = checked ? <SfCheck size={21} className="text-key" /> : null;
  return (
    <button
      className="mx-2 flex min-h-11 w-[calc(100%-16px)] items-center squircle-[17px] py-[11px] ps-3 pe-3.5 text-start text-(--menu-label) enabled:hover:bg-(--menu-pressed) focus-visible:bg-(--menu-pressed) disabled:opacity-40 data-destructive:text-destructive"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked === undefined ? undefined : !!checked}
      data-destructive={destructive || undefined}
      disabled={disabled}
      onClick={onSelect}
    >
      <span className="me-2.5 inline-grid w-7 flex-none place-items-center [&_svg]:size-[21px]">{icon ?? check}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className={`line-clamp-2 text-[17px] leading-[21px] tracking-[-0.3px]${active ? ' text-key' : ''}`}>{children}</span>
        {description && <span className="truncate text-[14px] leading-[17px] text-(--menu-secondary)">{description}</span>}
      </span>
      {trailing && <span className="ms-2.5 flex-none text-[15px] text-(--menu-secondary)">{trailing}</span>}
      {icon && check && <span className="ms-2.5 flex-none">{check}</span>}
    </button>
  );
}

/** Side-by-side quick action tiles across the top of a track menu (Android's IosMenuQuickActions). */
export function MenuQuickActions({ children }: { children: ReactNode }) {
  return <div className="grid auto-cols-fr grid-flow-col gap-1 px-2.5">{children}</div>;
}

/** One tile of MenuQuickActions: icon stacked over a short centered label. */
export function MenuQuickAction({
  icon,
  label,
  active = false,
  disabled = false,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
      className="flex h-[66px] min-w-0 flex-col items-center justify-center gap-1.5 squircle-[19px] px-1 py-2 text-center text-(--menu-label) enabled:hover:bg-(--menu-pressed) focus-visible:bg-(--menu-pressed) disabled:opacity-40"
    >
      <span className={`[&_svg]:size-[23px] ${active ? 'text-key' : ''}`}>{icon}</span>
      <span className="max-w-full truncate text-[12px] leading-[15px] font-medium">{label}</span>
    </button>
  );
}

export function MenuSeparator() {
  return <div className="mx-[18px] my-2 h-px shrink-0 bg-(--menu-separator)" role="separator" />;
}

/** A non-interactive heading inside a menu. */
export function MenuHeader({ children }: { children: ReactNode }) {
  return <div className="px-5 pt-1.5 pb-1 text-[14px] leading-[17px] text-(--menu-secondary)">{children}</div>;
}
