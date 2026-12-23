// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGES, setLanguage } from './i18n';

afterEach(() => localStorage.clear());

describe('app language', () => {
  it('offers every catalogue, English and Spanish among them', () => {
    expect(LANGUAGES).toEqual(expect.arrayContaining(['en', 'es', 'zh-CN']));
    expect(LANGUAGES).toHaveLength(18);
  });
  it('keeps the choice and reloads; null goes back to the system language', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    setLanguage('es');
    expect(localStorage.getItem('auden:language')).toBe('es');
    setLanguage(null);
    expect(localStorage.getItem('auden:language')).toBeNull();
    expect(reload).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
