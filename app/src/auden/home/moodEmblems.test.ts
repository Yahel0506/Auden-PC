import { describe, expect, it } from 'vitest';
import { emblemPaths } from './moodEmblems';
import { MOODS } from './moods';

describe('mood emblems', () => {
  it('draws all 28 moods, none empty and no two alike', () => {
    expect(MOODS).toHaveLength(28);
    const seen = new Set<string>();
    for (const mood of MOODS) {
      const parts = emblemPaths(mood.id);
      expect(parts.length, mood.id).toBeGreaterThan(0);
      const drawing = JSON.stringify(parts);
      expect(seen.has(drawing), `${mood.id} repeats another`).toBe(false);
      seen.add(drawing);
    }
  });
  it('has no NaN or infinity in any path or alpha', () => {
    for (const mood of MOODS) {
      for (const part of emblemPaths(mood.id)) {
        expect(part.d, mood.id).not.toMatch(/NaN|Infinity/);
        expect(part.d.length).toBeGreaterThan(5);
        if (part.opacity !== undefined) expect(part.opacity).toBeGreaterThan(0);
        expect(Number.isFinite(part.opacity ?? 1)).toBe(true);
      }
    }
  });
  it('holds Fitness and Work at the phone\'s still phase, the rest at rest', () => {
    // Fitness: the faint trace and the bright pulse on it; Work: a cursor beside the half-typed line.
    expect(emblemPaths('fitness')).toHaveLength(2);
    expect(emblemPaths('work')).toHaveLength(7);
  });
});
