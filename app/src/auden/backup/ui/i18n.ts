import englishCatalog from './messages/en.json';

const english: Record<string, string> = englishCatalog;

const catalogs = import.meta.glob<{ default: Record<string, string> }>('./messages/*.json', {
  eager: true,
});
/** The app's language: the message catalogue it reads, and what dates and numbers follow. */
const LANGUAGE_KEY = 'auden:language';
/** Every language the app has messages for. */
export const LANGUAGES: string[] = Object.keys(catalogs)
  .map((path) => /\.\/messages\/(.+)\.json$/.exec(path)?.[1] ?? '')
  .filter(Boolean)
  .sort();
/** The language the listener chose in Settings › General, or null for the system's. */
export const chosenLanguage: string | null = (() => {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    return saved && LANGUAGES.includes(saved) ? saved : null;
  } catch {
    return null;
  }
})();
/** Keeps the choice (null: follow the system) for the next start, which is when the catalogue is read. */
export function keepLanguage(code: string | null): void {
  try {
    if (code) localStorage.setItem(LANGUAGE_KEY, code);
    else localStorage.removeItem(LANGUAGE_KEY);
  } catch {
    // Storage unavailable: nothing to keep.
  }
}
/** Keeps the choice and reloads. */
export function setLanguage(code: string | null): void {
  keepLanguage(code);
  location.reload();
}
export const locale = (() => {
  if (chosenLanguage) return chosenLanguage;
  const language = typeof navigator === 'undefined' ? 'en' : navigator.languages?.[0] ?? navigator.language;
  try {
    const canonical = Intl.getCanonicalLocales(language)[0] ?? 'en';
    const intl = new Intl.Locale(canonical);
    if (intl.language === 'zh') return intl.script === 'Hant' || intl.region === 'TW' || intl.region === 'HK' ? 'zh-TW' : 'zh-CN';
    return Object.hasOwn(catalogs, `./messages/${intl.language}.json`) ? intl.language : 'en';
  } catch {
    return 'en';
  }
})();
const messages = catalogs[`./messages/${locale}.json`]?.default ?? {};

export function number(value: number): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function date(value: Date): string {
  return new Intl.DateTimeFormat(locale).format(value);
}

export function t(key: string, values?: Record<string, string | number>): string {
  let source = messages[key] ?? english[key] ?? key;
  if (!values) return source;

  let cursor = 0;
  while (cursor < source.length) {
    const open = source.indexOf('{', cursor);
    if (open < 0) break;
    const header = /^\{([A-Za-z][\w]*),\s*plural,\s*/.exec(source.slice(open));
    if (!header) { cursor = open + 1; continue; }
    const bodyStart = open + header[0].length;
    let depth = 1;
    let end = bodyStart;
    for (; end < source.length && depth; end++) {
      if (source[end] === '{') depth++;
      else if (source[end] === '}') depth--;
    }
    if (depth) { cursor = bodyStart; continue; }
    const amount = values[header[1]!];
    if (typeof amount !== 'number') { cursor = end; continue; }
    const body = source.slice(bodyStart, end - 1);
    const forms = new Map<string, string>();
    const pattern = /(=?[\w-]+)\s*\{/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(body))) {
      let formDepth = 1;
      let formEnd = pattern.lastIndex;
      for (; formEnd < body.length && formDepth; formEnd++) {
        if (body[formEnd] === '{') formDepth++;
        else if (body[formEnd] === '}') formDepth--;
      }
      if (!formDepth) forms.set(match[1]!, body.slice(pattern.lastIndex, formEnd - 1));
      pattern.lastIndex = formEnd;
    }
    const selected = forms.get(`=${amount}`) ?? forms.get(new Intl.PluralRules(locale).select(amount)) ?? forms.get('other');
    if (selected === undefined) { cursor = end; continue; }
    const formatted = selected.replace(/#/g, number(amount));
    source = source.slice(0, open) + formatted + source.slice(end);
    cursor = open + formatted.length;
  }
  return source.replace(/\{([A-Za-z][\w]*)\}/g, (placeholder: string, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : placeholder,
  );
}
