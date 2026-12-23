// Isolated Replay screenshot fixture. It is not imported by the product build.
// It mounts the real routes (the real AppShell, Home, Replay and the year story) on the path given by ?route=,
// after seeding Auden's IndexedDB with a deterministic year of listening (December last year to now) and the
// library rows those months refer to. Covers are drawn here, on a canvas: no network, no files.
import '@/auden/appearance/shape/start';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { queryClient } from '@/lib/queryClient';
import { newTrack, openAudenDb, type StoredBucket, type TrackEntry, type NameEntry, type DayStats } from '@/auden/db';
import { routes } from '@/routes';
import { buildReplayYear, computeReplayYear, replayYearOf, type YearSlide } from '@/auden/replay/year';
import '@/styles/global.css';
import { applyAccent, useAccent } from '@/auden/accent/accent';

applyAccent(useAccent.getState().accent);

interface Song { id: string; title: string; artist: string; album: string; genre: string; year: number; seconds: number; weight: number }
interface Album { name: string; artist: string; year: number }
interface Artist { name: string; genre: string; weight: number; hue: number }

// Invented names (not any real artist's); the weights make the listening look like one person's year.
const ARTISTS: Artist[] = [
  { name: 'Nova Lane', genre: 'Synthwave', weight: 9, hue: 280 },
  { name: 'Mira Vale', genre: 'Electronic', weight: 7, hue: 190 },
  { name: 'The Tidewater Club', genre: 'Indie Rock', weight: 6, hue: 205 },
  { name: 'Lio Park', genre: 'Pop', weight: 5, hue: 330 },
  { name: 'Ada Reyes', genre: 'Jazz', weight: 4, hue: 40 },
  { name: 'Rust & Bone', genre: 'Metal', weight: 2, hue: 10 },
  { name: 'Hollis Grant', genre: 'Folk', weight: 3, hue: 95 },
  { name: 'Kestrel Bay', genre: 'Ambient', weight: 4, hue: 160 },
  { name: 'Paper Moons', genre: 'Indie Rock', weight: 3, hue: 260 },
  { name: 'Ivy Harlow', genre: 'Pop', weight: 2, hue: 350 },
  { name: 'Sable Coast', genre: 'Electronic', weight: 3, hue: 215 },
  { name: 'Orion Field', genre: 'Synthwave', weight: 2, hue: 300 },
  { name: 'Juno Vale', genre: 'Jazz', weight: 2, hue: 25 },
  { name: 'The Lanterns', genre: 'Folk', weight: 1, hue: 120 },
];

const ALBUMS: Album[] = [
  { name: 'Neon Coast', artist: 'Nova Lane', year: 2019 },
  { name: 'Night Signal', artist: 'Nova Lane', year: 2024 },
  { name: 'Static Bloom EP', artist: 'Mira Vale', year: 2021 },
  { name: 'Glass Gardens', artist: 'Mira Vale', year: 2025 },
  { name: 'Low Tide', artist: 'The Tidewater Club', year: 2016 },
  { name: 'Harbour Lights', artist: 'The Tidewater Club', year: 2023 },
  { name: 'Afterglow', artist: 'Lio Park', year: 2023 },
  { name: 'Quiet Machines', artist: 'Ada Reyes', year: 2018 },
  { name: 'Forge', artist: 'Rust & Bone', year: 2020 },
  { name: 'Porch Sessions', artist: 'Hollis Grant', year: 2014 },
  { name: 'Slow Weather', artist: 'Hollis Grant', year: 2022 },
  { name: 'Tidal Hymns', artist: 'Kestrel Bay', year: 2021 },
  { name: 'Ember Atlas', artist: 'Kestrel Bay', year: 2025 },
  { name: 'Paper Hearts', artist: 'Paper Moons', year: 2022 },
  { name: 'Lowercase Sun', artist: 'Ivy Harlow', year: 2024 },
  { name: 'Cold Frequency', artist: 'Sable Coast', year: 2023 },
  { name: 'Grid Dreams', artist: 'Orion Field', year: 2020 },
  { name: 'Blue Hour Tapes', artist: 'Juno Vale', year: 2019 },
  { name: 'Lantern Songs', artist: 'The Lanterns', year: 2017 },
  { name: 'Velvet Lounge', artist: 'Ada Reyes', year: 2025 },
];

