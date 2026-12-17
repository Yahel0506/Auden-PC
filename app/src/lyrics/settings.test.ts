// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clampOffset, OFFSET_MAX_MS, OFFSET_MIN_MS, useLyricsSettings } from './settings';

beforeEach(() => {
  localStorage.clear();
  // Reset clears the providers and the extras, not the offset (the panel's reset is about the providers).
  useLyricsSettings.getState().reset();
  useLyricsSettings.getState().setLyricsOffsetMs(0);
});

describe('lyrics offset and extras settings', () => {
  it('keeps the global offset within five seconds either way, in whole milliseconds', () => {
    expect(clampOffset(9000)).toBe(OFFSET_MAX_MS);
    expect(clampOffset(-9000)).toBe(OFFSET_MIN_MS);
    expect(clampOffset(123.6)).toBe(124);
    useLyricsSettings.getState().setLyricsOffsetMs(7000);
    expect(useLyricsSettings.getState().lyricsOffsetMs).toBe(5000);
  });

  it('remembers the offset and the extra providers across a reload', () => {
    const s = useLyricsSettings.getState();
    s.setLyricsOffsetMs(-300);
    s.setExtra('kugou', true);
    s.setExtra('lrclib', true);
    s.setExtra('kugou', false);
    const saved = JSON.parse(localStorage.getItem('bitchord:lyrics')!);
    expect(saved.lyricsOffsetMs).toBe(-300);
    expect(saved.extras).toEqual(['lrclib']);
  });

  it('starts with no offset and no extras', () => {
    const s = useLyricsSettings.getState();
    expect(s.lyricsOffsetMs).toBe(0);
    expect(s.extras).toEqual([]);
  });

  it('reads an offset saved by the build before the rename', async () => {
    localStorage.setItem('bitchord:lyrics', JSON.stringify({ offsetMs: 250 }));
    vi.resetModules();
    const fresh = await import('./settings');
    expect(fresh.useLyricsSettings.getState().lyricsOffsetMs).toBe(250);
  });

  it('remembers the translate and pronounce toggles across a reload', async () => {
    const s = useLyricsSettings.getState();
    s.setTranslateLyrics(true);
    s.setRomanizeLyrics(true);
    const saved = JSON.parse(localStorage.getItem('bitchord:lyrics')!);
    expect(saved.translateLyrics).toBe(true);
    expect(saved.romanizeLyrics).toBe(true);

    vi.resetModules();
    const fresh = await import('./settings');
    expect(fresh.useLyricsSettings.getState().translateLyrics).toBe(true);
    expect(fresh.useLyricsSettings.getState().romanizeLyrics).toBe(true);
    fresh.useLyricsSettings.getState().setTranslateLyrics(false);
    fresh.useLyricsSettings.getState().setRomanizeLyrics(false);
    expect(JSON.parse(localStorage.getItem('bitchord:lyrics')!).translateLyrics).toBe(false);
  });

  it('starts with both toggles off', async () => {
    localStorage.clear();
    vi.resetModules();
    const fresh = await import('./settings');
    expect(fresh.useLyricsSettings.getState().translateLyrics).toBe(false);
    expect(fresh.useLyricsSettings.getState().romanizeLyrics).toBe(false);
  });
});
