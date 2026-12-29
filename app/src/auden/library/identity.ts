// Port of dev/auden/library/SongIdentity.kt (same / versionOf / sharesACredit / seconds) and
// dev/auden/library/io/PlaylistMatcher.kt (normalize), and then further where a computer's files need it: their tags
// come from many places ("Song - Remastered 2009" beside YouTube's "Song (Remastered 2009)").

const LENGTH_TOLERANCE_SEC = 3;
/** On one album a title names one recording: only a length that is plainly another take tells them apart. */
const SAME_ALBUM_TOLERANCE_SEC = 12;
/** What rounding alone does to the length of one recording. */
const SAME_RECORDING_SEC = 1;

export interface IdentitySong {
  videoId?: string | null;
  localUri?: string | null;
  title: string;
  artist: string;
  /** Who the album is by, where the file says it: another name the song may go by. */
  albumArtist?: string | null;
  album?: string | null;
  durationSec?: number | null;
}

const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
const plain = (s: string): string => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const INNERMOST = /[([]([^()[\]]*)[)\]]/g;
/** [folded] without its brackets, and what was in them. An unclosed one goes to the end. */
function unbracket(folded: string): { text: string; inside: string[] } {
  const inside: string[] = [];
  let text = folded;
  for (let pass = 0; pass < 3 && /[([]/.test(text); pass++) {
    text = text.replace(INNERMOST, (_, inner: string) => {
      inside.push(inner);
      return ' ';
    });
  }
  return { text, inside };
}

/** Lower-case, accent-free, without bracketed credits or punctuation. */
export function normalizeKey(s: string): string {
  return plain(unbracket(fold(s)).text);
}

// ---- Titles ------------------------------------------------------------------------------------------------

/** Words that make a different recording of a song: by how they start, or whole where "=" says it. */
const VERSION_STEMS: readonly (readonly [string, string])[] = [
  ['=live', 'live'], ['=vivo', 'live'], ['=directo', 'live'], ['=concert', 'live'], ['concierto', 'live'], ['unplug', 'live'], ['desenchuf', 'live'], ['session', 'live'], ['sesion', 'live'],
  ['acoust', 'acoustic'], ['acustic', 'acoustic'], ['remix', 'remix'], ['remezcl', 'remix'], ['rmx', 'remix'], ['instrument', 'instrumental'], ['cover', 'cover'],
  ['karaoke', 'karaoke'], ['=demo', 'demo'], ['=demos', 'demo'], ['maqueta', 'demo'], ['sped', 'sped'], ['speed', 'sped'], ['slowed', 'slowed'], ['reverb', 'reverb'], ['nightcore', 'nightcore'],
  ['extended', 'extended'], ['extendid', 'extended'], ['=radio', 'radio'], ['piano', 'piano'], ['stripped', 'stripped'], ['orchestra', 'orchestral'], ['orquest', 'orchestral'],
  ['symphon', 'orchestral'], ['sinfonic', 'orchestral'], ['acapella', 'acapella'], ['cappella', 'acapella'], ['lofi', 'lofi'], ['bootleg', 'bootleg'], ['=vip', 'vip'],
  ['outtake', 'alternate'], ['alternat', 'alternate'], ['rerecord', 'rerecorded'], ['regrab', 'rerecorded'], ['reprise', 'reprise'], ['interlud', 'interlude'],
];
/** What a file or a shop says of a song that is still the same recording. */
const PACKAGING = /remaster|\b(mono|stereo|estereo|single|sencillo|album|version|bonus|explicit|clean|deluxe|edit|edicion|edition|original|anniversary|aniversario|feat|ft|featuring|with|from|soundtrack|lyrics?|letra|audio|video|visuali[sz]er|official|oficial|hd|hq)\b|\b(19|20)\d\d\b/;
const PART = /[\s,:]*\b(?:pt|part|parte)\b\.?\s*(\d+|[ivx]+)\b/g;
const FEATURING = /[\s,]+(?:feat|ft|featuring)\b\.?\s.*$/;
const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };

function addVersions(segment: string, out: Set<string>): void {
  const text = segment.replace(/\bre-recorded\b/g, 'rerecorded').replace(/\blo-fi\b/g, 'lofi').replace(/\ba cappella\b/g, 'acappella');
  for (const word of plain(text).split(' ')) {
    const stem = VERSION_STEMS.find(([start]) => (start.startsWith('=') ? word === start.slice(1) : word.startsWith(start)));
    if (stem) out.add(stem[1]);
    else if (word === 'mix' && !/\boriginal mix\b/.test(text)) out.add('mix');
  }
  // "(Taylor's Version)": the singer's own recording of it.
  const own = /(\S+?)['’]s version\b/.exec(text);
  if (own) out.add(`by ${plain(own[1]!)}`);
}

export interface TitleIdentity {
  /** What the song is called, and nothing else: what two names of one song have in common. */
  key: string;
  /** The versions it names, the ones that make a different recording. A remaster or a guest is not one. */
  versions: ReadonlySet<string>;
}

/**
 * A title taken apart. "Song (Remastered 2009)", "Song - Remastered 2009" and "Song (feat. X)" are one song; "Song (Live)",
 * "Song - En vivo" and "Song, Pt. 2" are not it. Only what describes the song is dropped after a dash: "Love - Hate" stays.
 */
export function titleIdentity(title: string): TitleIdentity {
  const versions = new Set<string>();
  const { text, inside } = unbracket(fold(title).replaceAll('&', ' and '));
  for (const segment of inside) addVersions(segment, versions);
  const parts = (segment: string) => {
    for (const m of segment.matchAll(PART)) versions.add(`part ${ROMAN[m[1]!] ?? m[1]!}`);
  };
  inside.forEach(parts);
  const [head = '', ...tails] = text.split(/\s+[-–—|]+\s+/);
  const kept = [head];
  for (const tail of tails) {
    const said = new Set<string>();
    addVersions(tail, said);
    if (kept.join('').trim() && (said.size || !plain(tail) || PACKAGING.test(tail))) {
      said.forEach((v) => versions.add(v));
      parts(tail);
    } else kept.push(tail);
  }
  let name = kept.join(' ').replace(FEATURING, ' ');
  if (plain(name.replace(PART, ' '))) {
    parts(name);
    name = name.replace(PART, ' ');
  }
  // All of it in brackets ("(Intro)"): that is its name.
  return { key: plain(name) || (inside.length ? plain(fold(title)) : ''), versions };
}

/** [title]'s key: rows with different ones are never the same song by their metadata. */
export const titleKey = (title: string): string => titleIdentity(title).key;

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((x) => b.has(x));

/** What the name of a record says of every song on it. */
const ALBUM_VERSIONS = new Set(['live', 'acoustic', 'remix', 'instrumental', 'karaoke', 'demo', 'orchestral', 'acapella', 'by']);
function albumVersions(album: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (album) addVersions(fold(album), out);
  return new Set([...out].filter((v) => ALBUM_VERSIONS.has(v.split(' ')[0]!)));
}
const union = (a: ReadonlySet<string>, b: ReadonlySet<string>): Set<string> => new Set([...a, ...b]);

/** "Album (Deluxe Edition)" and "Album - EP" are "Album". */
const albumKey = (album: string | null | undefined): string => (album ? titleKey(album).replace(/ (ep|single)$/, '') || normalizeKey(album) : '');

// ---- Artists -----------------------------------------------------------------------------------------------

const CREDIT_SEPARATORS = /\s*(?:,|&|\+|\/|;|•|·|\\|\0|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|\bwith\b|\bcon\b|\band\b|\by\b|\bx\b|\bvs\b\.?)\s*/i;
const NOBODY = new Set(['various artists', 'varios artistas', 'various']);

function credits(artist: string): Set<string> {
  const names = artist.split(CREDIT_SEPARATORS).map((name) => normalizeKey(name) || plain(fold(name)));
  return new Set([normalizeKey(artist), ...names].map((name) => name.replace(/^the /, '')).filter((name) => name && !NOBODY.has(name)));
}

/** Whether the two credits name someone in common: a credit is a whole name, not a part of one ("Ed", "Ed Sheeran"). */
export function sharesACredit(a: string, b: string): boolean {
  const have = credits(b);
  return [...credits(a)].some((name) => have.has(name));
}
const creditOf = (s: IdentitySong): string => [s.artist, s.albumArtist].filter(Boolean).join('; ');

// ---- Songs -------------------------------------------------------------------------------------------------

/** "3:45" or "1:02:03" in seconds, or null when blank, malformed or zero. */
export function parseDurationText(text?: string | null): number | null {
  if (text == null || text.trim() === '') return null;
  const parts = text.trim().split(':');
  let total = 0;
  for (const part of parts) {
    if (!/^[+-]?\d+$/.test(part)) return null;
    total = total * 60 + Number(part);
  }
  return total > 0 ? total : null;
}

const known = (sec: number | null | undefined): number | null => (sec != null && sec > 0 ? sec : null);

/**
 * How surely two rows are the same recording by what they say of themselves, more being surer; null when they are not. The
 * titles must agree once accents, case, punctuation, guests and packaging are ignored; the version must be the same, whether
 * the title says it or the record's name does; the artists must share a credit; and the lengths, when both are known, must be
 * within a few seconds. Asking all of it keeps a cover or a live take from passing as the studio song.
 */
export function likeness(a: IdentitySong, b: IdentitySong): number | null {
  const titleA = titleIdentity(a.title);
  const titleB = titleIdentity(b.title);
  if (titleA.key === '' || titleA.key !== titleB.key) return null;
  const onA = albumVersions(a.album);
  const onB = albumVersions(b.album);
  if (!sameSet(titleA.versions, titleB.versions) && !sameSet(union(titleA.versions, onA), union(titleB.versions, onB))) return null;
  if (!sharesACredit(creditOf(a), creditOf(b))) return null;
  const albumA = albumKey(a.album);
  const album = albumA !== '' && albumA === albumKey(b.album);
  const lengthA = known(a.durationSec);
  const lengthB = known(b.durationSec);
  const apart = lengthA === null || lengthB === null ? null : Math.abs(lengthA - lengthB);
  // Two titles that say nothing, one of them on a concert's record ("MTV Unplugged"): only the very same length makes them one.
  const recordsDiffer = !album && !sameSet(union(titleA.versions, onA), union(titleB.versions, onB));
  if (apart === null) {
    if (recordsDiffer) return null;
  } else if (apart > (album ? SAME_ALBUM_TOLERANCE_SEC : recordsDiffer ? SAME_RECORDING_SEC : LENGTH_TOLERANCE_SEC)) return null;
  return (album ? 40 : 0) + (apart === null ? 0 : 20 - apart) + (plain(fold(a.title)) === plain(fold(b.title)) ? 5 : 0);
}

/** Whether two rows are the same recording: the same YouTube id, the same file, or alike (see [likeness]). */
export function sameSong(a: IdentitySong, b: IdentitySong): boolean {
  if (a.videoId != null && a.videoId.trim() !== '' && a.videoId === b.videoId) return true;
  if (a.localUri != null && a.localUri === b.localUri) return true;
  return likeness(a, b) !== null;
}

/**
 * Whether a file a search took for a song can be it. A search is allowed to be wrong about a length or a take that a
 * file's own words deny; the listener's word, or an id in the file's name, is not asked.
 */
export function contradicts(a: IdentitySong, b: IdentitySong): boolean {
  const lengthA = known(a.durationSec);
  const lengthB = known(b.durationSec);
  if (lengthA !== null && lengthB !== null && Math.abs(lengthA - lengthB) > SAME_ALBUM_TOLERANCE_SEC) return true;
  const titleA = titleIdentity(a.title);
  const titleB = titleIdentity(b.title);
  return titleA.key === titleB.key && !sameSet(titleA.versions, titleB.versions) && !sameSet(union(titleA.versions, albumVersions(a.album)), union(titleB.versions, albumVersions(b.album)));
}
