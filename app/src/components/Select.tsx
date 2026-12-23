import { useCallback, useState, type ReactNode } from 'react';
import { Menu, MenuItem } from './Menu';

export interface SelectOption<T> {
  value: T;
  label: string;
  /** A line under it in the menu. */
  detail?: string;
  /** Before the name: an accent's dot. */
  leading?: ReactNode;
}

interface SelectProps<T> {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  /** Names the menu for assistive tech, e.g. "Crossfade". */
  label: string;
  disabled?: boolean;
}

/**
 * A pop-up button: the choice and two chevrons, opening the app's own contextual
 * menu with a checkmark on it.
 * Replaces the native <select>, whose list Windows draws white-on-light
 * against the dark theme, in the system font, unreadable.
 *
 * Inside a settings row's <label>, a click anywhere on the row opens it.
 */
export function Select<T extends string | number>({ value, options, onChange, label, disabled = false }: SelectProps<T>) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className="inline-flex h-7 max-w-[260px] min-w-0 flex-none cursor-pointer items-center gap-1.5 rounded-pill bg-(--segmentTrack) ps-3 pe-2 text-[13px] leading-5 text-(--set-ink,var(--systemPrimary)) enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
        aria-haspopup="menu"
        aria-expanded={!disabled && anchor !== null}
        onClick={(e) => {
          if (!disabled) setAnchor(anchor ? null : e.currentTarget);
        }}
      >
        {current?.leading}
        <span className="min-w-0 truncate">{current?.label ?? ''}</span>
        <svg viewBox="0 0 10 14" width={9} height={13} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="flex-none opacity-60" aria-hidden="true">
          <path d="M2 5l3-3 3 3M2 9l3 3 3-3" />
        </svg>
      </button>
      {!disabled && anchor && (
        <Menu anchor={anchor} onClose={close} label={label} matchWidth>
          {options.map((o) => (
            <MenuItem
              key={String(o.value)}
              checked={o.value === value}
              description={o.detail}
              trailing={o.leading}
              onSelect={() => {
                close();
                if (o.value !== value) onChange(o.value);
                anchor.focus();
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  );
}
