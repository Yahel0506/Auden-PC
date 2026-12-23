// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';
import { ListSearch, searchList } from './ListSearch';

const track = (title: string, artist: string, album: string | null = null) =>
  ({ videoId: title, title, artists: [{ name: artist, id: null }], album: album ? { name: album, id: null } : null }) as Track;

it('finds every word in the title, artist or album, without accents or case', () => {
  const list = [track('Atención', 'Ivan Cornejo', 'MIRADA'), track('Niño', 'Otro')];
  expect(searchList(list, 'atencion mirada').map((t) => t.title)).toEqual(['Atención']);
  expect(searchList(list, 'NINO').map((t) => t.title)).toEqual(['Niño']);
  expect(searchList(list, 'zzz')).toEqual([]);
  expect(searchList(list, '  ')).toBe(list);
});

it('opens into a field, and Escape clears the search and closes it', () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const seen = vi.fn();
  function Host() {
    const [q, setQ] = useState('abc');
    return <ListSearch query={q} onChange={(v) => (seen(v), setQ(v))} />;
  }
  const box = document.body.appendChild(document.createElement('div'));
  const root = createRoot(box);
  act(() => root.render(<Host />));
  act(() => box.querySelector('button')!.click());
  const input = box.querySelector('input')!;
  expect(document.activeElement).toBe(input);
  act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(seen).toHaveBeenLastCalledWith('');
  expect(box.querySelector('input')).toBeNull();
  act(() => root.unmount());
});
