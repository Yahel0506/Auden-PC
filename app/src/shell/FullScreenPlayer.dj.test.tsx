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
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

function Shortcuts() {
  useKeyboardShortcuts();
  return null;
}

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
    act(() => root.render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Shortcuts /><FullScreenPlayer /></MemoryRouter></QueryClientProvider>));
    expect(host.querySelector('[role="dialog"] [data-dj-screen]')).not.toBeNull();
    act(() => root.unmount());
    host.remove();
  });

  describe('Escape', () => {
    const mount = () => {
      usePlayer.setState({ nowPlaying: null, queue: [] });
      useDj.setState({ phase: 'starting', pending: true });
      useUi.setState({ fullScreen: true, fullScreenPhase: 'open', fullScreenPanel: 'queue' });
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      act(() => root.render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Shortcuts /><FullScreenPlayer /></MemoryRouter></QueryClientProvider>));
      return () => {
        act(() => root.unmount());
        host.remove();
      };
    };
    const press = (target: EventTarget = document.body) =>
      act(() => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });

    it('closes the open panel first and leaves the player up', () => {
      const unmount = mount();
      press();
      expect(useUi.getState().fullScreenPanel).toBeNull();
      expect(useUi.getState().fullScreen).toBe(true);
      unmount();
    });

    it('a second Escape closes the player itself', () => {
      const unmount = mount();
      press();
      expect(useUi.getState().fullScreenPanel).toBeNull();
      expect(useUi.getState().fullScreen).toBe(true);
      press();
      expect(useUi.getState().fullScreenPhase).toBe('closing');
      unmount();
    });

    it('leaves the panel alone while a menu is open, even with focus behind it', () => {
      const unmount = mount();
      const menu = document.createElement('div');
      menu.setAttribute('role', 'menu');
      document.body.append(menu);
      press();
      expect(useUi.getState().fullScreenPanel).toBe('queue');
      menu.remove();
      unmount();
    });

    it('leaves the panel alone while typing in a field', () => {
      const unmount = mount();
      const input = document.createElement('input');
      document.body.append(input);
      press(input);
      expect(useUi.getState().fullScreenPanel).toBe('queue');
      input.remove();
      unmount();
    });
  });
});
