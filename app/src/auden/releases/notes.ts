import { locale } from '@/auden/backup/ui/i18n';

/**
 * The changelog the app comes with (docs/releases, one Markdown file a version and language), so what is new can be
 * read with no network. A language with no file of its own reads the English one.
 */
const FILES = import.meta.glob<string>('../../../../docs/releases/v*.md', { eager: true, query: '?raw', import: 'default' });

const byVersion = new Map<string, Map<string, string>>();
for (const [path, text] of Object.entries(FILES)) {
  const name = /\/v(\d+(?:\.\d+)*(?:-[\w.]*\d)?)(?:\.([a-z]{2}))?\.md$/.exec(path);
  if (!name) continue;
  const languages = byVersion.get(name[1]!) ?? new Map<string, string>();
  languages.set(name[2] ?? 'en', text);
  byVersion.set(name[1]!, languages);
}

const order = (a: string, b: string) => b.localeCompare(a, 'en', { numeric: true });

/** The versions with notes, newest first. */
export const releaseVersions: string[] = [...byVersion.keys()].sort(order);

export interface ReleaseSection {
  title: string;
  body: string;
  /** How many entries (bullets) it holds. */
  entries: number;
}

/** A changelog split at its `##` headings: what comes before the first one, and a section for each. */
export function parseChangelog(notes: string): { intro: string; sections: ReleaseSection[] } {
  const [intro = '', ...rest] = notes.replace(/\r\n?/g, '\n').split(/^## +/m);
  return {
    intro: intro.trim(),
    sections: rest.map((part) => {
      const end = part.indexOf('\n');
      const body = end < 0 ? '' : part.slice(end + 1).trim();
      return { title: (end < 0 ? part : part.slice(0, end)).trim(), body, entries: body.split('\n').filter((l) => /^[-*] /.test(l)).length };
    }),
  };
}

/** The notes of [version] in the app's language, or null. How to install it is for who hasn't: the page of the release says it. */
export function releaseNotes(version: string, language: string = locale): ReturnType<typeof parseChangelog> | null {
  const languages = byVersion.get(version) ?? byVersion.get(version.replace(/-.*$/, ''));
  const text = languages?.get(language.slice(0, 2)) ?? languages?.get('en');
  if (!text) return null;
  const { intro, sections } = parseChangelog(text);
  return { intro, sections: sections.filter((s) => !/^(install|instalaci)/i.test(s.title)) };
}