const SONG_TITLES = [
  'Midnight Drive', 'Glass Horizon', 'Chrome Heartbeat', 'Signal Fire', 'Neon Coast', 'Afterimage',
  'Static Bloom', 'Paper Lanterns', 'Slow Harbour', 'Cinder Road', 'Low Tide Blues', 'Lighthouse Call',
  'Afterglow', 'Kite String', 'Coffee Hour', 'Glitter Rain', 'Velvet Static', 'Blue Hour', 'Quiet Machine',
  'Morning Trains', 'Iron Pulse', 'Lowlight', 'Ember', 'Sunday Lines', 'Borrowed Time', 'Porch Light',
  'Tidal Hymn', 'Undertow', 'Ember Atlas', 'Paper Hearts', 'Lowercase Sun', 'Cold Frequency', 'Grid Dreams',
  'Carousel', 'Last Train Home', 'Lantern Song', 'Soft Machinery', 'Halo Drive', 'Saltwater Glow',
  'Overpass', 'Night Shift', 'Tin Roof Rain', 'Parallel', 'Harvest Moon Lane', 'Stillwater',
  'Lantern Road', 'Second Skin', 'Quiet Hours', 'Glasshouse', 'Feather Weight', 'Blue Static', 'Open Water', 'Dusk Patrol',
];

const ALBUM_OF = (artist: string) => ALBUMS.filter((a) => a.artist === artist);

// Songs: each artist gets four, spread over its albums (the title list is read in order, so it is fixed). Four,
// not two, so a genre of two artists has enough songs for a mix.
const SONGS: Song[] = (() => {
  const out: Song[] = [];
  let titleIndex = 0;
  for (const artist of ARTISTS) {
    const albums = ALBUM_OF(artist.name);
    for (let i = 0; i < 4; i++) {
      const album = albums[i % Math.max(albums.length, 1)];
      const title = SONG_TITLES[titleIndex++ % SONG_TITLES.length]!;
      out.push({
        id: `fx${String(out.length + 1).padStart(3, '0')}Ab`.padEnd(11, 'x').slice(0, 11),
        title,
        artist: artist.name,
        album: album?.name ?? 'Singles',
        genre: artist.genre,
        year: album?.year ?? 2022,
        seconds: 150 + ((out.length * 37) % 130),
        weight: artist.weight / (i + 1),
      });
    }
  }
  return out;
})();

