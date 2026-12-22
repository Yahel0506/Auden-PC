import { describe, expect, it } from 'vitest';
import { accentCss, accentFrom } from './accent';

describe('accent', () => {
  it('falls back to the phone default for an unknown key', () => {
    expect(accentFrom(null)).toBe('blue');
    expect(accentFrom('white')).toBe('blue');
    expect(accentFrom('violet')).toBe('violet');
  });
  it('writes the key colour and its rgb over the theme', () => {
    expect(accentCss('blue')).toContain('--keyColor:#0a84ff;--keyColor-rgb:10, 132, 255;');
  });
});
