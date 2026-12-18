// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import type { TrackEntry } from '../db/schema';
import {
  addDays,
  buildTopPicks,
  chooseArtists,
  dayKey,
  GENERATED_KINDS,
  GeneratedKind,
  javaHash,
  minusYear,
  readStoredPicks,
  type HeardSong,
  type TopPick,
  type TopPickFetchers,
  type TopPickSource,
  writeStoredPicks,
} from './topPicks';

const DAY = 86_400_000;
// Local noon, so a day back or forward is still the same local day as the others.
const NOW = new Date(2026, 10, 15, 12).getTime();
const TODAY = dayKey(NOW);
const ago = (days: number) => dayKey(NOW - days * DAY);
const id = (n: number) => `v${String(n).padStart(10, '0')}`; // eleven characters, streamable

const track = (videoId: string, artist = 'Ana', title = `t-${videoId}`): Track => ({
  videoId,
  title,
  artists: [{ name: artist, id: null }],
  album: null,
  durationSec: null,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
});

/** A listening entry: `recentPlays` two days back, `oldPlays` on `oldDay` (a year back by default). */
function heard(
  n: number,
  over: { artist?: string; artistId?: string | null; plays?: number; recentPlays?: number; oldPlays?: number; oldDay?: string; last?: number; title?: string } = {},
): HeardSong {
  const artist = over.artist ?? 'Ana';
  const days: TrackEntry['days'] = {};
  if (over.recentPlays) days[ago(2)] = { ms: 1000, plays: over.recentPlays };
  if (over.oldPlays) days[over.oldDay ?? ago(365)] = { ms: 1000, plays: over.oldPlays };
  const plays = over.plays ?? (over.recentPlays ?? 0) + (over.oldPlays ?? 0);
  const entry: TrackEntry = {
    id: id(n),
    title: over.title ?? `Song ${n}`,
    artist,
    album: null,
    albumId: null,
    artistId: over.artistId === undefined ? null : over.artistId,
    art: null,
    ms: 1000,
    plays,
    last: over.last ?? NOW - DAY,
    days,
  };
  return { entry, track: track(id(n), artist, entry.title) };
}

const source = (over: Partial<TopPickSource> = {}): TopPickSource => ({
  heard: [],
  kept: [],
  likes: [],
  tags: new Map(),
  ...over,
});

const ids = (songs: Track[]) => songs.map((s) => s.videoId);
const pickOf = (picks: TopPick[], kind: GeneratedKind) => picks.find((p) => p.kind === kind);

/** Ten songs played three times two days back: enough for In loop on its own. */
const tenRecent = () => Array.from({ length: 10 }, (_, i) => heard(i + 1, { recentPlays: 3 }));

const fakeFetchers = (over: Partial<TopPickFetchers> = {}): TopPickFetchers => ({
  radio: async (videoId) => Array.from({ length: 12 }, (_, i) => track(`rad${videoId.slice(3, 4)}${String(i).padStart(6, '0')}`)),
  artistSongs: async () => ({ name: 'Artist Name', songs: Array.from({ length: 8 }, (_, i) => track(`deep${String(i).padStart(7, '0')}`)) }),
  ...over,
});

