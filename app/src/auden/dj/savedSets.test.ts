import { beforeEach, describe, expect, it } from 'vitest';
import { RECENT_MAX, useDjSets } from './savedSets';
import type { DjSetCard } from './shelves';

const card = (id: string): DjSetCard => ({ id, section: 'EXPLORE', kind: 'THEME_ARTIST', preview: [], covers: [], songs: 4, request: { text: id, artist: id }, regenerable: true });

describe('the sets kept from the DJ page', () => {
  beforeEach(() => useDjSets.setState({ recent: [], saved: [], variants: {} }));
  it('keeps the latest first, once each, up to the limit', () => {
    for (let i = 0; i < RECENT_MAX + 3; i++) useDjSets.getState().started(card(`c${i}`));
    useDjSets.getState().started(card('c5'));
    const recent = useDjSets.getState().recent;
    expect(recent).toHaveLength(RECENT_MAX);
    expect(recent[0]!.id).toBe('c5');
    expect(recent.filter((c) => c.id === 'c5')).toHaveLength(1);
  });
  it('saves and removes a set', () => {
    useDjSets.getState().toggleSaved(card('a'));
    expect(useDjSets.getState().saved).toHaveLength(1);
    useDjSets.getState().toggleSaved(card('a'));
    expect(useDjSets.getState().saved).toHaveLength(0);
  });
});
