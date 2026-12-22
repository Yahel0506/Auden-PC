import { Bookmark, BookmarkCheck, ListPlus } from 'lucide-react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { SessionEntry } from '../../savedSets';
import { cardWords } from '../cardWords';
import { GLASS, Mosaic } from './parts';

const RECENT_SHOWN = 5;

const round = 'grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-white/16 text-white transition-colors hover:bg-white/24 focus-visible:outline-2 focus-visible:outline-white';
const label = (text: string) => <h3 className="text-[13px] font-semibold text-white/75">{text}</h3>;

/** Your sessions: what was kept and what was started lately, as slim rows (DjScreen.kt SessionList). */
export function SessionList({ saved, recent, onStart, onSave, onPlaylist, disabled }: {
  saved: SessionEntry[];
  recent: SessionEntry[];
  onStart: (e: SessionEntry) => void;
  onSave: (e: SessionEntry) => void;
  onPlaylist: (e: SessionEntry) => void;
  disabled: boolean;
}) {
  const savedIn = (e: SessionEntry) => saved.includes(e);
  const rest = recent.filter((e) => !saved.some((s) => s.id === e.id && s.request?.text === e.request?.text && s.request?.artist === e.request?.artist && s.request?.album === e.request?.album)).slice(0, RECENT_SHOWN);
  const row = (e: SessionEntry) => <SessionRow key={e.id} entry={e} saved={savedIn(e)} disabled={disabled} onStart={onStart} onSave={onSave} onPlaylist={onPlaylist} />;
  return (
    <div className="mx-(--body-gutter) flex flex-col gap-3">
      {saved.length > 0 && label(translateUi('dj_shelves.sec_sessions_saved'))}
      {saved.map(row)}
      {rest.length > 0 && label(translateUi('dj_shelves.sec_recent'))}
      {rest.map(row)}
    </div>
  );
}

function SessionRow({ entry, saved, disabled, onStart, onSave, onPlaylist }: { entry: SessionEntry; saved: boolean; disabled: boolean; onStart: (e: SessionEntry) => void; onSave: (e: SessionEntry) => void; onPlaylist: (e: SessionEntry) => void }) {
  const [title, reason] = entry.title ? [entry.title, entry.reason ?? ''] : cardWords(entry);
  const words = entry.typed ? translateUi('dj_shelves.session_typed') : entry.reason ?? reason;
  return (
    <div className={`group/row relative flex items-center gap-3.5 rounded-[27px] p-2 text-white transition-[background-color,scale] duration-200 hover:bg-white/20 focus-within:bg-white/20 ${GLASS}`}>
      {/* The whole row starts the session; the buttons are siblings over its end, not inside it. */}
      <button
        type="button"
        disabled={disabled}
        aria-label={`${title}. ${words}`}
        onClick={() => onStart(entry)}
        className="absolute inset-0 cursor-pointer rounded-[27px] focus-visible:outline-2 focus-visible:outline-white active:scale-[0.98] disabled:cursor-default motion-reduce:transition-none"
      />
      <Mosaic covers={entry.covers.slice(0, 3)} className="pointer-events-none size-12 shrink-0 rounded-[12px]" />
      <span className="pointer-events-none flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-semibold">{title}</span>
        <span className="truncate text-[12px] text-white/70">{words}</span>
      </span>
      {!!entry.tracks?.length && (
        <button type="button" className={`${round} relative`} aria-label={translateUi('dj_shelves.to_playlist')} onClick={() => onPlaylist(entry)}>
          <ListPlus size={18} aria-hidden="true" />
        </button>
      )}
      <button type="button" className={`${round} relative`} aria-label={translateUi(saved ? 'dj_shelves.unsave' : 'dj_shelves.save')} aria-pressed={saved} onClick={() => onSave(entry)}>
        {saved ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