describe('day arithmetic', () => {
  it('names the local day and moves it on the calendar', () => {
    expect(TODAY).toBe('2026-11-15');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('goes a year back, and a leap day falls to February 28', () => {
    expect(minusYear('2026-11-15')).toBe('2025-11-15');
    expect(minusYear('2028-02-29')).toBe('2027-02-28');
  });

  it('hashes a day the way Java does, so the seed is the phone’s', () => {
    expect(javaHash('hello')).toBe(99162322);
  });
});

describe('buildTopPicks', () => {
  it('makes In loop from what was played lately, and leaves out a list of fewer than six songs', async () => {
    const { picks } = await buildTopPicks(source({ heard: tenRecent() }), NOW, null);
    const loop = pickOf(picks, GeneratedKind.IN_LOOP);
    expect(loop?.songs).toHaveLength(10);
    expect(loop?.day).toBe(TODAY);
    const { picks: few } = await buildTopPicks(source({ heard: tenRecent().slice(0, 4) }), NOW, null);
    expect(pickOf(few, GeneratedKind.IN_LOOP)).toBeUndefined();
  });

  it('falls back to the most repeated of all time when the last thirty days are thin', async () => {
    const old = Array.from({ length: 7 }, (_, i) => heard(100 + i, { plays: 9, oldPlays: 9, oldDay: ago(200) }));
    const { picks } = await buildTopPicks(source({ heard: old }), NOW, null);
    expect(ids(pickOf(picks, GeneratedKind.IN_LOOP)!.songs).sort()).toEqual(old.map((h) => h.track.videoId).sort());
  });

  it('is the same lists on the same day, and another order the next day', async () => {
    const src = source({ heard: tenRecent() });
    const a = await buildTopPicks(src, NOW, null);
    const b = await buildTopPicks(src, NOW + 3_600_000, null);
    expect(a.picks).toEqual(b.picks);
    const tomorrow = await buildTopPicks(src, NOW + DAY, null);
    expect(ids(pickOf(tomorrow.picks, GeneratedKind.IN_LOOP)!.songs)).not.toEqual(ids(pickOf(a.picks, GeneratedKind.IN_LOOP)!.songs));
  });

  it('makes Rediscover from songs loved once and not heard for forty-five days', async () => {
    const loved = Array.from({ length: 8 }, (_, i) => heard(200 + i, { plays: 6, last: NOW - 60 * DAY }));
    const recentLoved = Array.from({ length: 8 }, (_, i) => heard(300 + i, { plays: 6, last: NOW - 2 * DAY }));
    const { picks } = await buildTopPicks(source({ heard: [...loved, ...recentLoved] }), NOW, null);
    const rediscover = pickOf(picks, GeneratedKind.REDISCOVER)!;
    expect(rediscover.songs.every((s) => loved.some((h) => h.track.videoId === s.videoId))).toBe(true);
    expect(rediscover.songs).toHaveLength(8);
  });

  it('makes One year ago from the fortnight around this day a year back, titled by the year', async () => {
    const then = Array.from({ length: 7 }, (_, i) => heard(400 + i, { plays: 3, oldPlays: 3, oldDay: ago(365 - 2) }));
    const { picks } = await buildTopPicks(source({ heard: then }), NOW, null);
    const year = pickOf(picks, GeneratedKind.ONE_YEAR_AGO)!;
    expect(year.title).toBe('2025');
    expect(year.songs).toHaveLength(7);
  });

  it('makes the Likes Mix from every like with a title, at most fifty', async () => {
    const likes = Array.from({ length: 60 }, (_, i) => track(id(500 + i)));
    const { picks, complete } = await buildTopPicks(source({ likes: [...likes, track(id(999), 'x', '')] }), NOW, fakeFetchers());
    const mix = pickOf(picks, GeneratedKind.LIKES_MIX)!;
    expect(mix.songs).toHaveLength(50);
    expect(ids(mix.songs)).not.toContain(id(999));
    expect(complete).toBe(true);
  });

  it('makes the genre mix only of artists already played, from the tags of their songs', async () => {
    const artists = ['Ana', 'Bo', 'Cy'];
    const played: HeardSong[] = [];
    artists.forEach((artist, a) => {
      for (let i = 0; i < 4; i++) played.push(heard(600 + a * 10 + i, { artist, recentPlays: 2 + i }));
    });
    const tags = new Map([
      ['ana', ['indie rock', 'seen live']],
      ['bo', ['indie-rock']],
      ['cy', ['indie rock']],
    ]);
    const { picks } = await buildTopPicks(source({ heard: played, tags }), NOW, null);
    const genre = pickOf(picks, GeneratedKind.GENRE_MIX)!;
    expect(genre.title).toBe('Indie Rock');
    expect(genre.subtitle.split(', ').every((a) => artists.includes(a))).toBe(true);
    expect(genre.songs.every((s) => artists.includes(s.artists[0]!.name))).toBe(true);
    expect(genre.songs.length).toBeGreaterThanOrEqual(6);
  });

  it('asks YouTube Music only when it can be asked, and says the day is incomplete otherwise', async () => {
    const src = source({ heard: tenRecent() });
    const without = await buildTopPicks(src, NOW, null);
    expect(without.complete).toBe(false);
    expect(pickOf(without.picks, GeneratedKind.BECAUSE_YOU_LIKE)).toBeUndefined();
    expect(pickOf(without.picks, GeneratedKind.DEEP_CUTS)).toBeUndefined();
    const withFetchers = await buildTopPicks(src, NOW, fakeFetchers());
    expect(withFetchers.complete).toBe(true);
    expect(pickOf(withFetchers.picks, GeneratedKind.BECAUSE_YOU_LIKE)).toBeDefined();
  });

  it('makes Because you like from a station after the song played most, leaving that song out', async () => {
    const seedSong = heard(10, { plays: 5, recentPlays: 5, title: 'Seed Song', artist: 'Dee' });
    const seeds = [seedSong, ...Array.from({ length: 5 }, (_, i) => heard(20 + i, { plays: 2, recentPlays: 2 }))];
    const asked: string[] = [];
    const fetchers = fakeFetchers({
      radio: async (videoId) => {
        asked.push(videoId);
        return [track(videoId), ...Array.from({ length: 10 }, (_, i) => track(`sim${videoId.slice(3)}${String(i).padStart(4, '0')}`))];
      },
    });
    const { picks } = await buildTopPicks(source({ heard: seeds }), NOW, fetchers);
    const because = pickOf(picks, GeneratedKind.BECAUSE_YOU_LIKE)!;
    expect(because.title).toBe('Seed Song');
    expect(because.subtitle).toBe('Dee');
    expect(ids(because.songs)).not.toContain(seedSong.track.videoId);
    expect(asked.length).toBeGreaterThan(0);
  });

  it('makes New music for you from the stations of three other songs, nothing played and nothing twice', async () => {
    const played = tenRecent();
    const heardIds = new Set(played.map((h) => h.track.videoId));
    const fetchers = fakeFetchers({
      radio: async (videoId) => {
        // Every station offers the same two songs, one already heard, and a few of its own.
        const own = Array.from({ length: 8 }, (_, i) => track(`new${videoId.slice(3)}${String(i).padStart(4, '0')}`));
        return [track(played[0]!.track.videoId), track('shared000001'), track('shared000002'), ...own];
      },
    });
    const { picks } = await buildTopPicks(source({ heard: played }), NOW, fetchers);
    const fresh = pickOf(picks, GeneratedKind.NEW_FOR_YOU)!;
    expect(fresh.songs.some((s) => heardIds.has(s.videoId))).toBe(false);
    expect(new Set(ids(fresh.songs)).size).toBe(fresh.songs.length);
  });

  it('makes Deep cuts from the most played artist with a page, only the songs not yet heard', async () => {
    const played = tenRecent().map((h) => ({ ...h, entry: { ...h.entry, artistId: 'UCabc' } }));
    const heardIds = new Set(played.map((h) => h.track.videoId));
    const fetchers = fakeFetchers({
      artistSongs: async () => ({
        name: 'The Band',
        songs: [track(played[0]!.track.videoId), ...Array.from({ length: 8 }, (_, i) => track(`cut${String(i).padStart(8, '0')}`))],
      }),
    });
    const { picks } = await buildTopPicks(source({ heard: played }), NOW, fetchers);
    const cuts = pickOf(picks, GeneratedKind.DEEP_CUTS)!;
    expect(cuts.title).toBe('The Band');
    expect(cuts.songs.some((s) => heardIds.has(s.videoId))).toBe(false);
  });

  it('reports the day incomplete when a YouTube call fails, so it is tried again', async () => {
    const fetchers = fakeFetchers({
      radio: async () => {
        throw new Error('offline');
      },
    });
    const { complete, picks } = await buildTopPicks(source({ heard: tenRecent() }), NOW, fetchers);
    expect(complete).toBe(false);
    expect(pickOf(picks, GeneratedKind.BECAUSE_YOU_LIKE)).toBeUndefined();
  });

  it('offline, keeps only what plays with no connection and asks YouTube for nothing', async () => {
    const played = tenRecent();
    const offline = new Set(played.slice(0, 7).map((h) => h.track.videoId));
    let asked = false;
    const fetchers = fakeFetchers({
      radio: async () => {
        asked = true;
        return [];
      },
    });
    const { picks, complete } = await buildTopPicks(source({ heard: played, offline }), NOW, fetchers);
    expect(asked).toBe(false);
    expect(complete).toBe(true);
    expect(pickOf(picks, GeneratedKind.IN_LOOP)!.songs.every((s) => offline.has(s.videoId))).toBe(true);
  });

  it('lists the lists in the order of the phone’s Top Picks, eight at most', async () => {
    const likes = Array.from({ length: 8 }, (_, i) => track(id(700 + i)));
    const { picks } = await buildTopPicks(source({ heard: tenRecent(), likes }), NOW, fakeFetchers());
    const order = picks.map((p) => p.kind);
    expect(order).toEqual([...order].sort((a, b) => GENERATED_KINDS.indexOf(a) - GENERATED_KINDS.indexOf(b)));
    expect(order.length).toBeLessThanOrEqual(8);
  });
});

describe('chooseArtists', () => {
  it('returns a short genre whole, and at most six of a long one with its first artist', () => {
    const rng = () => 0.5;
    expect(chooseArtists(['a', 'b'], rng)).toEqual(['a', 'b']);
    const picked = chooseArtists(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], rng);
    expect(picked).toHaveLength(6);
    expect(picked[0]).toBe('a');
  });
});

describe('the day’s lists kept on the device', () => {
  beforeEach(() => localStorage.clear());

  it('gives the day’s lists back on that day only', () => {
    const picks: TopPick[] = [{ kind: GeneratedKind.IN_LOOP, day: TODAY, title: '', subtitle: '', songs: [track(id(1))] }];
    writeStoredPicks(TODAY, picks);
    expect(readStoredPicks(TODAY)).toEqual(picks);
    expect(readStoredPicks('2026-11-16')).toBeNull();
  });
});
