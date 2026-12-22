import { ArrowUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Menu, MenuHeader, MenuItem } from '@/components/Menu';
import { SortIcon } from '@/components/icons/MenuIcons';
import { detailButton } from '@/components/music/DetailHeader';
import { t as translateUi } from '@/auden/backup/ui/i18n';

/** Mobile's SongSort: the list as it came, or Title / Date added each with a direction. */
export type ListSort = 'default' | 'track' | 'title-asc' | 'title-desc' | 'added-asc' | 'added-desc';

/** Title and Date added ("added" = place in the running order: a list is appended to, newest last). */
export function sortList<T>(items: T[], sort: ListSort, title: (item: T) => string, trackNumber?: (item: T) => number | null): T[] {
  if (sort === 'default') return items;
  if (sort === 'track') {
    // Untagged rows go after the tagged ones in the order they had; a list with no numbers is left as it came.
    if (!trackNumber || items.every((item) => trackNumber(item) == null)) return items;
    return items
      .map((item, position) => ({ item, position }))
      .sort((a, b) => (trackNumber(a.item) ?? Infinity) - (trackNumber(b.item) ?? Infinity) || a.position - b.position)
      .map((entry) => entry.item);
  }
  const indexed = items.map((item, position) => ({ item, position }));
  if (sort === 'added-asc') return items;
  if (sort === 'added-desc') return [...items].reverse();
  const dir = sort === 'title-asc' ? 1 : -1;
  return indexed
    .sort((a, b) => {
      const cmp = title(a.item).localeCompare(title(b.item), undefined, { sensitivity: 'base' });
      return cmp !== 0 ? cmp * dir : a.position - b.position;
    })
    .map((entry) => entry.item);
}

/** One sort with a direction arrow that is always shown: bright while in use, faint otherwise; tapping flips it. */
function DirectionRow({ label, active, descending, onSelect }: { label: string; active: boolean; descending: boolean; onSelect: () => void }) {
  return (
    <MenuItem
      checked={active}
      active={active}
      onSelect={onSelect}
      trailing={
        <ArrowUp
          size={15}
          strokeWidth={2.4}
          aria-hidden="true"
          className={`transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${active ? 'text-key' : 'opacity-40'} ${descending ? 'rotate-180' : ''}`}
        />
      }
    >
      {label}
    </MenuItem>
  );
}

/** The rows of the order menu (the menu stays up on a direction row so the arrow is seen to turn). */
export function SortRows({ sort, onChange, onClose, offerTrackNumber }: { sort: ListSort; onChange: (sort: ListSort) => void; onClose: () => void; offerTrackNumber?: boolean }) {
  return (
    <>
      <MenuHeader>{translateUi('album_menu.order')}</MenuHeader>
      <MenuItem
        checked={sort === 'default'}
        onSelect={() => {
          onChange('default');
          onClose();
        }}
      >
        {translateUi('album_menu.sort_default')}
      </MenuItem>
      {offerTrackNumber && (
        <MenuItem
          checked={sort === 'track'}
          onSelect={() => {
            onChange('track');
            onClose();
          }}
        >
          {translateUi('sort_menu.track_number')}
        </MenuItem>
      )}
      <DirectionRow
        label={translateUi('sort_menu.title')}
        active={sort === 'title-asc' || sort === 'title-desc'}
        descending={sort === 'title-desc'}
        onSelect={() => onChange(sort === 'title-asc' ? 'title-desc' : 'title-asc')}
      />
      <DirectionRow
        label={translateUi('sort_menu.date_added')}
        active={sort === 'added-asc' || sort === 'added-desc'}
        descending={sort !== 'added-asc'}
        onSelect={() => onChange(sort === 'added-desc' ? 'added-asc' : 'added-desc')}
      />
    </>
  );
}

/** The Order button of a list page's header with its menu. */
export function SortButton({ sort, onChange, label }: { sort: ListSort; onChange: (sort: ListSort) => void; label: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useMemo(() => () => setAnchor(null), []);
  return (
    <>
      <button
        type="button"
        className={detailButton.circle}
        aria-label={translateUi('ui.order')}
        title={translateUi('ui.order')}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-open={anchor !== null || undefined}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <SortIcon size={17} />
      </button>
      {anchor && (
        <Menu anchor={anchor} placement="below-end" onClose={close} label={label} panelClassName="w-[228px]">
          <SortRows sort={sort} onChange={onChange} onClose={close} />
        </Menu>
      )}
    </>
  );
}
