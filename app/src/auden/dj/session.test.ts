// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

// The real player over fake decks: a load resolves at once and records what was asked for.
const loads: { id: string; kind: string; autoplay: boolean | undefined }[] = [];

vi.mock('@/playback/deck', () => ({
  MediaDeck: class {
    mode: 'file' | 'youtube' | null = null;
    youtube = null;
    onFallback = () => {};
    private v = 0;
    get version() {
      return this.v;
    }
    async load(medium: { kind: string }, id: string, options: { autoplay?: boolean } = {}) {
      this.v++;
      // 'file' keeps the picture player (and Shaka) out of the test.
      this.mode = 'file';
      loads.push({ id, kind: medium.kind, autoplay: options.autoplay });
      return {
        videoId: id,
        title: '',
        author: '',
        durationSec: 180,
        thumbnails: [],
        client: 'test',
        format: '',
        stream: { codec: null, itag: null, bitrateKbps: null, sampleRateHz: null, channels: null, mode: 'file' },
        loudnessDb: null,
      };
    }
    async stop() {
      this.v++;
    }
  },
}));
vi.mock('@/playback/fileEngine', () => ({
  FileEngine: class {
    onFatal = () => {};
  },
}));
vi.mock('@/extension/useExtension', () => ({ extensionQueryKey: ['extension'] }));
vi.mock('@/lib/queryClient', () => ({ queryClient: { getQueryData: () => ({ info: { capabilities: ['yt'] } }) } }));
vi.mock('@/data/music/api', () => ({ fetchRadio: async () => ({ candidates: [], seedIsVideo: false }) }));

const { usePlayer } = await import('@/state/player');
const { startDj, stopDj, steerDj, useDj, resetDjForTests, themeLabel } = await import('@/auden/dj/session');
const { useDjSettings } = await import('@/auden/dj/settings');
const { useDjSets } = await import('@/auden/dj/savedSets');
const { useParty } = await import('@/party/listenTogether');
const { heldClipCount } = await import('@/playback/clips');
const { djTrack, DjMood } = await import('@/auden/dj/model');
import type { DjDeps } from '@/auden/dj/session';
import { type Clip, readingMs } from '@/auden/dj/voice';

