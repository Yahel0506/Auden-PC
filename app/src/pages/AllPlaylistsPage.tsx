import { useState } from 'react';
import { ListMusic, Plus } from 'lucide-react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Menu, type MenuPoint } from '@/components/Menu';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { Artwork } from '@/components/music/Artwork';
import { EmptyState } from '@/components/music/States';
import { PlayingIndicator } from '@/components/music/PlayingIndicator';
import { isQueueSourceCurrent } from '@/components/music/nowPlayingMatch';
import { usePlayer } from '@/state/player';
import { useCoverOf } from '@/auden/playlists/ui/cover';
import { PinMenuItem } from '@/auden/playlists/ui/PinMenuItem';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { usePlaylistEntries, type PlaylistEntry } from '@/auden/library/ui/allPlaylists';
import { seeAllGrid } from './pageStyles';

const where = (entry: PlaylistEntry) =>
  entry.kind === 'local' ? translateUi('sidebar.on_this_device') : entry.kind === 'spotify' ? 'Spotify' : 'YouTube Music';

function Cover({ entry }: { entry: PlaylistEntry }) {
  const own = useCoverOf(entry.local);
  const src = own ?? entry.thumbnail ?? null;
  return src ? (
    <Artwork src={src} displayWidth={280} radius="var(--radius-artwork-medium)" />
  ) : (
    <span className="grid aspect-square w-full place-items-center squircle-artwork-md bg-quinary text-secondary">
      <ListMusic size={34} strokeWidth={1.6} />
    </span>
  );
}

/** Every playlist: the device's, YouTube Music's and Spotify's in one grid of covers, signed in or not. */
export default function AllPlaylistsPage() {
  const entries = usePlaylistEntries();
  const activeSource = usePlayer((s) => (s.nowPlaying ? (s.queue[s.index]?.source ?? null) : null));
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: string; at: MenuPoint } | null>(null);
  const action = 'inline-flex h-8 items-center gap-1 rounded-pill px-3 type-callout-emphasized text-key hover:bg-quinary';
  return (
    <>
      <PageHeader
        title={translateUi('pc.playlists')}
        trailing={
          <>
            {/* Spotify's own page: signing in and the connection live there, which this list does not have. */}
            <PrefetchLink to="/spotify" className={action}>Spotify</PrefetchLink>
            <button type="button" className={action} onClick={() => useNewPlaylistFlow.getState().open()}>
              <Plus size={14} strokeWidth={2.2} />
              {translateUi('library.new_playlist')}
            </button>
          </>
        }
      />
      {entries.length === 0 ? (
        <EmptyState title={translateUi('ui.nothing_here_yet')} />
      ) : (
        <ul className={`${seeAllGrid} mt-6!`} aria-label={translateUi('pc.playlists')}>
          {entries.map((entry) => {
            const current = entry.sourceType ? isQueueSourceCurrent(activeSource, entry.sourceType, entry.id) : false;
            const count = entry.local ? translateUi('group_list.song_count', { count: entry.local.count }) : null;
            return (
              <li
                key={`${entry.kind}-${entry.id}`}
                className="min-w-0"
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ anchor: e.currentTarget, id: entry.id, at: { x: e.clientX, y: e.clientY } });
                }}
              >
                <PrefetchLink to={entry.to} className="group/tile block squircle-[8px] focus-visible:bg-quinary focus-visible:[&_span>span>span:first-child]:underline">
                  <Cover entry={entry} />
                  <span className="mt-2 flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate type-body group-hover/tile:underline">{entry.title}</span>
                      {count && <span className="block truncate type-callout text-secondary">{count}</span>}
                      <span className="block truncate type-callout text-secondary">{where(entry)}</span>
                    </span>
                    {current && <PlayingIndicator playing={playing} plate={false} className="shrink-0 [color:var(--keyColor)]" />}
                  </span>
                </PrefetchLink>
              </li>
            );
          })}
        </ul>
      )}
      {menu && (
        <Menu anchor={menu.anchor} at={menu.at} onClose={() => setMenu(null)} label={translateUi('pc.playlists')}>
          <PinMenuItem id={menu.id} onDone={() => setMenu(null)} />
        </Menu>
      )}
    </>
  );
}
