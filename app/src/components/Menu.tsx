import { SfCheck, SfChevronRight } from '@/components/icons/mobile';
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GlassRim } from '@/auden/appearance/glass/GlassRim';
import { flexFrom } from './liquid/glassFlex';
import { enterPopup, leavePopup, menuMotion, morphIn } from './popup';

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
  /** One of a row of menus the pointer runs along (the menu bar): it only settles into place. */
  plain?: boolean;
  children: ReactNode;
}

export interface MenuPoint {
  x: number;
  y: number;
}

/** How far a menu stays from the window's edges, and from the button it drops from. */
const EDGE = 8;
const GAP = 4;

/** Where a menu's submenus are drawn: beside it, over the same page. */
const MenuRoot = createContext<HTMLElement | null>(null);

const PANEL = 'glass-menu fixed flex w-max min-w-44 max-w-80 flex-col rounded-[33px]';
const SCROLLER = 'min-h-0 flex-1 slim-scroll overflow-y-auto rounded-inherit p-2';

function originFor(placement: MenuPlacement): string {
  if (placement === 'above-start') return 'bottom left';
  if (placement === 'above-end') return 'bottom right';
  if (placement === 'below-start') return 'top left';
  return 'top right';
}

/**
 * The app's menu, as a computer's: compact rows as wide as their words, under the button that opened it (over it, when
 * there is no room below) or at the pointer. The page behind keeps its light; the first click outside only closes it.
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
  plain,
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
  const content = useRef<HTMLDivElement>(null);
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const origin = originFor(point ? 'below-start' : placement);

  // The button becomes the menu, so the menu lies where the button was. A row, or a bar to stay clear of, is left in sight.
  const [covers] = useState(() => !point && !clearOf && (matchWidth || anchor.getBoundingClientRect().width <= 280));

  const [position] = useState<React.CSSProperties>(() => {
    const rect = originRect();
    const pad = EDGE;
    const width = matchWidth ? { minWidth: rect.width } : {};
    // Above the cleared element (its top edge minus the gap) when given, else above the anchor itself.
    const aboveEdge = clearOf ? clearOf.getBoundingClientRect().top - pad : covers ? rect.bottom : rect.top - GAP;
    if (placement === 'above-start') {
      const bottom = Math.max(pad, window.innerHeight - aboveEdge);
      return { left: Math.max(pad, rect.left), bottom, maxHeight: window.innerHeight - bottom - pad, ...width };
    }
    if (placement === 'above-end') {
      const bottom = Math.max(pad, window.innerHeight - aboveEdge);
      return { right: Math.max(pad, window.innerWidth - rect.right), bottom, maxHeight: window.innerHeight - bottom - pad, ...width };
    }
    // The layout effect below moves these up when the menu, once measured, would run past the bottom.
    const below = { top: Math.max(pad, point ? rect.bottom : covers ? rect.top : rect.bottom + GAP), maxHeight: window.innerHeight - 2 * pad, ...width };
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
    const place = () => {
      if (point || placement.startsWith('below')) {
        const from = originRect();
        el.style.maxHeight = `${window.innerHeight - 2 * EDGE}px`;
        const under = point ? from.bottom : covers ? from.top : from.bottom + GAP;
        const over = (covers ? from.bottom : from.top - GAP) - el.offsetHeight;
        const fits = under + el.offsetHeight <= window.innerHeight - EDGE;
        // No room down from the button: up from it, if it fits there; else slid up to the window's edge.
        const top = fits ? under : !point && over >= EDGE ? over : Math.max(EDGE, window.innerHeight - EDGE - el.offsetHeight);
        el.style.top = `${top}px`;
        el.style.maxHeight = `${window.innerHeight - top - EDGE}px`;
      }
      if (!point && placement.startsWith('above')) {
        // Taller than the room over the button: down past it, by what is missing and no more.
        const bottom = parseFloat(String(position.bottom));
        const room = window.innerHeight - 2 * EDGE;
        el.style.maxHeight = `${room}px`;
        const lowered = Math.max(EDGE, Math.min(bottom, window.innerHeight - EDGE - el.offsetHeight));
        el.style.bottom = `${lowered}px`;
      }
      const left = el.offsetLeft;
      const inside = Math.max(EDGE, Math.min(left, window.innerWidth - EDGE - el.offsetWidth));
      if (inside !== left) {
        el.style.right = 'auto';
        el.style.left = `${inside}px`;
      }
    };
    place();
    // Rows that arrive once it is open (a like, a link to the album) make it taller.
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    if (content.current) sizes?.observe(content.current);
    return () => sizes?.disconnect();
  }, [covers, originRect, placement, point, position]);

  useLayoutEffect(() => {
    const layer = root.current!;
    setLayer(layer);
    const motion = menuMotion(origin);
    if (plain) enterPopup(panel.current!, scrim.current, motion);
    else morphIn(panel.current!, scrim.current, motion, point ? { point } : { el: anchor });
    return () => leavePopup(layer, motion);
  }, [anchor, origin, plain, point]);

  useEffect(() => {
    // A menu with a field of its own (autoFocus) keeps it: on an item, the first space typed would choose that item.
    if (!panel.current?.contains(document.activeElement)) {
      // The choice in use, where there is one.
      (panel.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? panel.current?.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus({ preventScroll: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        requestClose(true);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        // Within the panel that holds the focus: the menu's own, or a submenu's.
        const within = document.activeElement?.closest('[role="menu"]') ?? panel.current;
        const items = [...(within?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])];
        const index = items.indexOf(document.activeElement as HTMLElement);
        const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
        items[(next + items.length) % items.length]?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (scrim.current?.contains(event.target as Node) || !root.current?.contains(event.target as Node)) requestClose();
    };
    const onScroll = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) requestClose();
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
      <div ref={scrim} data-popup-scrim="" className="absolute inset-0" onPointerDown={() => requestClose()} aria-hidden="true" />
      <div
        ref={panel}
        data-popup-card=""
        className={`${PANEL} ${panelClassName}`}
        style={position}
        role="menu"
        aria-label={label}
        onPointerDown={(event) => {
          const el = event.currentTarget;
          if (!('morphing' in el.dataset)) flexFrom(el, event.nativeEvent, 'menu', originRect().top + 1 > el.getBoundingClientRect().top + el.offsetHeight / 2 ? 1 : 0);
        }}
      >
        {/* The rim sits on the panel, which does not scroll; the items scroll inside it. */}
        <GlassRim />
        <MenuRoot.Provider value={layer}>
          <div className={SCROLLER}>
            <div ref={content}>{children}</div>
          </div>
        </MenuRoot.Provider>
      </div>
    </div>,
    document.body,
  );
}

