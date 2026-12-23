import { describe, expect, it } from 'vitest';
import { MIN_SILENCE_MS, SILENCE_THRESHOLD, SilenceSkipper, SKIP_RATE } from './skipSilence';

describe('SilenceSkipper', () => {
  it('plays at 1 while there is sound', () => {
    const s = new SilenceSkipper();
    expect(s.update(0.3, 0)).toBe(1);
    expect(s.update(SILENCE_THRESHOLD, 5_000)).toBe(1);
  });
  it('leaves a quiet stretch shorter than a second alone (a rest inside a song)', () => {
    const s = new SilenceSkipper();
    s.update(0, 0);
    expect(s.update(0, MIN_SILENCE_MS - 1)).toBe(1);
  });
  it('speeds through a full second of silence and back at the first sound', () => {
    const s = new SilenceSkipper();
    s.update(0, 100);
    expect(s.update(0, 100 + MIN_SILENCE_MS)).toBe(SKIP_RATE);
    expect(s.update(0.2, 2_000)).toBe(1);
    expect(s.update(0, 2_050)).toBe(1);
  });
  it('reset forgets a run in progress', () => {
    const s = new SilenceSkipper();
    s.update(0, 0);
    s.reset();
    expect(s.update(0, MIN_SILENCE_MS + 10)).toBe(1);
  });
});
