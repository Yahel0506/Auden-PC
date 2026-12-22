import { ArrowUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Menu, MenuHeader, MenuItem } from '@/components/Menu';
import { SortIcon } from '@/components/icons/MenuIcons';
import { detailButton } from '@/components/music/DetailHeader';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { LocalSort } from '../sort';

/** The arrow is always shown: bright while the sort is in use, faint otherwise. Up is A to Z / oldest first. */
function Row({ label, active, descending, onSelect }: { label: string; active: boolean; descending: boolean; onSelect: () => void }) {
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

/** The device list's Order button (FrostedFolderMenu): a row not in use starts A to Z / newest first, tapping the one in use flips it. */
export function LocalSortButton({ sort, onChange }: { sort: LocalSort; onChange: (sort: LocalSort) => void }) {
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
        <Menu anchor={anchor} placement="below-end" onClose={close} label={translateUi('album_menu.order')} panelClassName="w-[240px]">
          <MenuHeader>{translateUi('album_menu.order')}</MenuHeader>
          <Row label={translateUi('sort_menu.title')} active={sort === 'title-asc' || sort === 'title-desc'} descending={sort === 'title-desc'} onSelect={() => onChange(sort === 'title-asc' ? 'title-desc' : 'title-asc')} />
          <Row label={translateUi('sort_menu.date_added')} active={sort === 'added' || sort === 'added-oldest'} descending={sort !== 'added-oldest'} onSelect={() => onChange(sort === 'added' ? 'added-oldest' : 'added')} />
          <Row label={translateUi('sort_menu.date_modified')} active={sort === 'modified' || sort === 'modified-oldest'} descending={sort !== 'modified-oldest'} onSelect={() => onChange(sort === 'modified' ? 'modified-oldest' : 'modified')} />
        </Menu>
      )}
    </>
  );
}
