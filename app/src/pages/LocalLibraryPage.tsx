import { date, t as translateUi } from '@/auden/backup/ui/i18n';
import { useMemo, useRef, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, stateStyles } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { albumsOf, artistsOf, foldersOf, genresOf } from '@/auden/library/groups';
import { adoptPickedFiles, addFolder, fsaSupported, reconnect, refreshRoots, removeFolder, useRoots, type RootAccess } from '@/auden/library/roots';
import { scanRoot, useScan } from '@/auden/library/scan/indexer';
import { useLocalArt, useLocalItems } from '@/auden/library/ui/data';
import { DeviceStatus, deviceButton } from '@/auden/library/ui/DeviceStatus';
import { CoverGrid } from '@/auden/library/ui/CoverGrid';
import { artKeyFromUrl } from '@/auden/library/scan/diff';
import { useLocalAlbums } from '@/auden/playlists/store';
import { isYouTubeArtist, useFollowedArtists } from '@/auden/library/followedArtists';
import { mergeByTitle, type Tile } from '@/auden/library/merge';
import { GroupList } from '@/auden/library/ui/GroupList';
import { LocalSortButton } from '@/auden/library/ui/LocalSortButton';
import { sortedForLibrary, useLocalSort } from '@/auden/library/sort';
import type { LibraryRootRow } from '@/auden/db/schema';

const TABS = [
  { id: 'artists', key: 'local_library_page.tab_artists' },
  { id: 'albums', key: 'local_library_page.tab_albums' },
  { id: 'genres', key: 'local_library_page.tab_genres' },
  { id: 'folders', key: 'local_library_page.tab_folders' },
] as const;
export type DeviceTab = (typeof TABS)[number]['id'];
export const isDeviceTab = (id: string): id is DeviceTab => TABS.some((t) => t.id === id);
const tabLabel = (tab: DeviceTab) => translateUi(TABS.find((item) => item.id === tab)!.key);

const button = deviceButton;
const card = 'mx-(--body-gutter) mb-3 flex items-center gap-3 rounded-[12px] bg-quinary px-4 py-3 type-callout';

const accessText = (access: RootAccess) => translateUi(({
  granted: 'local_library_page.access_connected',
  files: 'local_library_page.access_connected_for_visit',
  prompt: 'local_library_page.access_permission_needed',
  offline: 'local_library_page.access_not_connected',
})[access]);

function FolderRow({ root, access, onPick }: { root: LibraryRootRow; access: RootAccess; onPick: (rootId: string) => void }) {
  const scanning = useScan((s) => s.scanning && s.rootId === root.id);
  const connected = access === 'granted' || access === 'files';
  return (
    <li className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="truncate type-body-emphasized text-primary">{root.name}</div>
        <div className="truncate type-callout text-secondary">
          {accessText(access)}
          {root.scannedAt ? ` · ${translateUi('local_library_page.indexed_date', { date: date(new Date(root.scannedAt)) })}` : ''}
        </div>
      </div>
      {connected ? (
        <button className={button} disabled={scanning} onClick={() => void scanRoot(root.id)}>
          {scanning ? translateUi("pages_locallibrarypage_indexing") : translateUi('local_library_page.rescan')}
        </button>
      ) : root.kind === 'path' ? (
        // A drive that wasn't plugged in: looked for again.
        <button className={button} onClick={() => void refreshRoots().then(() => scanRoot(root.id))}>{translateUi("local_library_page.reconnect_folder")}</button>
      ) : root.kind === 'fsa' ? (
        <button
          className={button}
          onClick={() =>
            // requestPermission needs this click: it must be the first thing awaited.
            void reconnect(root).then((ok) => {
              if (ok) void scanRoot(root.id);
            })
          }
        >{translateUi("local_library_page.reconnect_folder")}</button>
      ) : (
        <button className={button} onClick={() => onPick(root.id)}>{translateUi("local_library_page.reconnect_folder")}</button>
      )}
      <button className="type-callout text-secondary hover:underline disabled:opacity-50" disabled={scanning} onClick={() => void removeFolder(root.id)}>{translateUi("local_library_page.remove")}</button>
    </li>
  );
}

