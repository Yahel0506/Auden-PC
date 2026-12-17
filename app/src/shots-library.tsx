// Isolated local-library screenshot fixture. It is not imported by the product build.
// It mounts the real routes (the real AppShell and pages) on the path given by ?route=,
// after seeding Auden's IndexedDB through the app's own DAO and playlist store. No files are read.
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { queryClient } from '@/lib/queryClient';
import { localArt, localUriOf, libraryRoots, newTrack, openAudenDb, tracks, type TrackRow } from '@/auden/db';
import { artKeyOf, artUrlOf } from '@/auden/library/scan/diff';
import { refreshCoverFor } from '@/auden/playlists/covers';
import { createPlaylist, listPlaylists } from '@/auden/playlists/store';
import { routes } from '@/routes';
import '@/styles/global.css';

const ROOT_ID = 'shots-library-root';
const ROOT_NAME = 'Music';

interface SongSeed { title: string; artist: string; album: string; minutes: number; seconds: number; genre: string; year: number; track: number }

const songs: SongSeed[] = [
  { title: 'Midnight Drive', artist: 'Nova Lane', album: 'Neon Coast', minutes: 3, seconds: 42, genre: 'Synthwave', year: 2019, track: 1 },
  { title: 'Glass Horizon', artist: 'Nova Lane', album: 'Neon Coast', minutes: 4, seconds: 5, genre: 'Synthwave', year: 2019, track: 2 },
  { title: 'Static Bloom', artist: 'Mira Vale', album: 'Static Bloom EP', minutes: 3, seconds: 18, genre: 'Electronic', year: 2021, track: 1 },
  { title: 'Paper Lanterns', artist: 'Mira Vale', album: 'Static Bloom EP', minutes: 2, seconds: 57, genre: 'Electronic', year: 2021, track: 2 },
  { title: 'Slow Harbor', artist: 'The Tidewater Club', album: 'Low Tide', minutes: 4, seconds: 31, genre: 'Indie Rock', year: 2016, track: 1 },
  { title: 'Cinder Road', artist: 'The Tidewater Club', album: 'Low Tide', minutes: 3, seconds: 49, genre: 'Indie Rock', year: 2016, track: 2 },
  { title: 'Afterglow', artist: 'Lio Park', album: 'Afterglow', minutes: 3, seconds: 26, genre: 'Pop', year: 2023, track: 1 },
  { title: 'Kite String', artist: 'Lio Park', album: 'Afterglow', minutes: 3, seconds: 10, genre: 'Pop', year: 2023, track: 2 },
  { title: 'Velvet Static', artist: 'Ada Reyes', album: 'Quiet Machines', minutes: 5, seconds: 2, genre: 'Jazz', year: 2018, track: 1 },
  { title: 'Coffee Hour', artist: 'Ada Reyes', album: 'Quiet Machines', minutes: 3, seconds: 33, genre: 'Jazz', year: 2018, track: 2 },
  { title: 'Iron Pulse', artist: 'Rust & Bone', album: 'Forge', minutes: 3, seconds: 15, genre: 'Metal', year: 2020, track: 1 },
  { title: 'Lowlight', artist: 'Rust & Bone', album: 'Forge', minutes: 4, seconds: 12, genre: 'Metal', year: 2020, track: 2 },
  { title: 'Sunday Lines', artist: 'Hollis Grant', album: 'Porch Sessions', minutes: 2, seconds: 48, genre: 'Folk', year: 2014, track: 1 },
  { title: 'Borrowed Time', artist: 'Hollis Grant', album: 'Porch Sessions', minutes: 3, seconds: 55, genre: 'Folk', year: 2014, track: 2 },
];

// Playlist name -> indexes into `songs`.
const playlistSeeds: Array<{ title: string; picks: number[] }> = [
  { title: 'Night Drive', picks: [0, 1, 4, 8, 11, 5] },
  { title: 'Focus', picks: [3, 7, 9, 12] },
  { title: 'Gym', picks: [10, 11, 2, 6, 13] },
];

/** A stable hue (0-359) from a string, so each album keeps its colour across seeds. */
function hueOf(text: string): number {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return hash % 360;
}