/** A seeded generator, so every load of the fixture writes the same year. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A square cover drawn on a canvas: the artist's hue, a second hue, and the first letter, large and translucent. */
function coverOf(label: string, hue: number): string {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, `hsl(${hue} 66% 58%)`);
  gradient.addColorStop(1, `hsl(${(hue + 48) % 360} 72% 30%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  // Abstract shapes (never a letter that does not belong to the title), placed from the label so each cover differs.
  const seed = [...label].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.beginPath();
  ctx.arc(size * (0.35 + (seed % 30) / 100), size * (0.3 + ((seed >> 5) % 25) / 100), size * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(0, size * (0.62 + ((seed >> 9) % 20) / 100), size, size * 0.12);
  return canvas.toDataURL('image/png');
}

const artArt = new Map<string, string>();
function artOfArtist(name: string): string {
  const key = `artist:${name}`;
  let url = artArt.get(key);
  if (!url) {
    url = coverOf(name, ARTISTS.find((a) => a.name === name)?.hue ?? 200);
    artArt.set(key, url);
  }
  return url;
}
function artOfAlbum(name: string): string {
  const key = `album:${name}`;
  let url = artArt.get(key);
  if (!url) {
    const artist = ALBUMS.find((a) => a.name === name)?.artist ?? name;
    url = coverOf(name, (ARTISTS.find((a) => a.name === artist)?.hue ?? 200) + 18);
    artArt.set(key, url);
  }
  return url;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** The listener's old favourites stop being played on this day, so they are heard as Rediscover, not as recent. */
const RETIRED_AFTER = Date.UTC(2026, 8, 15);
const isRetiredSong = (song: Song): boolean => Number(song.id.slice(2, 5)) % 4 === 0;

/** Hour weights: a quiet night, a morning peak, an evening peak. */
const HOUR_WEIGHT = [1, 0.4, 0.2, 0.1, 0.1, 0.3, 1.2, 2.2, 2.6, 1.6, 1.2, 1.3, 1.6, 1.4, 1.2, 1.4, 1.8, 2.2, 2.6, 3.0, 3.2, 3.0, 2.2, 1.4];

/**
 * A year of listening, month by month: from December last year to today. Every month bucket has the song, artist and
 * album totals (and the days inside it) that the Replay reads.
 */
function listeningYear(now: Date): StoredBucket[] {
  const random = rng(20251201);
  const start = new Date(now.getFullYear() - 1, 11, 1);
  const buckets = new Map<string, StoredBucket>();
  const bucketOf = (month: string): StoredBucket => {
    let b = buckets.get(month);
    if (!b) {
      b = { version: 1, month, tracks: [], artists: [], albums: [], hours: new Array<number>(24).fill(0), days: {}, trackDays: null, artistDays: null, albumDays: null };
      buckets.set(month, b);
    }
    return b;
  };
  const trackMap = new Map<string, Map<string, TrackEntry>>();
  const artistMap = new Map<string, Map<string, NameEntry>>();
  const albumMap = new Map<string, Map<string, NameEntry>>();
  const bump = (entry: { ms: number; plays: number; days: Record<string, DayStats> }, iso: string, ms: number, plays: number) => {
    entry.ms += ms;
    entry.plays += plays;
    const d = (entry.days[iso] ??= { ms: 0, plays: 0 });
    d.ms += ms;
    d.plays += plays;
  };
  const totalWeight = SONGS.reduce((sum, s) => sum + s.weight, 0);
  const hourTotal = HOUR_WEIGHT.reduce((a, b) => a + b, 0);
  const pickSong = (afterRetirement: boolean): Song => {
    for (let attempt = 0; attempt < 12; attempt++) {
      let r = random() * totalWeight;
      let chosen = SONGS[0]!;
      for (const s of SONGS) {
        r -= s.weight;
        if (r <= 0) {
          chosen = s;
          break;
        }
      }
      if (!afterRetirement || !isRetiredSong(chosen)) return chosen;
    }
    return SONGS.find((s) => !isRetiredSong(s))!;
  };
  const pickHour = (): number => {
    let r = random() * hourTotal;
    for (let h = 0; h < 24; h++) {
      r -= HOUR_WEIGHT[h]!;
      if (r <= 0) return h;
    }
    return 23;
  };
  const end = now;
  for (let day = new Date(start); day <= end; day.setDate(day.getDate() + 1)) {
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    const december = day.getMonth() === 11;
    if (random() < 0.1) continue; // A day off the app.
    const minutes = (32 + random() * 95) * (weekend ? 1.25 : 1) * (december ? 1.15 : 1);
    const dayMs = Math.round(minutes * 60_000);
    const picks = 4 + Math.floor(random() * 6);
    const iso = isoOf(day);
    const month = iso.slice(0, 7);
    const bucket = bucketOf(month);
    const dom = day.getDate();
    bucket.days[dom] = (bucket.days[dom] ?? 0) + dayMs;
    let remaining = dayMs;
    const tracks = (trackMap.get(month) ?? new Map<string, TrackEntry>());
    const artists = (artistMap.get(month) ?? new Map<string, NameEntry>());
    const albums = (albumMap.get(month) ?? new Map<string, NameEntry>());
    trackMap.set(month, tracks);
    artistMap.set(month, artists);
    albumMap.set(month, albums);
    for (let p = 0; p < picks; p++) {
      const song = pickSong(day.getTime() >= RETIRED_AFTER);
      const share = p === picks - 1 ? remaining : Math.min(remaining, Math.round((dayMs / picks) * (0.5 + random())));
      remaining -= share;
      if (share <= 0) continue;
      const hour = pickHour();
      bucket.hours[hour]! += share;
      const artist = ARTISTS.find((a) => a.name === song.artist)!;
      const album = song.album;
      const trackEntry = tracks.get(song.id) ?? {
        id: song.id, title: song.title, artist: song.artist, album, albumId: null, artistId: null,
        art: artOfAlbum(album), ms: 0, plays: 0, last: 0, days: {},
      };
      trackEntry.last = Math.max(trackEntry.last, day.getTime() + hour * 3_600_000);
      bump(trackEntry, iso, share, 1);
      tracks.set(song.id, trackEntry);
      const artistEntry = artists.get(artist.name) ?? { name: artist.name, sub: null, art: artOfArtist(artist.name), id: null, ms: 0, plays: 0, key: null, days: {} };
      bump(artistEntry, iso, share, 1);
      artists.set(artist.name, artistEntry);
      const albumEntry = albums.get(album) ?? { name: album, sub: song.artist, art: artOfAlbum(album), id: null, ms: 0, plays: 0, key: null, days: {} };
      bump(albumEntry, iso, share, 1);
      albums.set(album, albumEntry);
    }
  }
  for (const [month, b] of buckets) {
    b.tracks = [...(trackMap.get(month)?.values() ?? [])].sort((x, y) => y.ms - x.ms);
    b.artists = [...(artistMap.get(month)?.values() ?? [])].sort((x, y) => y.ms - x.ms);
    b.albums = [...(albumMap.get(month)?.values() ?? [])].sort((x, y) => y.ms - x.ms);
  }
  return [...buckets.values()].sort((x, y) => x.month.localeCompare(y.month));
}

interface Seeded {
  ready: true;
  year: number;
  slides: YearSlide[];
  songs: number;
  months: number;
}

async function seed(now: Date): Promise<Seeded> {
  const db = await openAudenDb();
  const buckets = listeningYear(now);
  if ((await db.count('listening')) === 0) {
    const tx = db.transaction(['listening', 'track'], 'readwrite');
    for (const bucket of buckets) await tx.objectStore('listening').put(bucket);
    if ((await tx.objectStore('track').count()) === 0) {
      for (const song of SONGS) {
        const row = newTrack({
          videoId: song.id,
          title: song.title,
          artist: song.artist,
          album: song.album,
          genre: song.genre,
          year: song.year,
          durationMs: song.seconds * 1000,
          durationText: `${Math.floor(song.seconds / 60)}:${pad2(song.seconds % 60)}`,
          thumbnailUrl: artOfAlbum(song.album),
          origin: 'YTM',
          addedAt: Date.UTC(2026, 0, 1),
        });
        await tx.objectStore('track').add(row);
      }
    }
    await tx.done;
  }
  const year = replayYearOf(now) ?? now.getFullYear();
  const story = buildReplayYear(computeReplayYear(buckets, year));
  return { ready: true, year, slides: story.slides, songs: SONGS.length, months: buckets.length };
}

declare global {
  interface Window {
    __replayShotFixture?: Seeded | { ready: false; error: string };
  }
}

// Keep the requested route: the fixture page itself is served at /shots-replay.html. ?route= carries a path and query.
const requested = new URLSearchParams(window.location.search).get('route') ?? '/home';
window.history.replaceState(null, '', requested);

seed(new Date()).then((fixture) => {
  window.__replayShotFixture = fixture;
  const router = createBrowserRouter(routes);
  Object.assign(window, { __bcRouter: router, __bcQuery: queryClient });
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}).catch((error) => {
  window.__replayShotFixture = { ready: false, error: String(error) };
  console.error('Replay fixture failed to seed', error);
});
