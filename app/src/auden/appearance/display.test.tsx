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

const initialHome = useHomeSettings.getState();
afterEach(() => {
  useDisplay.setState({ font: 'default', fullBleedDetail: false });
  delete document.documentElement.dataset.font;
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
  it('the system font sets the root attribute CSS reads, and the default clears it', () => {
    useDisplay.getState().setFont('system');
    expect(document.documentElement.dataset.font).toBe('system');
    useDisplay.getState().setFont('default');
    expect(document.documentElement.dataset.font).toBeUndefined();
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
