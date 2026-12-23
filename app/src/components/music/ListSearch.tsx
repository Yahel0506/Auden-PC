import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { Track } from '@/data/music/types';
import { detailButton } from './DetailHeader';

const plain = (text: string) => text.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();

/** The songs whose title, artists or album hold every word of [query], accents and case aside. */
export function searchList(tracks: Track[], query: string): Track[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return tracks;
  return tracks.filter((track) => {
    const text = plain([track.title, ...track.artists.map((a) => a.name), track.album?.name ?? ''].join(' '));
    return words.every((word) => text.includes(word));
  });
}

/** "Search this list", as on the phone: a round button that opens into a field, and closes when it is left empty. */
export function ListSearch({ query, onChange }: { query: string; onChange: (query: string) => void }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
  }, [open]);
  const close = () => (onChange(''), setOpen(false));
  if (!open) {
    return (
      <button type="button" className={detailButton.circle} aria-label={translateUi('list_search.label')} title={translateUi('list_search.label')} onClick={() => setOpen(true)}>
        <Search size={17} strokeWidth={2.1} aria-hidden="true" />
      </button>
    );
  }
  return (
    <div className="flex h-9 w-[220px] animate-fade items-center gap-1.5 rounded-pill bg-quinary pr-1.5 pl-3 shadow-[inset_0_0_0_0.75px_var(--systemQuaternary)]">
      <Search size={15} strokeWidth={2.2} className="shrink-0 text-secondary" aria-hidden="true" />
      <input
        ref={input}
        type="text"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && close()}
        onBlur={() => !query.trim() && close()}
        placeholder={translateUi('list_search.label')}
        aria-label={translateUi('list_search.label')}
        className="m-0 min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 type-body text-primary outline-none placeholder:text-tertiary"
      />
      <button type="button" onClick={close} aria-label={translateUi('list_search.close')} className="grid size-6 shrink-0 place-items-center rounded-full text-secondary hover:bg-quaternary hover:text-primary">
        <X size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}