/** A coloured square cover for an album: a hue gradient with its first letter large and translucent. */
async function coverFor(album: string): Promise<{ bytes: ArrayBuffer; mime: string }> {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable for the fixture covers');
  const hue = hueOf(album);
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, `hsl(${hue} 64% 60%)`);
  gradient.addColorStop(1, `hsl(${(hue + 52) % 360} 70% 34%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.font = `700 ${Math.round(size * 0.62)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(album.trim().charAt(0).toUpperCase() || '?', size / 2, size / 2 + size * 0.02);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('fixture cover encode failed'))), 'image/png'),
  );
  return { bytes: await blob.arrayBuffer(), mime: 'image/png' };
}

export const expectedSongTitles = songs.map((song) => song.title);
export const expectedPlaylists = Object.fromEntries(playlistSeeds.map((p) => [p.title, p.picks.map((i) => songs[i]!.title)]));

async function seed(): Promise<Record<string, string>> {
  const existing = await libraryRoots.get(ROOT_ID);
  if (!existing) {
    await libraryRoots.put({ id: ROOT_ID, name: ROOT_NAME, kind: 'files', addedAt: Date.UTC(2026, 11, 1), scannedAt: Date.UTC(2026, 11, 10) });
    const rowIds: number[] = [];
    // One cover per album, stored the way the scanner stores local art (local_art, keyed by artKeyOf).
    const albumArt = new Map<string, string>();
    for (const song of songs) {
      if (albumArt.has(song.album)) continue;
      const key = artKeyOf({ album: song.album, albumArtist: song.artist, artist: song.artist }, `${song.artist}/${song.album}`);
      await localArt.put({ key, ...(await coverFor(song.album)) });
      albumArt.set(song.album, artUrlOf(key));
    }
    for (const [index, song] of songs.entries()) {
      const relPath = `${song.artist}/${song.album}/${String(song.track).padStart(2, '0')} ${song.title}.m4a`;
      const row: TrackRow = newTrack({
        title: song.title,
        artist: song.artist,
        album: song.album,
        genre: song.genre,
        year: song.year,
        trackNumber: song.track,
        durationMs: (song.minutes * 60 + song.seconds) * 1000,
        durationText: `${song.minutes}:${String(song.seconds).padStart(2, '0')}`,
        localUri: localUriOf(ROOT_ID, relPath),
        path: relPath,
        folder: `${song.artist}/${song.album}`,
        sizeBytes: 4_000_000 + index * 1000,
        modifiedAt: Date.UTC(2026, 10, 1) + index,
        origin: 'LOCAL',
        addedAt: Date.UTC(2026, 11, 1) + index,
        thumbnailUrl: albumArt.get(song.album) ?? null,
      });
      rowIds.push(await tracks.add(row));
    }
    // Distinct, ascending creation times so the three lists keep this order (Night Drive, Focus, Gym).
    const db = await openAudenDb();
    for (const [index, playlist] of playlistSeeds.entries()) {
      const { id } = await createPlaylist(playlist.title, playlist.picks.map((i) => rowIds[i]!));
      const row = await db.get('playlist', id);
      if (row) await db.put('playlist', { ...row, createdAt: Date.UTC(2026, 11, 5) + index * 60_000, updatedAt: Date.UTC(2026, 11, 5) + index * 60_000 });
      await refreshCoverFor(id);
    }
  }
  const ids: Record<string, string> = {};
  for (const summary of await listPlaylists()) ids[summary.playlist.title] = summary.playlist.id;
  return ids;
}

// Keep the requested route: the fixture page itself is served at /shots-library.html.
const requested = new URLSearchParams(window.location.search).get('route') ?? '/local';
window.history.replaceState(null, '', requested);

const ready = seed().then((playlistIds) => {
  window.__libraryShotFixture = { ready: true, playlistIds, songTitles: expectedSongTitles, playlists: expectedPlaylists };
  const router = createBrowserRouter(routes);
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
});
ready.catch((error) => {
  window.__libraryShotFixture = { ready: false, error: String(error) };
  console.error('Library fixture failed to seed', error);
});

declare global {
  interface Window {
    __libraryShotFixture?: {
      ready: boolean;
      error?: string;
      playlistIds?: Record<string, string>;
      songTitles?: string[];
      playlists?: Record<string, string[]>;
    };
  }
}
