// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/data/music/queries', () => ({ useSignedIn: () => false, useSetListSaved: () => ({ mutate: vi.fn() }) }));

import { VideoLockup } from '@/components/music/Lockups';
import { DetailHeader } from '@/components/music/DetailHeader';
vi.mock('@/auden/replay/ui/useReplaySummary', () => ({ useHasReplay: () => true }));
import { LibraryStatsBanner } from '@/auden/home/ui/LibraryStatsBanner';
import { useHomeSettings } from '@/auden/home/settings';
import { useDisplay } from './display';
import { fontId, fontKind, fontName, isVariableFont } from './fonts';

const initialHome = useHomeSettings.getState();
afterEach(() => {
  useDisplay.setState({ font: 'inter', fullBleedDetail: false });
  document.documentElement.style.removeProperty('--font-family');
  useHomeSettings.setState(initialHome);
});

function render(node: React.ReactNode) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>));
  return { host, done: () => (act(() => root.unmount()), host.remove()) };
}

const item = { kind: 'video', id: 'v', title: 'Clip', subtitle: 'Artist', thumbnail: 'https://i.ytimg.com/vi/x/hq.jpg', wide: true } as never;
const info = { title: 'Album', artists: [], subtitle: '', meta: '', description: '', thumbnail: 'https://lh3.googleusercontent.com/x=w512', library: null, explicit: false } as never;

describe('font', () => {
  const family = () => document.documentElement.style.getPropertyValue('--font-family');
  it('writes the whole app in the face chosen, and Inter is the stylesheet\'s own', () => {
    useDisplay.getState().setFont('system');
    expect(family()).toMatch(/^system-ui/);
    useDisplay.getState().setFont('playfair_display');
    expect(family()).toMatch(/^'Playfair Display', 'Inter'/);
    useDisplay.getState().setFont('inter');
    expect(family()).toBe('');
  });
  it('knows what was saved before there was a choice, and never writes in a face it does not know', () => {
    expect(fontId('default')).toBe('inter');
    expect(fontId('system')).toBe('system');
    expect(fontId('custom:1')).toBe('custom:1');
    expect(fontId('comic')).toBe('inter');
  });
  it('takes a file for what its first bytes say, not its name', () => {
    const bytes = (...words: number[]) => {
      const view = new DataView(new ArrayBuffer(64));
      words.forEach((word, i) => view.setUint32(i * 4, word));
      return view.buffer;
    };
    expect(fontKind(bytes(0x00010000))).toBe('ttf');
    expect(fontKind(bytes(0x774f4632))).toBe('woff2');
    expect(fontKind(bytes(0x89504e47))).toBeNull();
    // One table, and it is `fvar`: all its weights are in it.
    expect(isVariableFont(bytes(0x00010000, 0x00010000, 0, 0x66766172))).toBe(true);
    expect(isVariableFont(bytes(0x00010000, 0x00010000, 0, 0x676c7966))).toBe(false);
    expect(fontName('My Face (v2).ttf')).toBe('My Face v2');
    expect(fontName('***.otf')).toBe('Font');
  });
});

describe('square video thumbnails', () => {
  it('draws the video card 16:9, or square once switched on', () => {
    const wide = render(<VideoLockup item={item} />);
    expect(wide.host.querySelector<HTMLElement>('[style*="aspect-ratio"]')!.style.aspectRatio).toMatch(/^(1\.77|16 \/ 9)/);
    wide.done();
    act(() => useHomeSettings.getState().setSquareVideoThumbnails(true));
    const sq = render(<VideoLockup item={item} />);
    expect(sq.host.querySelector<HTMLElement>('[style*="aspect-ratio"]')!.style.aspectRatio).toMatch(/^1( \/ 1)?$/);
    sq.done();
  });
});

describe('full-bleed cover on detail pages', () => {
  it('adds the edge-to-edge cover only when switched on', () => {
    const props = { info, onPlay: () => {}, onShuffle: () => {}, canPlay: true };
    const off = render(<DetailHeader {...props} />);
    expect(off.host.querySelector('[data-full-bleed]')).toBeNull();
    off.done();
    act(() => useDisplay.getState().setFullBleedDetail(true));
    const on = render(<DetailHeader {...props} />);
    expect(on.host.querySelector('[data-full-bleed]')).not.toBeNull();
    on.done();
  });
});

describe('library statistics banner', () => {
  it('shows a link to Replay only when switched on', () => {
    const off = render(<LibraryStatsBanner />);
    expect(off.host.querySelector('a')).toBeNull();
    off.done();
    act(() => useHomeSettings.getState().setShowLibraryStats(true));
    const on = render(<LibraryStatsBanner />);
    expect(on.host.querySelector('a')?.getAttribute('href')).toBe('/replay');
    on.done();
  });
});