interface MenuItemProps {
  onSelect: () => void;
  icon?: ReactNode;
  /** Optional subtitle below the label. */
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

const ITEM =
  'flex min-h-7 w-full items-center rounded-[17px] px-3 py-1 text-start text-[13px] leading-[17px] text-(--menu-label) enabled:hover:bg-(--menu-pressed) focus-visible:bg-(--menu-pressed) aria-expanded:bg-(--menu-pressed) disabled:opacity-40 data-destructive:text-destructive';
const ICON = 'me-2 inline-grid w-4 flex-none place-items-center [&_svg]:size-4';

export function MenuItem({ onSelect, icon, description, checked, destructive, active, disabled, trailing, children }: MenuItemProps) {
  const check = checked ? <SfCheck size={14} className="text-key" /> : null;
  // A choice keeps the tick's place; a plain row with no icon starts at the edge.
  const leading = icon || checked !== undefined;
  return (
    <button
      className={ITEM}
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked === undefined ? undefined : !!checked}
      data-destructive={destructive || undefined}
      disabled={disabled}
      onClick={onSelect}
    >
      {leading && <span className={ICON}>{icon ?? check}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`truncate${active ? ' text-key' : ''}`}>{children}</span>
        {description && <span className="truncate text-[11px] leading-[14px] text-(--menu-secondary)">{description}</span>}
      </span>
      {trailing && <span className="ms-6 flex-none text-[12px] text-(--menu-secondary)">{trailing}</span>}
      {icon && check && <span className="ms-3 flex-none">{check}</span>}
    </button>
  );
}

/** How long the pointer rests on a row before its submenu opens, and may be off both before it closes. */
const SUBMENU_OPEN_MS = 120;
const SUBMENU_CLOSE_MS = 220;

