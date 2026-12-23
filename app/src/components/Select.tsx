import { SfChevronRight } from '@/components/icons/mobile';
import { useCallback, useState } from 'react';
import { Menu, MenuItem } from './Menu';

export interface SelectOption<T> {
  value: T;
  label: string;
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
 * A settings row's value as the phone writes it (the choice and a chevron), opening
 * the app's own contextual menu with a checkmark on it.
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
        className="inline-flex max-w-[240px] min-w-0 flex-none cursor-pointer items-center gap-1.5 text-[16px] leading-5 text-(--set-muted,var(--systemSecondary)) disabled:cursor-not-allowed disabled:opacity-45"
        aria-haspopup="menu"
        aria-expanded={!disabled && anchor !== null}
        onClick={(e) => {
          if (!disabled) setAnchor(anchor ? null : e.currentTarget);
        }}
      >
        <span className="min-w-0 truncate">{current?.label ?? ''}</span>
        <SfChevronRight size={20} className="flex-none opacity-70" />
      </button>
      {!disabled && anchor && (
        <Menu anchor={anchor} onClose={close} label={label} matchWidth>
          {options.map((o) => (
            <MenuItem
              key={String(o.value)}
              checked={o.value === value}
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
