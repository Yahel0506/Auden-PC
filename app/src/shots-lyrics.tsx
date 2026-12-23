// Isolated lyrics screenshot fixture. It is not imported by the product build.
// It mounts the real AppShell (the side panel, the player bar and the lyrics UI), with the song's saved
// lyrics seeded through the app's own store and a paused local playback position. No network: the
// translation endpoint is answered in place, and no other request leaves the page.
import '@/auden/appearance/shape/start';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import type { Track } from '@/data/music/types';
import { queryClient } from '@/lib/queryClient';
import { AppShell } from '@/shell/AppShell';
import { restoreLastPlayback } from '@/state/player';
import { useUi } from '@/state/ui';
import { saveVariant, setSongOffset } from '@/auden/lyrics/store';
import { newTrack, tracks } from '@/auden/db/dao';
import { useLyricsSettings } from '@/lyrics/settings';
import { useLyricsUi } from '@/lyrics/useLyrics';
import { line, type LyricLine } from '@/lyrics/model';
import { sharedResult } from '@/lyrics/repository';
import type { LyricsSourceId } from '@/lyrics/sources';
import '@/styles/global.css';
import { applyAccent, useAccent } from '@/auden/accent/accent';

applyAccent(useAccent.getState().accent);

const videoId = 'auden-lyrics-fixture-track';

const track: Track = {
  videoId,
  title: 'Midnight City',
  artists: [{ name: 'M83', id: null }],
  album: { name: 'Hurry Up, We’re Dreaming', id: null },
  durationSec: 244,
  explicit: false,
  thumbnail: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#315c68"/><circle cx="200" cy="200" r="130" fill="#b6d8d6"/><circle cx="200" cy="200" r="82" fill="#292a42"/></svg>')}`,
  index: 1,
  plays: null,
};

// Invented lines (not any song's lyrics), one every 4.2 s from 2 s.
const LINES = [
  'Paper cranes drift past the window',
  'Every street lamp keeps its own hour',
  'I counted stars on a borrowed bridge',
  'Your voice came in on the late bus',
  'We traded silence for a radio',
  'Somewhere a kettle starts to sing',
  'Hold the lantern high above the river',
  'Let the tide carry what we learned',
  'Blue hours folding into gold',
  'Corners softened, doors left open',
  'A map with no names on it',
  'Footsteps keep the rhythm of the rain',
  'Morning finds us where we started',
  'Carry the quiet home with you',
];
const lines: LyricLine[] = LINES.map((text, index) => line(2000 + index * 4200, text));
/** The line time (ms) of the line at [index]. */
const lineStartSec = (index: number) => (2000 + index * 4200) / 1000;

// Three saved variants: the one in use (LRCLIB) and two more from other providers, so the picker has rows.
const SAVED: Array<{ source: LyricsSourceId; active: boolean; shift: number }> = [
  { source: 'lrclib', active: true, shift: 0 },
  { source: 'kugou', active: false, shift: 0 },
  { source: 'unison', active: false, shift: 0 },
];

const PROVIDER_STATES: Partial<Record<LyricsSourceId, 'found' | 'missing'>> = {
  bini: 'found',
  'lrc-red': 'missing',
  genius: 'missing',
};

// The translation endpoint answers here, with "Translated: <line>" for every line sent (no network).
const TRANSLATE_ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const realFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith(TRANSLATE_ENDPOINT)) {
    const sent = new URL(url).searchParams.get('q') ?? '';
    const answer = sent.split('\n').map((text) => `Translated: ${text}`).join('\n');
    return Promise.resolve(new Response(JSON.stringify([[[answer, sent, null, null]]]), { headers: { 'content-type': 'application/json' } }));
  }
  return realFetch(input, init);
};

async function seedVariants(): Promise<void> {
  // The song is in the library (as a YouTube row), so its saved lyrics list under its title.
  const inLibrary = (await tracks.all()).some((row) => row.videoId === videoId);
  if (!inLibrary) {
    await tracks.add(newTrack({ title: track.title, artist: track.artists[0]!.name, album: track.album?.name ?? null, videoId, durationMs: track.durationSec! * 1000 }));
  }
  for (const entry of SAVED) {
    const result = sharedResult(entry.source, entry.source, lines.map((l) => ({ ...l, timeMs: l.timeMs + entry.shift })));
    await saveVariant(videoId, result, { makeActive: entry.active });
  }
}

interface ApplyOptions {
  /** Playback position in seconds (paused). */
  positionSec: number;
  /** Translation toggle on. */
  translate?: boolean;
  /** The song's own offset in ms, or null to follow the global one. */
  songOffsetMs?: number | null;
}

async function applyFixture({ positionSec, translate = false, songOffsetMs = null }: ApplyOptions): Promise<void> {
  await seedVariants();
  await setSongOffset(videoId, songOffsetMs);
  useLyricsSettings.setState({ translateLyrics: translate, romanizeLyrics: false, lyricsOffsetMs: 0 });
  useLyricsUi.setState({
    picked: {},
    states: { [videoId]: { ...PROVIDER_STATES, lrclib: 'found', kugou: 'found', unison: 'found' } },
  });
  // A paused, local restore: the bar shows the track and the lyrics follow the position.
  restoreLastPlayback({
    track,
    positionSec,
    source: { title: 'Continue Listening', type: 'other' },
    replace: true,
  });
}

declare global {
  interface Window {
    __lyricsShotFixture: {
      apply: (options: ApplyOptions) => Promise<void>;
      setPosition: (positionSec: number) => void;
      openSidePanel: () => void;
      lineStartSec: (index: number) => number;
      lines: string[];
    };
  }
}

window.__lyricsShotFixture = {
  apply: applyFixture,
  setPosition: (positionSec) => {
    restoreLastPlayback({ track, positionSec, source: { title: 'Continue Listening', type: 'other' }, replace: true });
  },
  openSidePanel: () => useUi.getState().toggleSidePanel('lyrics'),
  lineStartSec,
  lines: LINES,
};

const router = createBrowserRouter([{
  element: <AppShell />,
  children: [{ path: '*', element: <div className="min-h-screen" aria-label="Auden lyrics screenshot fixture" /> }],
}]);

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>,
);