/** A row that opens a menu of its own beside it: by resting on it, a click, or the right arrow; the left one goes back. */
export function MenuSub({ icon, label, description, children }: { icon?: ReactNode; label: string; description?: string | null; children: ReactNode }) {
  const layer = useContext(MenuRoot);
  const row = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const focusInside = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const later = (on: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(on), on ? SUBMENU_OPEN_MS : SUBMENU_CLOSE_MS);
  };
  const show = (focus: boolean) => {
    clearTimeout(timer.current);
    focusInside.current = focus;
    setOpen(true);
    if (focus) panel.current?.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    const place = () => {
      const menu = row.current!.closest('[role="menu"]')!.getBoundingClientRect();
      const right = menu.right - 2;
      const left = right + el.offsetWidth <= window.innerWidth - EDGE ? right : Math.max(EDGE, menu.left - el.offsetWidth + 2);
      const top = Math.max(EDGE, Math.min(row.current!.getBoundingClientRect().top - 8, window.innerHeight - EDGE - el.offsetHeight));
      Object.assign(el.style, { left: `${left}px`, top: `${top}px`, maxHeight: `${window.innerHeight - 2 * EDGE}px` });
    };
    place();
    // Lists that arrive later make it taller.
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    sizes?.observe(el);
    enterPopup(el, null, menuMotion('top left'));
    if (focusInside.current) el.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
    return () => sizes?.disconnect();
  }, [open]);

  return (
    <>
      <button
        ref={row}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        className={ITEM}
        onClick={() => show(true)}
        onPointerEnter={() => later(true)}
        onPointerLeave={() => later(false)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') event.preventDefault(), show(true);
        }}
      >
        {icon && <span className={ICON}>{icon}</span>}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {description && <span className="ms-6 flex-none text-[12px] text-(--menu-secondary)">{description}</span>}
        <SfChevronRight size={12} className={`${description ? 'ms-1.5' : 'ms-6'} flex-none text-(--menu-secondary)`} />
      </button>
      {open &&
        layer &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            aria-label={label}
            data-popup-card=""
            className={PANEL}
            onPointerEnter={() => clearTimeout(timer.current)}
            onPointerLeave={() => later(false)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' || event.target instanceof HTMLInputElement) return;
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              row.current?.focus();
            }}
          >
            <GlassRim />
            <div className={SCROLLER}>{children}</div>
          </div>,
          layer,
        )}
    </>
  );
}

/** Side-by-side quick action tiles across the top of a track menu (Android's IosMenuQuickActions). */
export function MenuQuickActions({ children }: { children: ReactNode }) {
  return <div className="grid auto-cols-fr grid-flow-col gap-1">{children}</div>;
}

/** One tile of MenuQuickActions: icon stacked over a short centered label. */
export function MenuQuickAction({ icon, label, active = false, disabled = false, onSelect }: { icon: ReactNode; label: string; active?: boolean; disabled?: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
      className="flex h-[50px] min-w-0 flex-col items-center justify-center gap-1 rounded-[19px] px-1 text-center text-(--menu-label) enabled:hover:bg-(--menu-pressed) focus-visible:bg-(--menu-pressed) disabled:opacity-40"
    >
      <span className={`[&_svg]:size-[18px] ${active ? 'text-key' : ''}`}>{icon}</span>
      <span className="max-w-full truncate text-[11px] leading-[14px] font-medium">{label}</span>
    </button>
  );
}

export function MenuSeparator() {
  return <div className="mx-3 my-1 h-px shrink-0 bg-(--menu-separator)" role="separator" />;
}

/** A non-interactive heading inside a menu; [help] is a "?" after it that explains the menu in a card of its own. */
export function MenuHeader({ children, help }: { children: ReactNode; help?: { label: string; text: string } }) {
  return (
    <div className="flex items-center gap-1.5 px-3 pt-1.5 pb-1 text-[11px] leading-[14px] font-medium text-(--menu-secondary)">
      {children}
      {help && <MenuHelp {...help} />}
    </div>
  );
}

/** The "?" of a heading: resting the pointer on it, or reaching it with the keyboard, floats [text] over the menu. */
function MenuHelp({ label, text }: { label: string; text: string }) {
  const layer = useContext(MenuRoot);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const el = card.current;
    if (!open || !el) return;
    const from = button.current!.getBoundingClientRect();
    const menu = button.current!.closest('[role="menu"]')!.getBoundingClientRect();
    // Over the menu, so none of its rows are hidden; under its heading when there is no room above.
    const over = menu.top - GAP - el.offsetHeight;
    const top = over >= EDGE ? over : from.bottom + GAP;
    const left = Math.max(EDGE, Math.min(from.left + from.width / 2 - el.offsetWidth / 2, window.innerWidth - EDGE - el.offsetWidth));
    Object.assign(el.style, { left: `${left}px`, top: `${top}px` });
    const motion = menuMotion(over >= EDGE ? 'bottom center' : 'top center');
    enterPopup(el, null, motion);
    return () => leavePopup(el, motion);
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        className="grid size-4 flex-none place-items-center rounded-full bg-(--menu-pressed) text-[10px] leading-none font-semibold hover:text-(--menu-label) focus-visible:text-(--menu-label)"
        onPointerEnter={() => setOpen(true)}
        onPointerLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        ?
      </button>
      {open &&
        layer &&
        createPortal(
          <div ref={card} id={id} role="tooltip" data-popup-card="" className="glass-menu pointer-events-none fixed w-64 rounded-[33px]">
            <GlassRim />
            <div className="px-4 py-3 text-[12px] leading-[16px] text-(--menu-label)">{text}</div>
          </div>,
          layer,
        )}
    </>
  );
}
