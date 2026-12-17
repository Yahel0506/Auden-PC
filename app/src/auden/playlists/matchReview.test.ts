// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { SpotifyTrack } from '@bitchord/shared/bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';
import { closeAudenDb, openAudenDb } from '../db/schema';
import type { SaveOutcome } from './cloudSaver';

// The search is what the match store asks; the matcher's scoring is not under test here.
vi.mock('@/data/music/api', () => ({ searchSongs: vi.fn() }));

const { searchSongs } = await import('@/data/music/api');
const { MatchStatus, resolveSpotifyTrack, setManualMatch } = await import('@/data/spotify/matches');
const { saveSpotifyPlaylist } = await import('./cloudSaver');
const { entriesOf, bySource } = await import('./store');
const { canReviewMatches, readReviewRows, reviewRows, retryMissing, undoPick } = await import('./matchReview');
const { replaceSpotifyMatch } = await import('./manualMatch');

const yt = (videoId: string, title = 'Hello'): Track => ({
  videoId,
  title,
  artists: [{ name: 'Adele', id: null }],
  album: null,
  durationSec: 295,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
});
const sp = (id: string, title = 'Hello'): SpotifyTrack => ({ id, title, artist: 'Adele', album: '25', durationMs: 295_000, imageUrl: null });

let hits: Track[] = [];
const ok: SaveOutcome = { playlistId: 'x', created: false, added: 0, removed: 0, name: 'x', unmatched: 0 };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  hits = [yt('vid1')];
  vi.mocked(searchSongs).mockImplementation(async () => hits);
});
afterEach(async () => {
  await closeAudenDb();
  vi.clearAllMocks();
});

/** Saves a Spotify copy of [items], each matched the way the real sync matches (remembered in the match store). */
async function saveCopy(items: SpotifyTrack[]) {
  await saveSpotifyPlaylist(
    {
      youtube: async () => ({ title: '', thumbnail: null, tracks: [] as Track[] }),
      spotify: {
        tracks: async () => ({ items, complete: true }),
        match: async (item: SpotifyTrack) => {
          const r = await resolveSpotifyTrack(item);
          return r.status === 'found' ? r.track : null;
        },
      },
    },
    'P',
  );
  return (await bySource('spotify:playlist:P'))!;
}

describe('canReviewMatches', () => {
  it('is for a saved Spotify copy only', () => {
    expect(canReviewMatches({ sourceId: 'spotify:playlist:abc' })).toBe(true);
    expect(canReviewMatches({ sourceId: 'VLPL123' })).toBe(false);
    expect(canReviewMatches({ sourceId: null })).toBe(false);
    expect(canReviewMatches(null)).toBe(false);
  });
});

describe('reviewRows', () => {
  it('lists the Spotify order, then the copy\'s songs the list no longer shows, with a status for each', () => {
    const rows = reviewRows(
      [sp('a', 'A'), sp('b', 'B')],
      [
        { entry: { fromSpotifyId: 'a' }, row: { title: 'A (YT)', artist: 'X' } },
        { entry: { fromSpotifyId: 'z' }, row: { title: 'Z (YT)', artist: 'Y' } },
      ],
      new Map([['a', { status: MatchStatus.MANUAL }]]),
    );
    expect(rows.map((r) => [r.spotifyId, r.status, r.listed])).toEqual([
      ['a', 'fixed', true],
      ['b', 'missing', true],
      ['z', 'matched', false],
    ]);
    expect(rows[0]).toMatchObject({ title: 'A', ytTitle: 'A (YT)', ytArtist: 'X' });
    expect(rows[1]).toMatchObject({ ytTitle: null, spotify: expect.objectContaining({ id: 'b' }) });
  });

  it('a song the copy holds, not picked, is matched', () => {
    const [row] = reviewRows([sp('a')], [{ entry: { fromSpotifyId: 'a' }, row: { title: 'A', artist: 'X' } }], new Map([['a', { status: MatchStatus.AUTO }]]));
    expect(row!.status).toBe('matched');
  });
});

describe('readReviewRows', () => {
  it('reads the copy and the remembered matches from the database', async () => {
    await saveCopy([sp('s1')]);
    await setManualMatch('s2', yt('picked', 'Picked'));
    const playlist = (await bySource('spotify:playlist:P'))!;
    const rows = await readReviewRows(playlist.id, [sp('s1'), sp('s2')]);
    expect(rows.map((r) => [r.spotifyId, r.status])).toEqual([
      ['s1', 'matched'],
      ['s2', 'fixed'],
    ]);
  });
});

describe('undoPick', () => {
  it('forgets the pick, looks the song up again, and the copy takes the automatic match', async () => {
    const playlist = await saveCopy([sp('s1')]);
    await setManualMatch('s1', yt('picked', 'Picked'));
    await replaceSpotifyMatch('s1', yt('picked', 'Picked'));
    const [row] = await readReviewRows(playlist.id, [sp('s1')]);
    expect(row!.status).toBe('fixed');

    const resave = vi.fn(async () => ok);
    expect(await undoPick(row!, resave)).toBe(true);
    expect(resave).toHaveBeenCalledTimes(1);
    expect((await entriesOf(playlist.id)).map((e) => e.row?.videoId)).toEqual(['vid1']);
    expect((await (await openAudenDb()).get('spotify_match', 's1'))?.status).toBe(MatchStatus.AUTO);
  });

  it('a song with no automatic match goes missing: its entry is dropped', async () => {
    const playlist = await saveCopy([sp('s1')]);
    await setManualMatch('s1', yt('picked', 'Picked'));
    await replaceSpotifyMatch('s1', yt('picked', 'Picked'));
    const [row] = await readReviewRows(playlist.id, [sp('s1')]);
    hits = [];
    expect(await undoPick(row!, async () => ok)).toBe(true);
    expect(await entriesOf(playlist.id)).toEqual([]);
    expect((await (await openAudenDb()).get('spotify_match', 's1'))?.status).toBe(MatchStatus.MISSING);
  });

  it('does nothing for a song that was not picked, and reports a failed sync', async () => {
    const playlist = await saveCopy([sp('s1')]);
    const [row] = await readReviewRows(playlist.id, [sp('s1')]);
    const resave = vi.fn(async () => ok);
    expect(await undoPick(row!, resave)).toBe(false);
    expect(resave).not.toHaveBeenCalled();

    await setManualMatch('s1', yt('picked'));
    await replaceSpotifyMatch('s1', yt('picked'));
    const [fixed] = await readReviewRows(playlist.id, [sp('s1')]);
    expect(await undoPick(fixed!, async () => ({ failed: 'offline' }))).toBe(false);
  });
});

describe('retryMissing', () => {
  it('searches again the songs not found, and brings the copy up to date', async () => {
    const playlist = await saveCopy([sp('s1')]);
    hits = [];
    const [missing] = await readReviewRows(playlist.id, [sp('s9')]);
    expect(missing!.status).toBe('missing');
    await resolveSpotifyTrack(sp('s9'));
    expect((await (await openAudenDb()).get('spotify_match', 's9'))?.status).toBe(MatchStatus.MISSING);

    hits = [yt('late', 'Hello')];
    const resave = vi.fn(async () => ok);
    expect(await retryMissing([{ ...missing!, spotify: sp('s9') }], resave)).toBe(true);
    expect(resave).toHaveBeenCalledTimes(1);
    expect(await resolveSpotifyTrack(sp('s9'))).toMatchObject({ status: 'found', track: { videoId: 'late' } });
  });
});
