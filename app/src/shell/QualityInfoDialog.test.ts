// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { QualityBadge } from './QualityBadge';
import { QualityInfoDialog } from './QualityInfoDialog';

vi.mock('@/data/music/songInfo', async (load) => ({
  ...(await load<object>()),
  fetchSongInfo: async () => ({ album: 'Neon Coast', releaseYear: '2024', releaseDate: null, views: '1200000', likes: '34 K', comments: null, credits: [], failed: false }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const text = () => document.querySelector('[role="dialog"]')?.textContent ?? '';
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!;
const track = { videoId: 'abcdefghijk', title: 'Midnight Drive', artist: 'Nova Lane', artists: [{ name: 'Nova Lane', id: null }], album: null, durationSec: 200, explicit: false };

beforeEach(async () => {
  usePlayer.setState({
    queue: [{ entryId: 'a', track, tier: 'context', source: null }],
    index: 0,
    nowPlaying: { ...track, format: 'FLAC', stream: { codec: 'FLAC', itag: null, bitrateKbps: 2304, sampleRateHz: 96_000, channels: 2, bitDepth: 24, mode: 'addon', client: 'Unified' } },
  } as never);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(QualityBadge), createElement(QualityInfoDialog))));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  useUi.setState({ qualityInfoOpen: false, audioPipelineOpen: false });
});

describe('the quality card', () => {
  it('opens the quality the song is heard in, and nothing of the song', async () => {
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => button('Hi-Res').click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(text()).toMatch(/^Hi-Res Lossless/);
    for (const known of ['Unified', 'FLAC', '24-bit', '96.0 kHz', '2304 kbps', 'Stereo']) expect(text()).toContain(known);
    for (const song of ['Neon Coast', '2024', '34 K']) expect(text()).not.toContain(song);
  });

  it('goes on to the path of the sound', async () => {
    await act(async () => button('Hi-Res').click());
    await act(async () => button('Audio').click());
    expect(useUi.getState()).toMatchObject({ qualityInfoOpen: false, audioPipelineOpen: true });
  });
});
