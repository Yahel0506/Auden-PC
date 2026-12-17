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
      key: p.getAttribute('itunes:key') || `auden-${index}`,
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
    if (!source.p.getAttribute('itunes:key')) source.p.setAttribute('itunes:key', source.key);
    const translation = doc.createElementNS(TTML_NS, 'translation');
    const node = doc.createElementNS(TTML_NS, 'text');
    node.setAttribute('for', source.key);
    node.textContent = text;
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
