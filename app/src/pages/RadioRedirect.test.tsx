// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';
import RadioRedirect from './RadioRedirect';
import { usePlayer } from '@/state/player';
import { useRecents } from '@/auden/library/recents';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('starts the station from the kept seed, with its name and cover', async () => {
  const startRadio = vi.fn(() => Promise.resolve());
  usePlayer.setState({ startRadio });
  useRecents.getState().add({ kind: 'radio', id: 'abc', title: 'Lowlight Radio', thumbnail: 'cover' });
  const root = createRoot(document.createElement('div'));
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/home', '/radio/abc']} initialIndex={1}>
        <Routes>
          <Route path="/home" element={null} />
          <Route path="/radio/:id" element={<RadioRedirect />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  expect(startRadio).toHaveBeenCalledTimes(1);
  expect(startRadio).toHaveBeenCalledWith(expect.objectContaining({ videoId: 'abc', title: 'Lowlight', thumbnail: 'cover' }));
  await act(async () => root.unmount());
});
