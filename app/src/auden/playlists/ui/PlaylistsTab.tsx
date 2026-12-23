import { MdAdd, MdDownload } from '@/components/icons/mobile';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useState } from 'react';
import { PrefetchLink } from '@/components/PrefetchLink';
import { Artwork } from '@/components/music/Artwork';
import { seeAllGrid } from '@/pages/pageStyles';
import { importFiles } from '../actions';
import { useLocalPlaylists, type PlaylistSummary } from '../store';
import { useCoverOf } from './cover';
import { useNewPlaylistFlow } from './newPlaylistFlow';

const importButton = 'inline-flex items-center gap-1.5 type-callout-emphasized text-key hover:underline';
const tonalButton = 'inline-flex h-8 items-center gap-1.5 rounded-pill bg-quinary px-3.5 type-callout-emphasized text-primary hover:bg-quaternary';

/** The flow at its first step: the tab's New Playlist button, and the one in the empty state. */
function NewPlaylistButton() {
  return (
    <button type="button" className={tonalButton} onClick={() => useNewPlaylistFlow.getState().open()}>
      <MdAdd size={15} aria-hidden />
      {translateUi('playlists_tab.new_playlist')}
    </button>
  );
}

/** A playlist as a square lockup, like the album grids: cover, name and its song count. */
function Card({ summary }: { summary: PlaylistSummary }) {
  const cover = useCoverOf(summary);
  const { playlist, count } = summary;
  const to = `/local/playlist/${encodeURIComponent(playlist.id)}`;
  return (
    <li className="flex min-w-0 flex-col [contain:layout_style]">
      <div className="group/art relative squircle-artwork-md">
        <Artwork src={cover} displayWidth={280} aspect={1} radius="var(--radius-artwork-medium)" />
        {/* Hover and keyboard focus scrim, as on the other lockups. */}
        <div className="pointer-events-none absolute inset-0 z-2 rounded-inherit bg-lockup-hover opacity-0 transition-opacity duration-100 ease-in group-hover/art:opacity-100 group-has-[:focus-visible]/art:opacity-100" />
        <PrefetchLink to={to} className="absolute inset-0 z-1 rounded-inherit" aria-label={playlist.title} />
      </div>
      <div className="mt-2 flex min-w-0 flex-col gap-px">
        <PrefetchLink to={to} className="block truncate type-callout text-primary hover:underline">
          {playlist.title}
        </PrefetchLink>
        <span className="block truncate type-callout text-secondary">
          {translateUi('playlists_tab.song_count', { count })}
          {playlist.sourceId ? translateUi('playlists_ui_playliststab_saved_copy') : ''}
        </span>
      </div>
    </li>
  );
}

/** Playlists on this device as a grid of covers, with import by picking or dropping playlist files. */
export function PlaylistsTab() {
  const lists = useLocalPlaylists();
  const [dropping, setDropping] = useState(false);
  // Dropped files import with the search off; the import step is where it is switched on.
  const run = (files: File[]) => {
    if (files.length) void importFiles(files);
  };
  return (
    <div
      className="squircle-[12px] data-dropping:outline-2 data-dropping:outline-dashed data-dropping:outline-key"
      data-dropping={dropping || undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDropping(false);
        // Only playlist files: a dropped mp3 would be read as an M3U and fail at the end.
        run([...e.dataTransfer.files].filter((f) => /\.(m3u8?|xspf|json)$/i.test(f.name)));
      }}
    >
      <div className="mx-(--body-gutter) flex flex-wrap items-center gap-4 pb-3">
        <NewPlaylistButton />
        <button type="button" className={importButton} onClick={() => useNewPlaylistFlow.getState().open('import')}>
          <MdDownload size={15} aria-hidden />
          {translateUi('playlists_tab.import')}
        </button>
      </div>
      {lists.data?.length ? (
        <ul aria-label={translateUi('playlists_tab.playlists')} className={seeAllGrid}>
          {lists.data.map((s) => (
            <Card key={s.playlist.id} summary={s} />
          ))}
        </ul>
      ) : (
        <div className="mx-(--body-gutter) flex flex-col items-center gap-3 py-10 text-center">
          <p className="type-callout text-secondary">{translateUi('playlists_tab.no_playlists_yet_create_one')}</p>
          <NewPlaylistButton />
        </div>
      )}
    </div>
  );
}
