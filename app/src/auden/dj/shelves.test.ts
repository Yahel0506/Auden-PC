import { describe, expect, it } from 'vitest';
import { DJ_MOODS, djTrack } from './model';
import { buildShelves, surpriseSet, type ShelfInput } from './shelves';

const tracks = Array.from({ length: 60 }, (_, i) =>
  djTrack({ id: `t${i}`, title: `T${i}`, artist: `A${i % 6}`, album: `L${i % 8}`, genre: Math.floor(i / 6) % 2 ? 'rock' : 'pop', year: 1990 + (i % 3) * 10, plays: 3 + (i % 9), plays30: i % 5, lastPlayedAt: 1_700_000_000_000 - i * 86_400_000 * 3 }),
);
const input: ShelfInput = {
  tracks, now: 1_700_000_000_000, hour: 9, weekend: false, moods: DJ_MOODS,
  matchesMood: (t, mood) => (mood === 'ENERGY' ? t.genre === 'rock' : mood === 'CHILL' && t.genre === 'pop'),
  moodPrior: (mood) => (mood === 'CHILL' ? 2 : 1),
};

describe('DJ shelves', () => {
  it('gives each set one id, and the same page for the same input', () => {
    const page = buildShelves(input);
    const ids = page.flatMap((s) => s.cards.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(buildShelves(input)).toEqual(page);
  });
  it('offers nothing with fewer than four artists', () => {
    expect(buildShelves({ ...input, tracks: tracks.filter((t) => ['A0', 'A1'].includes(t.artist)) })).toEqual([]);
  });
  it('orders the moment by what fits the hour', () => {
    expect(buildShelves(input).find((s) => s.section === 'MOMENT')!.cards.map((c) => c.mood)).toEqual(['CHILL', 'ENERGY']);
  });
  it('surprises with a set it has not just played', () => {
    const page = buildShelves(input);
    const card = surpriseSet(page, new Set(), () => 0)!;
    expect(surpriseSet(page, new Set([card.id]), () => 0)!.id).not.toBe(card.id);
  });
});
