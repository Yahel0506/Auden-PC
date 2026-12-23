// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockShakaAttach = vi.fn().mockResolvedValue(undefined);
const mockShakaDetach = vi.fn().mockResolvedValue(undefined);
const mockShakaUnload = vi.fn().mockResolvedValue(undefined);
const mockShakaLoad = vi.fn().mockResolvedValue(undefined);
let attachedElement: HTMLMediaElement | null = null;

vi.mock('shaka-player/dist/shaka-player.compiled', () => {
  class FakePlayer {
    static isBrowserSupported = () => true;
    configure = vi.fn();
    attach = async (el: HTMLMediaElement) => {
      attachedElement = el;
      await mockShakaAttach(el);
    };
    detach = async () => {
      attachedElement = null;
      await mockShakaDetach();
    };
    getMediaElement = () => attachedElement;
    unload = async () => {
      await mockShakaUnload();
    };
    load = async (...args: unknown[]) => {
      await mockShakaLoad(...args);
      if (attachedElement) {
        Object.defineProperty(attachedElement, 'readyState', { value: 4, configurable: true });
        attachedElement.dispatchEvent(new Event('canplay'));
      }
    };
    getNetworkingEngine = () => ({ registerRequestFilter: vi.fn() });
    addEventListener = vi.fn();
    getVariantTracks = () => [
      {
        active: true,
        audioCodec: 'mp4a.40.2',
        audioBandwidth: 128000,
        bandwidth: 128000,
        audioSamplingRate: 44100,
        channelsCount: 2,
        originalAudioId: '140',
      },
    ];
    selectVariantTrack = vi.fn();
  }
  return {
    default: {
      polyfill: { installAll: vi.fn() },
      Player: FakePlayer,
      net: {
        NetworkingEngine: { registerScheme: vi.fn(), PluginPriority: { FALLBACK: 1 } },
        HttpFetchPlugin: { parse: vi.fn() },
      },
      util: { Error: class extends Error {} },
    },
  };
});

const mockAddonStreamFor = vi.fn().mockResolvedValue(null);
const mockStreamForKey = vi.fn();

vi.mock('@/addons/resolve', async () => {
  const actual = await vi.importActual<typeof import('@/addons/resolve')>('@/addons/resolve');
  return {
    ...actual,
    addonStreamFor: (...args: unknown[]) => mockAddonStreamFor(...args),
    streamForKey: (...args: unknown[]) => mockStreamForKey(...args),
  };
});

vi.mock('@/desktop', () => ({
  desktop: {
    platform: 'win32',
    downloads: {
      exists: vi.fn().mockResolvedValue(true),
      save: vi.fn(),
      reveal: vi.fn(),
    },
  },
}));

const mockGetInnertube = vi.fn();
const mockResolvePlayer = vi.fn();

vi.mock('./youtube/innertube', () => ({
  getInnertube: (...args: unknown[]) => mockGetInnertube(...args),
  getSignedInnertube: vi.fn(),
}));

vi.mock('./youtube/resolver', () => ({
  CLIENT_ATTEMPTS: 1,
  usesWebPo: () => false,
  excludeClient: vi.fn(),
  playerRequest: vi.fn(),
  resolvePlayer: (...args: unknown[]) => mockResolvePlayer(...args),
  UnplayableError: class extends Error {
    ageGated = false;
  },
}));

vi.mock('./youtube/botguard', () => ({
  botguard: { init: vi.fn().mockResolvedValue(undefined), coldStartToken: vi.fn(), mint: vi.fn() },
}));

vi.mock('./youtube/premium', () => ({
  premiumRouteActive: () => false,
}));

import { useDownloads } from './download';
import { fetchTrackAudio } from './automix/fetchAudio';
import { YouTubeEngine } from './youtube/engine';
import { FILE_UNAVAILABLE, localTrackId, setLocalResolver } from './source';
import type { Track } from '@/data/music/types';

