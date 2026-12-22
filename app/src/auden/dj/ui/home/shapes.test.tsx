// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { DjSetCard } from '../../shelves';
import { CoverRow, ExploreBlock, MomentBlock, RowList, WideRow, hashCode, tintOf } from './shapes';
import type { SetActions } from './parts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const card = (id: string, kind: DjSetCard['kind'], extra: Partial<DjSetCard> = {}): DjSetCard => ({
  id, section: 'FOR_YOU', kind, preview: ['An album'], covers: ['a.png', 'b.png', 'c.png'], songs: 12, request: { } as never, regenerable: true, ...extra,
});
const actions = (start = vi.fn()): SetActions => ({ title: (c) => `T ${c.id}`, reason: (c) => `R ${c.id}`, isSaved: () => false, start, again: vi.fn(), save: vi.fn(), disabled: false });

function render(node: React.ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return { host, done: () => act(() => root.unmount()) };
}

describe('DJ page shapes', () => {
  it('hashes like Java and keeps a tint per id', () => {
    expect(hashCode('a')).toBe(97);
    expect(hashCode('hello')).toBe(99162322);
    expect(tintOf('a', 0.5)).toMatch(/^hsl\(/);
  });
  it('CoverRow draws a pressable tall cover per set that starts it', () => {
    const start = vi.fn();
    const cards = [card('x', 'FOR_YOU'), card('y', 'FAVORITES')];
    const { host, done } = render(createElement(CoverRow, { cards, actions: actions(start) }));
    const items = host.querySelectorAll<HTMLButtonElement>('[data-set-item]');
    expect(items).toHaveLength(2);
    act(() => items[0]!.click());
    expect(start).toHaveBeenCalledWith(cards[0]);
    expect(host.textContent).toContain('R y');
    done();
  });
  it('RowList is a two-column-capable list and WideRow fans up to three covers', () => {
    const cards = [card('x', 'LOST_SONGS'), card('y', 'LOST_ARTIST', { covers: [] })];
    const rows = render(createElement(RowList, { cards, actions: actions() }));
    expect(rows.host.querySelectorAll('li')).toHaveLength(2);
    rows.done();
    const wide = render(createElement(WideRow, { cards: [card('x', 'DISCOVER_NEAR', { covers: ['1', '2', '3', '4'] })], actions: actions() }));
    expect(wide.host.querySelectorAll('img')).toHaveLength(3);
    wide.done();
  });
  it('MomentBlock features the first and ExploreBlock sorts artists, albums and chips', () => {
    const m = render(createElement(MomentBlock, { cards: [card('m1', 'MOMENT', { mood: 'CHILL' }), card('m2', 'MOMENT', { mood: 'FOCUS' })], actions: actions() }));
    expect(m.host.querySelectorAll('[data-set-item]')).toHaveLength(2);
    m.done();
    const shuffle = vi.fn();
    const e = render(createElement(ExploreBlock, { cards: [card('a', 'THEME_ARTIST'), card('b', 'THEME_ALBUM'), card('g', 'THEME_GENRE'), card('d', 'THEME_DECADE')], actions: actions(), onShuffle: shuffle }));
    expect(e.host.querySelectorAll('[data-set-item]')).toHaveLength(4);
    act(() => e.host.querySelector<HTMLButtonElement>('button:not([data-set-item])')!.click());
    expect(shuffle).toHaveBeenCalled();
    e.done();
  });
});
