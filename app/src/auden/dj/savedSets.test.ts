import { beforeEach, describe, expect, it } from 'vitest';
import { RECENT_MAX, typedEntry, useDjSets, variantKey } from './savedSets';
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
  it('keeps what was typed as a session and finds it again by its words', () => {
    useDjSets.getState().started(typedEntry('Rock de los 80'));
    useDjSets.getState().started(typedEntry('rock de los 80'));
    expect(useDjSets.getState().recent).toHaveLength(1);
    expect(useDjSets.getState().recent[0]!.typed).toBe(true);
  });
  it('draws sets of one list again under one key, as shelves.ts reads it', () => {
    expect(variantKey({ ...card('top-artist-2'), kind: 'TOP_ARTIST' })).toBe('top-artist');
    expect(variantKey({ ...card('theme-genre-1'), kind: 'THEME_GENRE' })).toBe('theme-genre');
    expect(variantKey({ ...card('favorites'), kind: 'FAVORITES' })).toBe('favorites');
    useDjSets.getState().again('top-artist');
    useDjSets.getState().again('top-artist');
    expect(useDjSets.getState().variants['top-artist']).toBe(2);
  });
});
