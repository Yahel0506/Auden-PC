// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { sleepDuration } from './sleepTimer';

describe('sleepDuration', () => {
  it('writes minutes and hours with the language\'s own units', () => {
    expect(sleepDuration(45, 'en-US')).toBe('45 min');
    expect(sleepDuration(60, 'en-US')).toBe('1 hr');
    expect(sleepDuration(90, 'en-US')).toBe('1 hr 30 min');
    expect(sleepDuration(120, 'es')).toBe('2 h');
    expect(sleepDuration(90, 'de')).toBe('1 Std. 30 Min.');
  });
});