/**
 * Artists, Albums, Genres and Folders of the library: the device's files, and what was saved or transferred to Auden.
 * A connected account's own are not here until the listener brings them.
 */
export default function LocalLibraryPage({ tab: forced }: { tab?: string }) {
  const routeTab = useParams().section ?? '';
  const tabId = forced ?? routeTab;
  const [params, setParams] = useSearchParams();
  const groupKey = params.get('group');
  const { items, loading } = useLocalItems();
  const roots = useRoots((s) => s.roots);
  const access = useRoots((s) => s.access);
  const loaded = useRoots((s) => s.loaded);
  const sort = useLocalSort((s) => s.sort);
  const setSort = useLocalSort((s) => s.setSort);
  const [notice, setNotice] = useState<string | null>(null);
  // The system's folder dialog is open: a browser gives one at a time.
  const [picking, setPicking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reconnectFor = useRef<string | undefined>(undefined);
  const tab = (isDeviceTab(tabId) ? tabId : 'artists') as DeviceTab;

  const groups = useMemo(() => {
    switch (tab) {
      case 'artists': return artistsOf(items);
      case 'albums': return albumsOf(items);
      case 'genres': return genresOf(items);
      default: return foldersOf(items);
    }
  }, [tab, items]);
  const openGroup = groups.find((g) => g.key === groupKey) ?? null;
  const groupTracks = useMemo(
    () => (openGroup ? sortedForLibrary(openGroup.songs.map((i) => ({ item: i, title: i.title, addedAt: i.row.addedAt, modifiedAt: i.row.modifiedAt })), sort).map((e) => e.item.track) : []),
    [openGroup, sort],
  );
  const gridTab = tab === 'artists' || tab === 'albums' || tab === 'genres';
  // The albums saved to the library, from here or by the phone's backup: they are here, never among the playlists.
  const savedAlbums = useLocalAlbums().data;
  const followedHere = useFollowedArtists();
  const art = useLocalArt();
  const tiles = useMemo<Tile[]>(() => {
    if (!gridTab) return [];
    const fromDevice: Tile[] = groups.map((g) => ({
      key: `d-${g.key}`,
      title: g.title,
      subtitle: translateUi('group_list.song_count', { count: g.songs.length }) + (g.subtitle ? ` · ${g.subtitle}` : ''),
      thumbnail: g.songs.find((s) => s.track.thumbnail)?.track.thumbnail ?? null,
      round: tab === 'artists',
      addedAt: Math.max(0, ...g.songs.map((s) => s.row.addedAt ?? 0)),
      to: null,
      onOpen: () => setParams({ group: g.key }),
    }));
    // Those followed in Auden: here, by a transfer, or on the phone (its backup). One with no page here opens its search.
    const followed: Tile[] = (tab === 'artists' ? followedHere : [])
      .map((a) => ({ key: `f-${a.id}`, title: a.name, subtitle: '', thumbnail: a.thumb, round: true, addedAt: a.addedAt, to: isYouTubeArtist(a.id) ? `/artist/${a.id}` : `/search?q=${encodeURIComponent(a.name)}` }));
    const saved: Tile[] = (tab === 'albums' ? (savedAlbums ?? []) : [])
      .map((s) => {
        const url = s.playlist.coverUrl ?? s.thumbnails[0] ?? null;
        const key = artKeyFromUrl(url);
        return {
          key: `s-${s.playlist.id}`,
          title: s.playlist.title,
          subtitle: s.artist ?? '',
          thumbnail: key ? (art.get(key) ?? null) : url,
          addedAt: s.playlist.createdAt,
          to: `/local/playlist/${encodeURIComponent(s.playlist.id)}`,
        };
      });
    return mergeByTitle([...followed, ...saved], fromDevice);
  }, [gridTab, groups, tab, setParams, savedAlbums, art, followedHere]);

  const onAdd = async () => {
    if (!fsaSupported()) {
      reconnectFor.current = undefined;
      input.current?.click();
      return;
    }
    setNotice(null);
    setPicking(true);
    const added = await addFolder().finally(() => setPicking(false));
    if (!added) return;
    if ('failed' in added) setNotice(translateUi('local_library_page.scan_failed'));
    else if ('duplicate' in added) setNotice(translateUi('local_library_page.folder_already_added', { name: added.duplicate }));
    else void scanRoot(added.id);
  };
  const onFiles = async (files: File[]) => {
    const root = await adoptPickedFiles(files, reconnectFor.current);
    reconnectFor.current = undefined;
    if (!root) setNotice(translateUi('local_library_page.pick_the_same_folder_again'));
    else if ('duplicate' in root) setNotice(translateUi('local_library_page.folder_already_added_reconnect', { name: root.duplicate }));
    else void scanRoot(root.id);
  };

  if (!isDeviceTab(tabId)) return <Navigate to="/home" replace />;
  const body = openGroup ? (
    <>
      <div className="mx-(--body-gutter) mb-2 flex items-center gap-3">
        <button className={button} onClick={() => setParams({})}>
          ‹ {tabLabel(tab)}
        </button>
        <h2 className="type-title-3-emphasized">{openGroup.title || translateUi('group_list.unknown')}</h2>
        <span className="flex-1" />
        <LocalSortButton sort={sort} onChange={setSort} />
      </div>
      <TrackList
        tracks={groupTracks}
        variant="playlist"
        source={{ title: openGroup.title || translateUi('local_library_page.on_this_device'), type: 'library', id: `local:${tab}:${openGroup.key}` }}
      />
    </>
  ) : !loaded || loading ? null : gridTab && tiles.length ? (
    <CoverGrid tiles={tiles} label={tabLabel(tab)} />
  ) : !gridTab && groups.length ? (
    <GroupList groups={groups} round={false} onOpen={(key) => setParams({ group: key })} />
  ) : roots.length === 0 && tab !== 'folders' ? (
    <div className={stateStyles.state}>
      <p className={stateStyles.title}>{translateUi('pages_locallibrarypage_add_your_music')}</p>
      <p className={stateStyles.detail}>{translateUi('pages_locallibrarypage_pick_a_folder_with_your')}</p>
      <button className={stateStyles.button} disabled={picking} onClick={() => void onAdd()}>{translateUi('local_library_page.add_folder')}</button>
    </div>
  ) : (
    <EmptyState title={translateUi('local_library_page.nothing_here_yet')} />
  );

  return (
    <>
      <PageHeader
        title={tabLabel(tab)}
        trailing={
          <>
            {tab === 'folders' && !openGroup && items.length > 0 && <LocalSortButton sort={sort} onChange={setSort} />}
            {tab === 'folders' && !openGroup && <button className={button} disabled={picking} onClick={() => void onAdd()}>{translateUi('local_library_page.add_folder')}</button>}
          </>
        }
      />
      <div className="h-5" aria-hidden="true" />
      <input
        ref={input}
        type="file"
        hidden
        multiple
        // @ts-expect-error webkitdirectory is non-standard but supported by Firefox, Chromium and Safari.
        webkitdirectory=""
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void onFiles(files);
        }}
      />
      {notice && (
        <div className={card} role="status">
          <span className="flex-1">{notice}</span>
          <button className={button} onClick={() => setNotice(null)}>{translateUi('local_library_page.dismiss')}</button>
        </div>
      )}
      <DeviceStatus />
      {tab === 'folders' && roots.length > 0 && !openGroup && (
        <ul className="mx-(--body-gutter) mb-4 divide-y divide-divider rounded-[12px] bg-quinary px-4" aria-label={translateUi('local_library_page.your_folders')}>
          {roots.map((r) => (
            <FolderRow
              key={r.id}
              root={r}
              access={access[r.id] ?? 'offline'}
              onPick={(id) => {
                reconnectFor.current = id;
                input.current?.click();
              }}
            />
          ))}
        </ul>
      )}
      {body}
    </>
  );
}
