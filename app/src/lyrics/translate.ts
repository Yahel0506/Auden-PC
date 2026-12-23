import { locale } from '@/auden/backup/ui/i18n';

/**
 * Lyric translation into the app's language. am-lyrics translates into English only and fetches it itself,
 * so the panel translates here, into the locale, and hands the lines over inside the TTML as the
 * `<translation>` blocks am-lyrics already reads. With every line translated, am-lyrics makes no request of its own.
 */

const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const BATCH_CHARS = 1500;
const TTML_NS = 'http://www.w3.org/ns/ttml';
const CACHE_LIMIT = 24;
const ITUNES_NS = 'http://music.apple.com/lyric-ttml-internal';
/** lrc.red's own prefix for the same keys; am-lyrics reads it before the iTunes one. */
const LRC_NS = 'http://lrc.red/lyric-ttml-internal';

const ownKey = (p: Element) => p.getAttributeNS(LRC_NS, 'key') || p.getAttribute('lrc:key') || p.getAttribute('itunes:key');

const bare = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether the lyrics say they are already in [target], so a translation would only repeat them. */
export function alreadyIn(ttml: string, target: string): boolean {
  const lang = /<tt\b[^>]*\bxml:lang="([^"]+)"/.exec(ttml)?.[1];
  return !!lang && lang.split('-')[0] === target.split('-')[0];
}

/** The code the translation endpoint takes for the app's language (the phone sends the same codes). */
export function translationTarget(lang: string = locale): string {
  if (lang === 'zh-TW' || lang === 'zh-CN') return lang;
  if (lang === 'he') return 'iw';
  return lang.split('-')[0] || 'en';
}

async function requestBatch(lines: string[], target: string): Promise<string[]> {
  const joined = lines.join('\n');
  const response = await fetch(`${ENDPOINT}?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(joined)}`);
  if (!response.ok) throw new Error(`Translation failed: ${response.status}`);
  const data = (await response.json()) as [Array<[string]>];
  // The segments of the answer, joined back together, come out one line per line sent.
  const text = (data[0] ?? []).map((segment) => segment[0] ?? '').join('');
  return text.split('\n');
}

/** Translates [texts] into [target], in batches of about 1,500 characters, one answer per text. */
export async function translateTexts(texts: string[], target: string): Promise<string[]> {
  const out = new Array<string>(texts.length).fill('');
  let batch: number[] = [];
  let size = 0;
  const flush = async () => {
    if (!batch.length) return;
    const answers = await requestBatch(
      batch.map((i) => texts[i]!),
      target,
    );
    batch.forEach((index, at) => {
      out[index] = answers[at] ?? '';
    });
    batch = [];
    size = 0;
  };
  for (let i = 0; i < texts.length; i += 1) {
    if (size + texts[i]!.length > BATCH_CHARS) await flush();
    batch.push(i);
    size += texts[i]!.length;
  }
  await flush();
  return out;
}

/** The TTML with every line's translation written into it, for am-lyrics to show. */
export async function withTranslations(ttml: string, target: string): Promise<string> {
  const doc = new DOMParser().parseFromString(ttml, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Lyrics are not readable as TTML');
  const sources = Array.from(doc.getElementsByTagName('p'))
    .map((p, index) => ({
      p,
      key: ownKey(p) || `auden-${index}`,
      text: (p.textContent ?? '').replace(/\s+/g, ' ').trim(),
    }))
    .filter((s) => s.text);
  if (!sources.length) return ttml;

  const translated = await translateTexts(
    sources.map((s) => s.text),
    target,
  );
  const metadata = doc.getElementsByTagName('metadata')[0] ?? doc.documentElement;
  sources.forEach((source, index) => {
    const text = translated[index]?.trim();
    if (!text) return;
    // With its namespace: a document that never declares the prefix would otherwise come out unreadable.
    if (!ownKey(source.p)) source.p.setAttributeNS(ITUNES_NS, 'itunes:key', source.key);
    const translation = doc.createElementNS(TTML_NS, 'translation');
    const node = doc.createElementNS(TTML_NS, 'text');
    node.setAttribute('for', source.key);
    // A line that only comes back with other punctuation is the same line: am-lyrics hides an exact repeat.
    node.textContent = bare(text) === bare(source.text) ? source.text : text;
    translation.appendChild(node);
    metadata.appendChild(translation);
  });
  return new XMLSerializer().serializeToString(doc);
}

const cache = new Map<string, Promise<string | null>>();

/**
 * The lyrics as [withTranslations] writes them, or null when they could not be translated (the caller then
 * keeps the original). Remembered per target and text, so switching the toggle back and forth is instant.
 */
export function translatedTtml(ttml: string, target: string): Promise<string | null> {
  const key = `${target}\n${ttml}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pending = withTranslations(ttml, target).then(
    (value) => value,
    () => null,
  );
  cache.set(key, pending);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  void pending.then((value) => {
    if (value === null) cache.delete(key);
  });
  return pending;
}
