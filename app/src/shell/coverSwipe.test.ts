import { describe, expect, it } from 'vitest';
import { swipeDirection } from './coverSwipe';

describe('swipeDirection', () => {
  it('goes on to the next song leftwards and back rightwards', () => {
    expect(swipeDirection(-120, 10)).toBe('next');
    expect(swipeDirection(120, -10)).toBe('previous');
  });
  it('ignores a short or mostly vertical drag', () => {
    expect(swipeDirection(-40, 0)).toBeNull();
    expect(swipeDirection(100, 90)).toBeNull();
  });
});
