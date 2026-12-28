import { describe, expect, it } from 'vitest';
import { clipFor, mixBox, playerShare } from './playerMorph';

const view = { width: 1440, height: 900 };

describe('the bar becoming the player', () => {
  it('cuts the player to the card, and rides its top edge', () => {
    const { top, clip } = clipFor({ x: 400, y: 820, width: 640, height: 56 }, view, 1, 28);
    expect(top).toBe(820);
    expect(clip).toBe('inset(0px 400.00px 844.00px 400.00px round 28.00px)');
  });
  it('is all of the window once open', () => {
    expect(clipFor({ x: 0, y: 0, ...view }, view, 1, 0).clip).toBe('inset(0px 0.00px 0.00px 0.00px round 0.00px)');
  });
  it('starts a close where the player was let go of', () => {
    const scale = 0.97;
    const pulled = { x: (1440 * 0.03) / 2, y: 100, width: 1440 * scale, height: 900 * scale };
    const { top, clip } = clipFor(pulled, view, scale, 24);
    expect(top + (900 * 0.03) / 2).toBeCloseTo(100);
    expect(clip).toMatch(/^inset\(0px -?0\.00px -?0\.00px -?0\.00px round/);
  });
  it('is the glass at first and only the player well before the end', () => {
    expect(playerShare(0)).toBe(0);
    expect(playerShare(0.5)).toBe(1);
    expect(mixBox({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 20, height: 10 }, 0.5)).toEqual({ x: 5, y: 0, width: 15, height: 10 });
  });
});
