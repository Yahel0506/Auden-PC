// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { alreadyIn, translatedTtml, translationTarget, withTranslations } from './translate';

const TTML =
  '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:itunes="http://music.apple.com/lyric-ttml-internal" itunes:timing="Line">' +
  '<head><metadata></metadata></head><body><div>' +
  '<p begin="0.000" end="2.000" itunes:key="L1">Hello world</p>' +
  '<p begin="2.000" end="4.000">Second line</p>' +
  '</div></body></tt>';

/** Google's answer shape: one segment per line, a newline after each but the last. */
function answerWith(translate: (line: string) => string) {
  return vi.fn(async (url: string) => {
    const lines = decodeURIComponent(new URL(url).searchParams.get('q') ?? '').split('\n');
    const segments = lines.map((line, i) => [translate(line) + (i < lines.length - 1 ? '\n' : ''), line]);
    return new Response(JSON.stringify([segments]), { status: 200 });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('translation target', () => {
  it('sends the app language as the endpoint takes it', () => {
    expect(translationTarget('de')).toBe('de');
    expect(translationTarget('zh-TW')).toBe('zh-TW');
    expect(translationTarget('zh-CN')).toBe('zh-CN');
    expect(translationTarget('he')).toBe('iw');
  });
});

describe('translated lyrics', () => {
  it('writes each line’s translation into the TTML, keyed to its line, for the library to show', async () => {
    const fetch = answerWith((line) => `de: ${line}`);
    vi.stubGlobal('fetch', fetch);

    const out = await withTranslations(TTML, 'de');

    const doc = new DOMParser().parseFromString(out, 'text/xml');
    const texts = Array.from(doc.getElementsByTagName('text')).map((n) => [n.getAttribute('for'), n.textContent]);
    expect(texts).toEqual([
      ['L1', 'de: Hello world'],
      ['auden-1', 'de: Second line'],
    ]);
    // The second line had no key of its own: it now carries the one its translation points at.
    const paragraphs = Array.from(doc.getElementsByTagName('p'));
    expect(paragraphs[1]!.getAttribute('itunes:key')).toBe('auden-1');
    // The lines themselves are untouched.
    expect(paragraphs[0]!.textContent).toBe('Hello world');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0]![0] as string).searchParams.get('tl')).toBe('de');
  });

  it('keys lrc.red lyrics by their own prefix, adds no unbound one, and repeats an unchanged line exactly', async () => {
    const lrc =
      '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:lrc="http://lrc.red/lyric-ttml-internal" xml:lang="es"><head><metadata/></head><body><div>' +
      '<p begin="0.000" end="2.000" lrc:key="L1">Hola, mundo</p><p begin="2.000" end="4.000" lrc:key="L2">Otra</p></div></body></tt>';
    vi.stubGlobal('fetch', answerWith((line) => (line === 'Otra' ? 'Another' : 'Hola mundo.')));

    const out = await withTranslations(lrc, 'en');

    expect(out).not.toContain('itunes:');
    const doc = new DOMParser().parseFromString(out, 'text/xml');
    expect(Array.from(doc.getElementsByTagName('text')).map((n) => [n.getAttribute('for'), n.textContent])).toEqual([
      ['L1', 'Hola, mundo'],
      ['L2', 'Another'],
    ]);
    expect(alreadyIn(lrc, 'es')).toBe(true);
    expect(alreadyIn(lrc, 'en')).toBe(false);
    expect(alreadyIn(TTML, 'en')).toBe(false);
  });

  it('gives up without a translation rather than caching a failure', async () => {
    const fetch = vi.fn(async () => new Response('nope', { status: 500 }));
    vi.stubGlobal('fetch', fetch);

    await expect(translatedTtml(TTML, 'fr')).resolves.toBeNull();
    await expect(translatedTtml(TTML, 'fr')).resolves.toBeNull();
    // A failed answer is asked again the next time, not remembered.
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('remembers a translation, so switching the toggle back and forth asks once', async () => {
    const fetch = answerWith((line) => `[${line}]`);
    vi.stubGlobal('fetch', fetch);

    const first = await translatedTtml(TTML, 'ja');
    const again = await translatedTtml(TTML, 'ja');
    expect(again).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