beforeEach(() => {
  attachedElement = null;
  mockShakaAttach.mockClear();
  mockShakaDetach.mockClear();
  mockShakaUnload.mockClear();
  mockShakaLoad.mockClear();
  mockAddonStreamFor.mockClear();
  mockStreamForKey.mockClear();
  mockGetInnertube.mockReset();
  mockResolvePlayer.mockReset();
  useDownloads.setState({ active: {}, activeMeta: {}, downloaded: {}, meta: {}, failed: {}, collections: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makeFakeAudio(): HTMLAudioElement {
  const target = new EventTarget();
  let srcVal = '';
  let durationVal = 210;
  let readyStateVal = 0;
  let pausedVal = true;
  let mutedVal = false;
  let currentTimeVal = 0;

  const audio = {
    preload: 'auto',
    crossOrigin: 'anonymous',
    error: null,
    get src() {
      return srcVal;
    },
    set src(value: string) {
      srcVal = value;
    },
    get duration() {
      return durationVal;
    },
    get readyState() {
      return readyStateVal;
    },
    get paused() {
      return pausedVal;
    },
    get muted() {
      return mutedVal;
    },
    set muted(value: boolean) {
      mutedVal = value;
    },
    get currentTime() {
      return currentTimeVal;
    },
    set currentTime(value: number) {
      currentTimeVal = value;
    },
    getAttribute: vi.fn((attr: string) => (attr === 'src' ? (srcVal || null) : null)),
    removeAttribute: vi.fn((attr: string) => {
      if (attr === 'src') srcVal = '';
    }),
    load: vi.fn(() => {
      if (srcVal) {
        readyStateVal = 4;
        queueMicrotask(() => {
          target.dispatchEvent(new Event('loadedmetadata'));
          target.dispatchEvent(new Event('canplay'));
        });
      } else {
        readyStateVal = 0;
      }
    }),
    play: vi.fn(async () => {
      pausedVal = false;
      readyStateVal = 4;
    }),
    pause: vi.fn(() => {
      pausedVal = true;
    }),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
  return audio as unknown as HTMLAudioElement;
}

describe('local download playback & transitions', () => {
  it('plays locally downloaded track without touching network or Shaka, then transitions cleanly to a stream and back', async () => {
    useDownloads.setState({
      downloaded: { 'yt-local': 'C:\\Music\\BitChord\\songs\\Artist - Local Song.flac' },
      meta: {
        'yt-local': {
          track: {
            videoId: 'yt-local',
            title: 'Local Song',
            artists: [{ id: null, name: 'Artist' }],
            album: { id: null, name: 'Offline Album' },
            durationSec: 210,
            explicit: false,
            thumbnail: 'bitchord-cover://track/Artist%20-%20Local%20Song.flac',
            index: 1,
            plays: null,
          },
          ext: 'flac',
          sizeBytes: 25 * 1024 * 1024,
          downloadedAt: 1000,
        },
      },
    });

    const audio = makeFakeAudio();
    const engine = new YouTubeEngine(audio);

    // 1. Local track plays directly from bitchord-local:// without calling Innertube or Shaka.
    const localLoaded = await engine.load('yt-local', { autoplay: true });
    expect(mockShakaLoad).not.toHaveBeenCalled();
    expect(localLoaded.stream.mode).toBe('local');
    expect(localLoaded.stream.codec).toBe('FLAC');
    expect(localLoaded.client).toBe('Local Storage');
    expect(audio.src).toContain('bitchord-local://track/C%3A%5CMusic%5CBitChord%5Csongs%5CArtist%20-%20Local%20Song.flac');
    expect(mockGetInnertube).not.toHaveBeenCalled();

    // 2. Switching to an online addon stream clears local audio and re-attaches Shaka seamlessly.
    mockStreamForKey.mockResolvedValue({
      url: 'https://cdn.example.com/stream.m4a',
      transport: null,
      format: { codec: 'aac', kbps: 256, sampleRateHz: 44100, bitDepth: null },
      durationSec: 200,
      configId: 'addon-1',
      sourceName: 'TestAddon',
      trackId: 't1',
      belowRequest: false,
    });
    const streamLoaded = await engine.load('src:addon-1::t1', {
      autoplay: true,
      meta: { title: 'Stream Song', artist: 'Singer', album: null, durationSec: 200, artworkUrl: null },
    });
    expect(streamLoaded.stream.mode).toBe('addon');
    expect(audio.getAttribute('src')).toBeNull();
    expect(mockShakaAttach).toHaveBeenCalledTimes(1);
    expect(mockShakaLoad).toHaveBeenCalledTimes(1);

    // 3. Switching back from a stream to a local track unloads & detaches Shaka before playing local audio.
    const backLocal = await engine.load('yt-local', { autoplay: true });
    expect(backLocal.stream.mode).toBe('local');
    expect(mockShakaUnload).toHaveBeenCalled();
    expect(mockShakaDetach).toHaveBeenCalledTimes(1);
    expect(audio.src).toContain('bitchord-local://track/C%3A%5CMusic%5CBitChord%5Csongs%5CArtist%20-%20Local%20Song.flac');
  });

  it('reads local download bytes directly in fetchTrackAudio for Automix transitions', async () => {
    useDownloads.setState({
      downloaded: { 'yt-local': 'C:\\Music\\BitChord\\songs\\Mix Track.m4a' },
    });
    const localBytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'audio/mp4' }),
      arrayBuffer: async () => localBytes.buffer.slice(0),
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await fetchTrackAudio('yt-local');
    expect(mockFetch).toHaveBeenCalledWith('bitchord-local://track/C%3A%5CMusic%5CBitChord%5Csongs%5CMix%20Track.m4a', expect.any(Object));
    expect(mockGetInnertube).not.toHaveBeenCalled();
    expect(new Uint8Array(res.bytes)).toEqual(localBytes);
  });
});

function trackOf(videoId: string, source?: Track['source']): Track {
  return {
    videoId,
    ...(source ? { source } : {}),
    title: 'Mine',
    artists: [{ id: null, name: 'Me' }],
    album: null,
    durationSec: 180,
    explicit: false,
    thumbnail: null,
    index: null,
    plays: null,
  };
}

function metaOfTrack(track: Track) {
  return { title: track.title, artist: 'Me', album: null, durationSec: track.durationSec, artworkUrl: null, track };
}

describe('library files and linked files play from their blob', () => {
  const flac = () => new Blob([new Uint8Array(16)], { type: 'audio/flac' });
  const realCreate = URL.createObjectURL;
  const realRevoke = URL.revokeObjectURL;
  let revoked: string[];

  beforeEach(() => {
    revoked = [];
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:fake/${++n}`);
    URL.revokeObjectURL = vi.fn((url: string) => {
      revoked.push(url);
    });
    mockGetInnertube.mockReset();
    mockResolvePlayer.mockReset();
  });

  afterEach(() => {
    setLocalResolver(null);
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
  });

  it('plays a library track from its own file, never through YouTube, and releases the URL on stop', async () => {
    const resolver = vi.fn(async () => flac());
    setLocalResolver(resolver, () => true);
    const audio = makeFakeAudio();
    const engine = new YouTubeEngine(audio);
    const track = trackOf(localTrackId(7), 'local');

    const loaded = await engine.load(track.videoId, { autoplay: true, meta: metaOfTrack(track) });

    expect(resolver).toHaveBeenCalledWith(expect.objectContaining({ videoId: 'auden:local:7' }));
    expect(loaded.stream.mode).toBe('local');
    expect(loaded.stream.codec).toBe('FLAC');
    expect(loaded.title).toBe('Mine');
    // The element's own duration wins over the row's, as for a downloaded file (the fake element reports 210s).
    expect(loaded.durationSec).toBe(210);
    expect(audio.src).toBe('blob:fake/1');
    expect(mockGetInnertube).not.toHaveBeenCalled();
    expect(mockResolvePlayer).not.toHaveBeenCalled();
    expect(mockShakaLoad).not.toHaveBeenCalled();

    await engine.stop();
    expect(revoked).toEqual(['blob:fake/1']);
  });

  it('fails a library track whose file is missing with the unavailable message, never falling back to YouTube', async () => {
    setLocalResolver(async () => null, () => true);
    const engine = new YouTubeEngine(makeFakeAudio());
    const track = trackOf(localTrackId(8), 'local');

    await expect(engine.load(track.videoId, { meta: metaOfTrack(track) })).rejects.toThrow(FILE_UNAVAILABLE);
    expect(mockGetInnertube).not.toHaveBeenCalled();
    expect(mockResolvePlayer).not.toHaveBeenCalled();
  });

  it('fails a library track when no library is installed', async () => {
    setLocalResolver(null);
    const engine = new YouTubeEngine(makeFakeAudio());
    const track = trackOf(localTrackId(9), 'local');

    await expect(engine.load(track.videoId, { meta: metaOfTrack(track) })).rejects.toThrow(FILE_UNAVAILABLE);
    expect(mockGetInnertube).not.toHaveBeenCalled();
  });

  it('plays a YouTube track from its linked file when the file is there', async () => {
    const resolver = vi.fn(async () => flac());
    setLocalResolver(resolver, () => true);
    const audio = makeFakeAudio();
    const engine = new YouTubeEngine(audio);
    const track = trackOf('yt-linked');

    const loaded = await engine.load(track.videoId, { autoplay: true, meta: metaOfTrack(track) });

    expect(resolver).toHaveBeenCalledWith(expect.objectContaining({ videoId: 'yt-linked' }));
    expect(loaded.stream.mode).toBe('local');
    expect(audio.src).toBe('blob:fake/1');
    expect(mockGetInnertube).not.toHaveBeenCalled();
  });

  it('plays a linked track from YouTube when its file cannot be read', async () => {
    setLocalResolver(async () => {
      throw new Error('permission was refused');
    }, () => true);
    mockGetInnertube.mockRejectedValue(new Error('stopped at YouTube'));
    const audio = makeFakeAudio();
    const engine = new YouTubeEngine(audio);
    const track = trackOf('yt-linked');

    await expect(engine.load(track.videoId, { meta: metaOfTrack(track) })).rejects.toThrow('stopped at YouTube');
    expect(mockGetInnertube).toHaveBeenCalled();
    expect(audio.src).not.toMatch(/^blob:/);
  });

  it('does not read anything for a YouTube track with no linked file', async () => {
    const resolver = vi.fn(async () => flac());
    setLocalResolver(resolver, () => false);
    mockGetInnertube.mockRejectedValue(new Error('stopped at YouTube'));
    const engine = new YouTubeEngine(makeFakeAudio());
    const track = trackOf('yt-plain');

    await expect(engine.load(track.videoId, { meta: metaOfTrack(track) })).rejects.toThrow('stopped at YouTube');
    expect(resolver).not.toHaveBeenCalled();
  });
});