const vid = (n: number) => String.fromCharCode(97 + (n % 26)).repeat(10) + String.fromCharCode(97 + Math.floor(n / 26));
const ARTISTS = ['Ana', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kai', 'Lia'];
const GENRES = ['rock', 'jazz', 'pop', 'folk'];
function pool(n = 72) {
  const tracks = Array.from({ length: n }, (_, i) =>
    djTrack({ id: vid(i), title: `Song ${i}`, artist: ARTISTS[i % 12]!, album: `Album ${Math.floor(i / 3)}`, genre: GENRES[i % 4]!, year: 1990 + (i % 4) * 10, plays: 5 + (i % 7), plays30: i % 3, lastPlayedAt: 1000, addedAt: i, trackNumber: Math.floor(i / 4) + 1 }),
  );
  const playable = new Map(tracks.map((t) => [t.id, { videoId: t.id, title: t.title, artists: [{ name: t.artist, id: null }], album: null, durationSec: 180, explicit: false, thumbnail: null, index: null, plays: null } as Track] as const));
  return { tracks, playable };
}
const goodClip = (): Clip => ({ blob: new Blob(['voice'], { type: 'audio/wav' }), durationMs: 1500, envelope: new Float32Array(120).fill(0.5) });
const deps = (over: Partial<DjDeps> = {}): DjDeps => ({
  loadPool: async () => pool(),
  speak: async () => ({ clip: goodClip() }),
  search: async () => [],
  now: () => 1_700_000_000_000,
  rand: () => 0.9,
  openingBudgetMs: 50,
  ...over,
});
const flush = () => new Promise((resolve) => setTimeout(resolve, 5));
const names = () => usePlayer.getState().queue.map((e) => (e.track.source === 'clip' ? 'clip' : 'song'));

beforeEach(() => {
  loads.length = 0;
  localStorage.clear();
  resetDjForTests();
  useParty.setState({ code: null } as never);
  useDjSettings.setState({ voice: true, chatty: false, language: 'en', blockSize: 5 });
  usePlayer.setState({ queue: [], index: -1, nowPlaying: null, status: 'idle', shuffle: true, repeat: 'all', autoplay: true });
});
afterEach(() => resetDjForTests());

describe('starting', () => {
  it('queues the opening clip first, then its songs, with shuffle, repeat and AutoPlay off, and shows the words', async () => {
    const r = await startDj(async () => pool(), '', deps());
    expect(r).toEqual({ ok: true });
    await flush();
    expect(names()[0]).toBe('clip');
    // The first set is clip + songs; the next is already planned behind it (one set ahead).
    expect(names().slice(1, 5).every((n) => n === 'song')).toBe(true);
    expect(names().length).toBeGreaterThanOrEqual(1 + 4);
    const { shuffle, repeat, autoplay } = usePlayer.getState();
    expect({ shuffle, repeat, autoplay }).toEqual({ shuffle: false, repeat: 'off', autoplay: false });
    expect(useDj.getState().phase).toBe('on');
    expect(useDj.getState().line).toBeTruthy();
    expect(usePlayer.getState().queue[0]!.source!.id).toBe('dj');
  });
  it('with no voice the words still get the DJ’s own screen: a silent clip before the first song, and a notice', async () => {
    const r = await startDj(async () => pool(), '', deps({ speak: async () => ({ failed: 'no_key' as const }) }));
    expect(r.ok).toBe(true);
    await flush();
    expect(names().slice(0, 5)).toEqual(['clip', 'song', 'song', 'song', 'song']);
    expect(usePlayer.getState().queue[0]!.track.durationSec).toBe(readingMs(useDj.getState().line!) / 1000);
    expect(useDj.getState().line).toBeTruthy();
    expect(useDj.getState().notice).toMatch(/voice/i);
    usePlayer.getState().next();
    await flush();
    expect(useDj.getState().voice).toBeNull();
  });
  it('a DJ with no voice can be stopped: its silent clips go, and the settings come back', async () => {
    await startDj(async () => pool(), '', deps({ speak: async () => ({ failed: 'no_key' as const }) }));
    expect(names()).toContain('clip');
    expect(useDj.getState().phase).toBe('on');
    stopDj();
    expect(names()).not.toContain('clip');
    expect(useDj.getState().phase).toBe('idle');
    expect(usePlayer.getState().autoplay).toBe(true);
  });
  it('voice off in settings never asks the proxy', async () => {
    useDjSettings.setState({ voice: false });
    let asked = 0;
    await startDj(async () => pool(), '', deps({ speak: async () => (asked++, { failed: 'unknown' as const }) }));
    expect(asked).toBe(0);
    expect(names()[0]).toBe('clip');
  });
  it('refuses in a party, and without enough music, and says why', async () => {
    useParty.setState({ code: 'ABCD' } as never);
    expect(await startDj(async () => pool(), '', deps())).toEqual({ ok: false, reason: 'party' });
    expect(usePlayer.getState().queue).toHaveLength(0);
    useParty.setState({ code: null } as never);
    expect(await startDj(async () => pool(3), '', deps({ loadPool: async () => pool(3) }))).toEqual({ ok: false, reason: 'not_enough_music' });
    expect(useDj.getState().phase).toBe('idle');
    expect(useDj.getState().notice).toMatch(/music/i);
  });
  it('a request is read against the library: the first set obeys it', async () => {
    await startDj(async () => pool(), 'something by Cy', deps());
    await flush();
    const songs = usePlayer.getState().queue.filter((e) => e.track.source !== 'clip').map((e) => e.track.artists[0]!.name);
    expect(songs.length).toBeGreaterThan(0);
    expect(songs.slice(0, 5).every((a) => a === 'Cy')).toBe(true);
  });
});

describe('the name of a set', () => {
  it('is words, never the theme’s own key', () => {
    expect(themeLabel({ theme: { type: 'playlist', name: 'Road songs' } })).toBe('Road songs');
    expect(themeLabel({ theme: { type: 'request', text: 'rock de los 90' } })).toBe('Rock de los 90');
    for (const theme of [...Object.values(DjMood).map((mood) => ({ type: 'mood', mood }) as const), { type: 'favorites' }, { type: 'rediscover' }, { type: 'fresh' }, { type: 'discover' }, { type: 'decade', decade: 1990 }] as const) {
      expect(themeLabel({ theme })).not.toMatch(/[._]|^[a-z]/);
    }
  });
});

describe('the next set', () => {
  it('is planned one set ahead: starting set N asks for set N+1 (each spoken set is one voice request)', async () => {
    let spoken = 0;
    await startDj(async () => pool(), '', deps({ rand: () => 0.9, speak: async () => (spoken++, { clip: goodClip() }) }));
    await flush();
    expect(spoken).toBe(2); // the opening, and the next set already rendering behind it
    for (let i = 0; i < 12 && spoken < 3; i++) {
      usePlayer.getState().next();
      await flush();
    }
    expect(spoken).toBeGreaterThanOrEqual(3);
  });
  it('a voice that never arrives does not make the DJ go quiet, and the name shown is the playing set’s', async () => {
    useDjSettings.setState({ blockSize: 4 });
    await startDj(async () => pool(400), '', deps({ rand: () => 0, speak: async () => ({ failed: 'network' }) as never }));
    await flush();
    const first = useDj.getState().theme;
    let said = 1;
    for (let set = 0; set < 2; set++) {
      const line = useDj.getState().line;
      if (set === 0) expect(useDj.getState().theme).toBe(first);
      // The set's silent clip and its four songs.
      for (let i = 0; i < 5; i++) {
        usePlayer.getState().next();
        await flush();
      }
      if (useDj.getState().line !== line) said++;
    }
    expect(said).toBe(3);
  });
  it('with the voice off, a set’s words appear when it starts', async () => {
    useDjSettings.setState({ voice: false });
    await startDj(async () => pool(), '', deps({ rand: () => 0.9 }));
    await flush();
    const first = useDj.getState().line;
    expect(first).toBeTruthy();
    let changed = false;
    for (let i = 0; i < 14 && !changed; i++) {
      usePlayer.getState().next();
      await flush();
      const line = useDj.getState().line;
      changed = !!line && line !== first;
    }
    expect(changed).toBe(true);
  });
});

describe('the songs a session played', () => {
  it('are kept with the session as they start, once each, and the list starts afresh with the next one', async () => {
    const card = { id: 'typed:x', section: 'START' as const, kind: 'FOR_YOU' as const, preview: [], covers: [], songs: 0, request: { text: 'x' }, regenerable: false };
    useDjSets.setState({ recent: [], saved: [], current: null });
    useDjSets.getState().started(card);
    await startDj(async () => pool(), '', deps({ speak: async () => ({ failed: 'no_key' as const }) }));
    await flush();
    for (let i = 0; i < 3; i++) {
      usePlayer.getState().next();
      await flush();
    }
    const kept = useDjSets.getState().recent[0]!.tracks ?? [];
    expect(kept.length).toBeGreaterThanOrEqual(2);
    expect(new Set(kept.map((t) => t.videoId)).size).toBe(kept.length);
    useDjSets.getState().started(card);
    expect(useDjSets.getState().recent[0]!.tracks).toEqual([]);
  });
});

describe('running out', () => {
  it('a library too small to keep making sets: the DJ steps aside, the queue plays out and the settings come back', async () => {
    await startDj(async () => pool(8), '', deps({ loadPool: async () => pool(8) }));
    await flush();
    for (let i = 0; i < 30 && useDj.getState().phase !== 'idle'; i++) {
      usePlayer.getState().next();
      await flush();
    }
    expect(useDj.getState().phase).toBe('idle');
    expect(useDj.getState().notice).toMatch(/everything/);
    expect(usePlayer.getState().autoplay).toBe(true);
  });
});

describe('races', () => {
  it('playing something yourself while the DJ is still rendering its opening: the DJ gives way and the album plays', async () => {
    let release!: (c: { clip: Clip }) => void;
    const slow = new Promise<{ clip: Clip }>((res) => (release = res));
    const started = startDj(async () => pool(), '', deps({ speak: () => slow, openingBudgetMs: 5000 }));
    await flush();
    usePlayer.getState().playTracks([pool().playable.get(vid(3))!, pool().playable.get(vid(4))!], 0, { title: 'album', type: 'album' });
    await flush();
    release({ clip: goodClip() });
    expect(await started).toEqual({ ok: false, reason: 'busy' });
    await flush();
    expect(names()).toEqual(['song', 'song']);
    expect(usePlayer.getState().shuffle).toBe(true); // nothing was held
    expect(useDj.getState().phase).toBe('idle');
    expect(heldClipCount()).toBe(0);
  });
  it('a second start while one is starting is turned away', async () => {
    let release!: (c: { clip: Clip }) => void;
    const slow = new Promise<{ clip: Clip }>((res) => (release = res));
    const first = startDj(async () => pool(), '', deps({ speak: () => slow, openingBudgetMs: 5000 }));
    await flush();
    expect(await startDj(async () => pool(), '', deps())).toEqual({ ok: false, reason: 'busy' });
    release({ clip: goodClip() });
    expect((await first).ok).toBe(true);
  });
  it('an append still rendering when a steer lands is thrown away: its set is not queued behind the ask', async () => {
    const gates: Array<(c: { clip: Clip }) => void> = [];
    let calls = 0;
    const speakGated: DjDeps['speak'] = () => {
      calls++;
      if (calls <= 1) return Promise.resolve({ clip: goodClip() }); // the opening is immediate
      return new Promise((res) => gates.push(res as never));
    };
    await startDj(async () => pool(), '', deps({ speak: speakGated, rand: () => 0.9 }));
    await flush(); // the next set (an append) is now waiting on its voice: gates[0]
    expect(gates).toHaveLength(1);
    const steering = steerDj('Di'); // the steer's own voice: gates[1]
    await flush();
    gates[1]!({ clip: goodClip() });
    expect((await steering).ok).toBe(true);
    const afterSteer = usePlayer.getState().queue.length;
    gates[0]!({ clip: goodClip() }); // the stale append finally finishes
    await flush();
    expect(usePlayer.getState().queue.length).toBe(afterSteer); // nothing was added behind the steer's set
  });
});

describe('words on screen', () => {
  it('the opening line and the voice notice are in the session state the DJ screen reads', async () => {
    await startDj(async () => pool(), '', deps({ speak: async () => ({ failed: 'no_key' as const }) }));
    const { line, notice } = useDj.getState();
    expect(line).toMatch(/\w+/);
    expect(notice).toMatch(/voice/i);
  });
});

describe('pending: the DJ is choosing', () => {
  it('is up from the ask until the set is cut to, with what was asked for, then down', async () => {
    let release!: (c: { clip: Clip }) => void;
    const slow = new Promise<{ clip: Clip }>((res) => (release = res));
    const starting = startDj(async () => pool(), 'something by Cy', deps({ speak: () => slow, openingBudgetMs: 5000 }));
    await flush();
    expect(useDj.getState()).toMatchObject({ phase: 'starting', pending: true, request: 'something by Cy' });
    release({ clip: goodClip() });
    await starting;
    expect(useDj.getState()).toMatchObject({ pending: false, request: null });
  });
  it('a steer raises it while the new set renders, and lowers it when the cut is made', async () => {
    const gates: Array<(c: { clip: Clip }) => void> = [];
    let calls = 0;
    const speak: DjDeps['speak'] = () => (++calls <= 1 ? Promise.resolve({ clip: goodClip() }) : new Promise((res) => gates.push(res as never)));
    await startDj(async () => pool(), '', deps({ speak, rand: () => 0.9 }));
    await flush(); // the append waits on its voice: gates[0]
    expect(useDj.getState().pending).toBe(false);
    const steering = steerDj('Di'); // the steer's voice: gates[1]
    await flush();
    expect(useDj.getState()).toMatchObject({ phase: 'on', pending: true, request: 'Di' });
    gates[1]!({ clip: goodClip() });
    expect((await steering).ok).toBe(true);
    expect(useDj.getState()).toMatchObject({ phase: 'on', pending: false, request: null });
  });
  it('a failed start leaves it down', async () => {
    await startDj(async () => pool(3), '', deps({ loadPool: async () => pool(3) }));
    expect(useDj.getState()).toMatchObject({ phase: 'idle', pending: false, request: null });
  });
  it('stopping drops it', async () => {
    await startDj(async () => pool(), '', deps());
    useDj.setState({ pending: true });
    stopDj();
    expect(useDj.getState().pending).toBe(false);
  });
});

describe('stopping and steering', () => {
  it('stop removes the clips, keeps the songs, and gives shuffle, repeat and AutoPlay back', async () => {
    await startDj(async () => pool(), '', deps());
    await flush();
    const songsBefore = names().filter((n) => n === 'song').length;
    stopDj();
    await flush();
    expect(names().includes('clip')).toBe(false);
    expect(names().filter((n) => n === 'song').length).toBe(songsBefore);
    const { shuffle, repeat, autoplay } = usePlayer.getState();
    expect({ shuffle, repeat, autoplay }).toEqual({ shuffle: true, repeat: 'all', autoplay: true });
    expect(useDj.getState().phase).toBe('idle');
  });
  it('playing something yourself ends the session without touching the queue, and restores the settings', async () => {
    await startDj(async () => pool(), '', deps());
    await flush();
    usePlayer.getState().playTracks([pool().playable.get(vid(3))!], 0, { title: 'mine', type: 'other' });
    await flush();
    expect(useDj.getState().phase).toBe('idle');
    expect(names()).toEqual(['song']);
    expect(usePlayer.getState().shuffle).toBe(true);
  });
  it('steering cuts to a new set that obeys the new ask; an unmatched clip is never left held', async () => {
    await startDj(async () => pool(), '', deps());
    await flush();
    const r = await steerDj('Di');
    expect(r).toEqual({ ok: true });
    await flush();
    const now = usePlayer.getState();
    expect(now.queue[now.index]!.track.source).toBe('clip');
    const upcoming = now.queue.slice(now.index + 1).filter((e) => e.track.source !== 'clip').map((e) => e.track.artists[0]!.name);
    expect(upcoming.slice(0, 5).every((a) => a === 'Di')).toBe(true);
  });
  it('an ask the library cannot answer is searched for, and the DJ only chooses itself when nothing turns up', async () => {
    const hits = Array.from({ length: 6 }, (_, i) => ({ videoId: `found00000${i}`, title: `Hit ${i}`, artists: [{ name: `New ${i}`, id: null }], album: null, durationSec: 180, explicit: false, thumbnail: null, index: null, plays: null }) as Track);
    const search = vi.fn(async () => hits);
    await startDj(async () => pool(), '', deps({ search }));
    await flush();
    expect(await steerDj('Coldplay')).toEqual({ ok: true });
    await flush();
    const now = usePlayer.getState();
    const songs = now.queue.slice(now.index).filter((e) => e.track.source !== 'clip').map((e) => e.track.title);
    expect(songs[0]).toMatch(/^Hit/);
    search.mockResolvedValue([]);
    expect(await steerDj('Nobody Known')).toEqual({ ok: true });
  });
  it('an ask used up does not end the session: the DJ goes on with its own choice', async () => {
    const small = pool(72);
    small.tracks = small.tracks.filter((t) => t.artist !== 'Di' || Number(t.title.slice(5)) < 40); // four songs of Di
    await startDj(async () => small, '', deps());
    await flush();
    expect(await steerDj('Di')).toEqual({ ok: true });
    await flush();
    await flush();
    expect(useDj.getState().phase).toBe('on');
    const artists = usePlayer.getState().queue.filter((e) => e.track.source !== 'clip').map((e) => e.track.artists[0]!.name);
    expect(artists.at(-1)).not.toBe('Di');
  });
  it('asking by hand for something already played plays it again instead of doing nothing', async () => {
    const small = pool(72);
    small.tracks = small.tracks.filter((t) => t.artist !== 'Di' || Number(t.title.slice(5)) < 40);
    await startDj(async () => small, 'Di', deps());
    await flush();
    expect(await steerDj('Di')).toEqual({ ok: true });
    const now = usePlayer.getState();
    expect(now.queue.slice(now.index).find((e) => e.track.source !== 'clip')!.track.artists[0]!.name).toBe('Di');
  });
  it('a cut to a new set never says "that was…"', async () => {
    const said: string[] = [];
    for (let i = 0; i < 8; i++) {
      await startDj(async () => pool(), '', deps({ now: () => 1_700_000_000_000 + i, speak: async (text) => (said.push(text), { clip: goodClip() }) }));
      await flush();
      const at = said.length; // what follows is the cut's own line first, then the set planned behind it
      await steerDj('');
      expect(said[at]).toBeTruthy();
      expect(said[at]).not.toMatch(/^That was/);
      resetDjForTests();
    }
  });
  it('a render that finishes after a stop queues nothing and holds no clip', async () => {
    let release!: (c: { clip: Clip }) => void;
    const slow = new Promise<{ clip: Clip }>((res) => (release = res));
    const started = startDj(async () => pool(), '', deps({ speak: () => slow, openingBudgetMs: 5000 }));
    await flush();
    stopDj();
    release({ clip: goodClip() });
    await started;
    await flush();
    expect(usePlayer.getState().queue).toHaveLength(0);
    expect(heldClipCount()).toBe(0);
  });
});
