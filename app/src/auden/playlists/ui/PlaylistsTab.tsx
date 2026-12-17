import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useRef, useState } from 'react';
import { PrefetchLink } from '@/components/PrefetchLink';
import { Artwork } from '@/components/music/Artwork';
import { importFiles } from '../actions';
import { useLocalPlaylists, type PlaylistSummary } from '../store';
import { useCoverOf } from './cover';
import { useNewPlaylistFlow } from './newPlaylistFlow';

const button = 'type-callout-emphasized text-key hover:underline disabled:opacity-50';
const ACCEPT = '.m3u,.m3u8,.xspf,.json,.auden.json';

function Row({ summary }: { summary: PlaylistSummary }) {
  const cover = useCoverOf(summary);
  const { playlist, count } = summary;
  return (
    <li>
      <PrefetchLink to={`/local/playlist/${encodeURIComponent(playlist.id)}`} className="flex h-[60px] items-center gap-3 rounded-[12px] px-2 hover:bg-tracklist-hover">
        <div className="w-11 shrink-0">
          <Artwork src={cover} displayWidth={44} radius="var(--radius-artwork-small)" />
        </div>
        <span className="min-w-0 flex-1">
          <span className="block truncate type-body-emphasized text-primary">{playlist.title}</span>
          <span className="block truncate type-callout text-secondary">
            {translateUi('playlists_tab.song_count', { count })}
            {playlist.sourceId ? translateUi("playlists_ui_playliststab_saved_copy") : ''}
          </span>
        </span>
      </PrefetchLink>
    </li>
  );
}

/** Playlists on this device, with import by picking or dropping playlist files. */
export function PlaylistsTab() {
  const lists = useLocalPlaylists();
  const input = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const [online, setOnline] = useState(false);
  const run = (files: File[]) => {
    if (files.length) void importFiles(files, { online });
  };
  return (
    <div
      className="mx-(--body-gutter) rounded-[12px] data-dropping:outline-2 data-dropping:outline-dashed data-dropping:outline-key"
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
      <div className="flex flex-wrap items-center gap-4 pb-3">
        <button className={button} onClick={() => useNewPlaylistFlow.getState().open()}>{translateUi("playlists_tab.new_playlist")}</button>
        <button className={button} onClick={() => input.current?.click()}>{translateUi("playlists_tab.import")}</button>
        <label className="flex items-center gap-1.5 type-callout text-secondary">
          <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} />
          {translateUi("playlists_tab.search_youtube_for_unmatched_songs")}
        </label>
        <input ref={input} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { run([...(e.target.files ?? [])]); e.target.value = ''; }} />
      </div>
      {lists.data?.length ? (
        <ul aria-label={translateUi("playlists_tab.playlists")}>{lists.data.map((s) => <Row key={s.playlist.id} summary={s} />)}</ul>
      ) : (
        <p className="py-10 text-center type-callout text-secondary">{translateUi("playlists_tab.no_playlists_yet_create_one")}</p>
      )}
    </div>
  );
}
