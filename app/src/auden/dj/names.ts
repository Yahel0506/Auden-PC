// Port of dev/auden/dj/voice/NameLookup.kt: a readable form for an artist written in a script the DJ's voices cannot read,
// from MusicBrainz. Asked once per name and remembered, the "none" answer included; only what is spoken changes.

import { remoteBlocked } from '../offline/state';

const TIMEOUT_MS = 2_500;
const PREFIX = 'auden:dj:name:';

export const needsAlias = (name: string): boolean => /(?!\p{Script=Latin})\p{L}/u.test(name);

async function aliasOf(name: string, fetchImpl: typeof fetch): Promise<string | null> {
  const known = localStorage.getItem(PREFIX + name);
  if (known !== null) return known || null;
  if (remoteBlocked()) return null;
  try {
    const url = `https://musicbrainz.org/ws/2/artist?${new URLSearchParams({ query: `artist:"${name}"`, fmt: 'json', limit: '1' })}`;
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const artist = ((await response.json()) as { artists?: { 'sort-name'?: string; aliases?: { name?: string; primary?: boolean | null; locale?: string | null }[] }[] }).artists?.[0];
    const english = artist?.aliases?.find((a) => a.primary && a.locale?.startsWith('en'))?.name;
    const found = [english, artist?.['sort-name']].find((n): n is string => !!n?.trim() && !needsAlias(n)) ?? '';
    localStorage.setItem(PREFIX + name, found);
    return found || null;
  } catch {
    // A timeout or a failure is asked again another time.
    return null;
  }
}

/** [line] with each of [names] that needs it said in its readable form. */
export async function readable(line: string, names: string[], fetchImpl: typeof fetch = fetch): Promise<string> {
  let out = line;
  for (const name of new Set(names)) {
    if (!out.includes(name) || !needsAlias(name)) continue;
    const alias = await aliasOf(name, fetchImpl);
    if (alias) out = out.replaceAll(name, alias);
  }
  return out;
}
