import { describe, expect, it } from 'vitest';
import { localizeDetailMeta } from './detailMeta';

describe('localizeDetailMeta', () => {
  it('words the counts in the UI language and leaves unknown text alone', () => {
    const out = localizeDetailMeta('23 songs • 1 hour, 32 minutes');
    expect(out).toMatch(/23/);
    expect(localizeDetailMeta('1 song • 1 minute')).toMatch(/^1 .+ • 1 .+/);
    expect(localizeDetailMeta('Updated yesterday • 2024')).toBe('Updated yesterday • 2024');
    expect(localizeDetailMeta('')).toBe('');
  });
});
