// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDj } from '@/auden/dj/session';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { FullScreenPlayer } from './FullScreenPlayer';

vi.mock('@/auden/dj/ui/DjMeshBackdrop', () => ({ DjMeshBackdrop: () => null }));
vi.mock('@/auden/dj/ui/DjRing', () => ({ DjRing: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the full player with nothing queued', () => {
  afterEach(() => {
    useDj.setState({ phase: 'idle', pending: false });
  });

  it("shows the DJ's screen while it chooses its first set", () => {
    usePlayer.setState({ nowPlaying: null, queue: [] });
    useDj.setState({ phase: 'starting', pending: true });
    useUi.setState({ fullScreen: true, fullScreenPhase: 'open' });
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><FullScreenPlayer /></MemoryRouter></QueryClientProvider>));
    expect(host.querySelector('[role="dialog"] [data-dj-screen]')).not.toBeNull();
    act(() => root.unmount());
    host.remove();
  });
});
