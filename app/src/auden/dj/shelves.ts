// Port of dev/auden/dj/DjShelves.kt: the sets the DJ's page offers, each with a reason in the listener's own data.
import { type DjMood, type DjRequest, type DjTrack, decadeOf, genreKeyOf, leadArtist } from './model';

export type DjSection = 'START' | 'FOR_YOU' | 'COME_BACK' | 'DISCOVER' | 'MOMENT' | 'EXPLORE';
export type DjCardKind =
  | 'FOR_YOU' | 'SURPRISE' | 'MOOD' | 'FAVORITES' | 'TOP_ARTIST' | 'HABITUAL_GENRE' | 'LOST_SONGS' | 'LOST_ARTIST' | 'LOST_ALBUM'
  | 'DISCOVER_NEAR' | 'DISCOVER_ARTIST' | 'DISCOVER_FAR' | 'MOMENT' | 'THEME_ARTIST' | 'THEME_GENRE' | 'THEME_DECADE' | 'THEME_ALBUM'
  | 'TOP_ALBUM' | 'TOP_DECADE';

/** What the phone's requests carry beyond Auden Web's. */
export interface DjSetRequest extends DjRequest {
  album?: string | null;
  playlist?: string | null;
  discover?: boolean;
  discoverSeed?: string | null;
  discoverFar?: boolean;
}

export interface DjSetCard {
  /** Stable between builds, so a redrawn card keeps its place and a saved one is recognised. */
  id: string;
  section: DjSection;
  kind: DjCardKind;
  subject?: string;
  /** A figure its reason uses: months away, the decade, the plays this month, the moment of the day. */
  number?: number;
  mood?: DjMood;
  preview: string[];
  covers: string[];
  songs: number;
  /** Null for the ones the DJ chooses itself. */
  request: DjSetRequest | null;
  regenerable: boolean;
}
export type DjHome = ReadonlyArray<{ section: DjSection; cards: DjSetCard[] }>;

export interface ShelfInput {
  tracks: readonly DjTrack[];
  now: number;
  hour: number;
  weekend: boolean;
  moods: readonly DjMood[];
  matchesMood: (track: DjTrack, mood: DjMood) => boolean;
  moodPrior: (mood: DjMood, hour: number, weekend: boolean) => number;
  /** How many times each set (by id) was drawn again. */
  variants?: Readonly<Record<string, number>>;
}

export const MIN_SET = 4;
const DAY_MS = 86_400_000;
const LOST_SONG_DAYS = 90;
const LOST_ARTIST_DAYS = 60;
const STREAMED_FOR_DISCOVERY = 8;
const OVERLAP_LIMIT = 0.7;

const lower = (s: string) => s.toLowerCase();
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const sum = (ts: readonly DjTrack[], of: (t: DjTrack) => number) => ts.reduce((n, t) => n + of(t), 0);
const plays = (ts: readonly DjTrack[]) => sum(ts, (t) => t.plays);
const plays30 = (ts: readonly DjTrack[]) => sum(ts, (t) => t.plays30);
const lastPlayed = (ts: readonly DjTrack[]) => Math.max(...ts.map((t) => t.lastPlayedAt));
const artistsIn = (ts: readonly DjTrack[]) => new Set(ts.map((t) => lower(leadArtist(t)))).size;
const idsOf = (ts: readonly DjTrack[]) => new Set(ts.map((t) => t.id));

function rotate<T>(list: readonly T[], by: number): T[] {
  const n = list.length ? by % list.length : 0;
  return [...list.slice(n), ...list.slice(0, n)];
}
function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const id of a) if (b.has(id)) common++;
  return common / (a.size + b.size - common);
}
function groups(ts: readonly DjTrack[], key: (t: DjTrack) => string | null): Map<string, DjTrack[]> {
  const out = new Map<string, DjTrack[]>();
  for (const t of ts) {
    const k = key(t);
    if (k === null) continue;
    const list = out.get(k);
    if (list) list.push(t);
    else out.set(k, [t]);
  }
  return out;
}
/** mulberry32 over the id, its variant and the day: the page is the same all day and changes the next. */
function seeded(id: string, variant: number, day: number): () => number {
  let h = 2166136261;
  for (const c of `${id}|${variant}|${day}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffledWith<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** 0 morning, 1 afternoon, 2 evening, 3 night. */
export const momentOf = (hour: number): number => (hour >= 5 && hour <= 11 ? 0 : hour >= 12 && hour <= 18 ? 1 : hour >= 19 && hour <= 22 ? 2 : 3);

/** The page. A set or a section the data cannot support is left out, and no two sets are mostly the same songs. */
export function buildShelves({ tracks, now, hour, weekend, moods, matchesMood, moodPrior, variants = {} }: ShelfInput): DjHome {
  if (artistsIn(tracks) < MIN_SET) return [];
  const day = Math.floor(now / DAY_MS);
  const variant = (id: string) => variants[id] ?? 0;
  const random = (id: string) => seeded(id, variant(id), day);
  const preview = (id: string, of: readonly DjTrack[]) => shuffledWith([...new Set(of.map(leadArtist))], random(id)).slice(0, 3);
  const covers = (id: string, of: readonly DjTrack[], n = 4) => {
    const known = [...of].sort((a, b) => b.plays * 2 + b.plays30 * 3 - (a.plays * 2 + a.plays30 * 3));
    const art = [...new Set(known.flatMap((t) => (t.art ? [t.art] : [])))];
    return shuffledWith(art.slice(0, n * 3), random(id)).slice(0, n);
  };
  const taken: Array<Set<string>> = [];
  const usedArtists = new Set<string>();
  const usedAlbums = new Set<string>();
  let usedGenre: string | null = null;
  const fresh = (of: readonly DjTrack[]) => {
    const ids = idsOf(of);
    if (taken.some((t) => overlap(t, ids) > OVERLAP_LIMIT)) return false;
    taken.push(ids);
    return true;
  };
  const card = (id: string, section: DjSection, kind: DjCardKind, rest: Partial<DjSetCard> = {}): DjSetCard => ({
    id, section, kind, preview: [], covers: [], songs: 0, request: null, regenerable: true, ...rest,
  });
  const ranked = (map: Map<string, DjTrack[]>, keep: (ts: DjTrack[], key: string) => boolean, score: (ts: DjTrack[]) => number) =>
    [...map].filter(([k, ts]) => keep(ts, k)).sort((a, b) => score(b[1]) - score(a[1]));

  const byArtist = groups(tracks, (t) => lower(leadArtist(t)));
  const byAlbum = groups(tracks, (t) => (t.album?.trim() ? `${lower(t.album)}\u0000${lower(leadArtist(t))}` : null));
  const byGenre = groups(tracks, genreKeyOf);
  const byDecade = groups(tracks, (t) => (decadeOf(t) === null ? null : String(decadeOf(t))));
  const wide = (ts: DjTrack[]) => ts.length >= 8 && artistsIn(ts) >= MIN_SET;
  const moodSets = moods.map((mood) => ({ mood, of: tracks.filter((t) => matchesMood(t, mood)) })).filter(({ of }) => artistsIn(of) >= MIN_SET);

  // Start
  const loved = tracks.filter((t) => t.plays >= 3);
  const start = [
    card('for-you', 'START', 'FOR_YOU', { regenerable: false, covers: covers('for-you', loved.length ? loved : tracks) }),
    card('surprise', 'START', 'SURPRISE', { regenerable: false }),
    ...moodSets.map(({ mood, of }) =>
      card(`start-${mood}`, 'START', 'MOOD', { mood, songs: of.length, request: { text: lower(mood), mood }, regenerable: false, covers: covers(`start-${mood}`, of, 1) }),
    ),
  ];

  // Made for you
  const forYou: DjSetCard[] = [];
  if (artistsIn(loved) >= MIN_SET && fresh(loved)) {
    forYou.push(card('favorites', 'FOR_YOU', 'FAVORITES', { songs: loved.length, preview: preview('favorites', loved), covers: covers('favorites', loved), request: { text: 'favorites', favorites: true } }));
  }
  rotate(ranked(byArtist, (ts) => ts.length >= MIN_SET && plays30(ts) >= 6, plays30), variant('top-artist')).slice(0, 4).forEach(([key, of], n) => {
    if (!fresh(of)) return;
    const artist = leadArtist(of[0]!);
    usedArtists.add(key);
    forYou.push(card(`top-artist-${n}`, 'FOR_YOU', 'TOP_ARTIST', { subject: artist, number: plays30(of), songs: of.length, covers: covers(`top-artist-${n}`, of), request: { text: artist, artist } }));
  });
  ranked(byGenre, (ts) => wide(ts) && plays(ts) >= 30, plays).slice(0, 3).forEach(([genre, of], n) => {
    if (n > 0 && plays30(of) < 10) return;
    if (!fresh(of)) return;
    usedGenre ??= genre;
    const id = n === 0 ? 'habitual-genre' : `habitual-genre-${n}`;
    forYou.push(card(id, 'FOR_YOU', 'HABITUAL_GENRE', { subject: capital(genre), songs: of.length, preview: preview(id, of), covers: covers(id, of), request: { text: genre, genre } }));
  });
  const albumCard = (id: string, section: DjSection, kind: DjCardKind, of: DjTrack[], number: number | undefined, coverCount: number) => {
    const album = of[0]!.album!;
    const artist = leadArtist(of[0]!);
    return card(id, section, kind, { subject: album, number, songs: of.length, preview: [artist], covers: covers(id, of, coverCount), request: { text: album, album, artist } });
  };
  const freshAlbum = (of: DjTrack[]) => {
    const name = lower(of[0]!.album!);
    if (usedAlbums.has(name) || !fresh(of)) return false;
    usedAlbums.add(name);
    return true;
  };
  rotate(ranked(byAlbum, (ts) => ts.length >= MIN_SET && plays30(ts) >= 6, plays30), variant('top-album')).slice(0, 3).forEach(([, of], n) => {
    if (freshAlbum(of)) forYou.push(albumCard(`top-album-${n}`, 'FOR_YOU', 'TOP_ALBUM', of, plays30(of), 4));
  });
  const topDecade = ranked(byDecade, (ts) => wide(ts) && plays30(ts) >= 10, plays30)[0];
  if (topDecade && fresh(topDecade[1])) {
    const decade = Number(topDecade[0]);
    forYou.push(card('top-decade', 'FOR_YOU', 'TOP_DECADE', { number: decade, songs: topDecade[1].length, preview: preview('top-decade', topDecade[1]), covers: covers('top-decade', topDecade[1]), request: { text: `${decade}s`, decade } }));
  }

  // Come back to
  const comeBack: DjSetCard[] = [];
  const monthsSince = (at: number) => Math.floor((now - at) / DAY_MS / 30);
  const lost = (at: number, days: number) => at >= 1 && at < now - days * DAY_MS;
  const lostSongs = tracks.filter((t) => t.plays >= 5 && lost(t.lastPlayedAt, LOST_SONG_DAYS));
  if (artistsIn(lostSongs) >= MIN_SET && fresh(lostSongs)) {
    const median = lostSongs.map((t) => t.lastPlayedAt).sort((a, b) => a - b)[Math.floor(lostSongs.length / 2)]!;
    comeBack.push(card('lost-songs', 'COME_BACK', 'LOST_SONGS', { number: monthsSince(median), songs: lostSongs.length, preview: preview('lost-songs', lostSongs), covers: covers('lost-songs', lostSongs), request: { text: 'rediscover', rediscover: true } }));
  }
  const lostArtists = ranked(byArtist, (ts, k) => !usedArtists.has(k) && ts.length >= MIN_SET && plays(ts) >= 12 && lost(lastPlayed(ts), LOST_ARTIST_DAYS), plays);
  rotate(lostArtists, variant('lost-artist')).slice(0, 2).forEach(([key, of], n) => {
    if (!fresh(of)) return;
    const artist = leadArtist(of[0]!);
    usedArtists.add(key);
    comeBack.push(card(`lost-artist-${n}`, 'COME_BACK', 'LOST_ARTIST', { subject: artist, number: monthsSince(lastPlayed(of)), songs: of.length, covers: covers(`lost-artist-${n}`, of), request: { text: artist, artist } }));
  });
  rotate(ranked(byAlbum, (ts) => ts.length >= MIN_SET && plays(ts) >= 6 && lost(lastPlayed(ts), LOST_ARTIST_DAYS), plays), variant('lost-album')).slice(0, 2).forEach(([, of], n) => {
    if (freshAlbum(of)) comeBack.push(albumCard(`lost-album-${n}`, 'COME_BACK', 'LOST_ALBUM', of, monthsSince(lastPlayed(of)), 1));
  });

  // Discover: YouTube Music's radio of what the listener streams, so it needs some streamed history
  const discover: DjSetCard[] = [];
  const streamed = tracks.filter((t) => t.plays > 0 && !t.localUri);
  if (streamed.length >= STREAMED_FOR_DISCOVERY) {
    discover.push(card('discover-near', 'DISCOVER', 'DISCOVER_NEAR', { regenerable: false, covers: covers('discover-near', streamed, 3), request: { text: 'discover', discover: true } }));
    rotate(ranked(groups(streamed, leadArtist), () => true, plays), variant('discover-artist')).slice(0, 3).forEach(([artist, of], n) => {
      const id = n === 0 ? 'discover-artist' : `discover-artist-${n}`;
      discover.push(card(id, 'DISCOVER', 'DISCOVER_ARTIST', { subject: artist, covers: covers(id, of, 3), request: { text: artist, discover: true, discoverSeed: artist } }));
    });
    const rare = streamed.filter((t) => t.plays <= 6);
    if (rare.length >= STREAMED_FOR_DISCOVERY / 2) {
      discover.push(card('discover-far', 'DISCOVER', 'DISCOVER_FAR', { regenerable: false, covers: covers('discover-far', rare, 3), request: { text: 'discover far', discover: true, discoverFar: true } }));
    }
  }

  // By the moment
  const moment = [...moodSets]
    .sort((a, b) => moodPrior(b.mood, hour, weekend) - moodPrior(a.mood, hour, weekend))
    .slice(0, 6)
    .map(({ mood, of }) => card(`moment-${mood}`, 'MOMENT', 'MOMENT', { mood, number: momentOf(hour), songs: of.length, preview: preview(`moment-${mood}`, of), covers: covers(`moment-${mood}`, of), request: { text: lower(mood), mood } }));

  // Explore your music
  const explore: DjSetCard[] = [];
  rotate(ranked(byArtist, (ts, k) => ts.length >= 5 && !usedArtists.has(k), plays).slice(0, 30), variant('theme-artist')).slice(0, 8).forEach(([key, of], n) => {
    if (!fresh(of)) return;
    const artist = leadArtist(of[0]!);
    usedArtists.add(key);
    explore.push(card(`theme-artist-${n}`, 'EXPLORE', 'THEME_ARTIST', { subject: artist, songs: of.length, covers: covers(`theme-artist-${n}`, of, 1), request: { text: artist, artist } }));
  });
  rotate(ranked(byGenre, (ts, k) => k !== usedGenre && wide(ts), (ts) => ts.length), variant('theme-genre')).slice(0, 5).forEach(([genre, of], n) => {
    const id = `theme-genre-${n}`;
    if (fresh(of)) explore.push(card(id, 'EXPLORE', 'THEME_GENRE', { subject: capital(genre), songs: of.length, preview: preview(id, of), covers: covers(id, of), request: { text: genre, genre } }));
  });
  rotate(ranked(byDecade, wide, (ts) => ts.length), variant('theme-decade')).slice(0, 4).forEach(([key, of], n) => {
    const id = `theme-decade-${n}`;
    const decade = Number(key);
    if (fresh(of)) explore.push(card(id, 'EXPLORE', 'THEME_DECADE', { number: decade, songs: of.length, preview: preview(id, of), covers: covers(id, of), request: { text: `${decade}s`, decade } }));
  });
  rotate(ranked(byAlbum, (ts) => ts.length >= 5 && !usedAlbums.has(lower(ts[0]!.album!)), plays), variant('theme-album')).slice(0, 6).forEach(([, of], n) => {
    if (fresh(of)) explore.push(albumCard(`theme-album-${n}`, 'EXPLORE', 'THEME_ALBUM', of, undefined, 1));
  });

  const page: Array<{ section: DjSection; cards: DjSetCard[] }> = [
    { section: 'START', cards: start }, { section: 'FOR_YOU', cards: forYou }, { section: 'COME_BACK', cards: comeBack },
    { section: 'DISCOVER', cards: discover }, { section: 'MOMENT', cards: moment }, { section: 'EXPLORE', cards: explore },
  ];
  return page.filter((s) => s.cards.length > 0);
}

const SURPRISE_WEIGHT: Record<DjSection, number> = { START: 0, FOR_YOU: 0.7, MOMENT: 1, COME_BACK: 1.2, DISCOVER: 1.3, EXPLORE: 1.3 };
/** The set "surprise me" starts: one the page offers, the least obvious likelier, not one started lately. */
export function surpriseSet(home: DjHome, recent: ReadonlySet<string>, random: () => number = Math.random): DjSetCard | null {
  const pool = home.flatMap((s) => s.cards).filter((c) => c.section !== 'START' && c.request);
  const unseen = pool.filter((c) => !recent.has(c.id));
  const from = unseen.length ? unseen : pool;
  let roll = random() * from.reduce((n, c) => n + SURPRISE_WEIGHT[c.section], 0);
  for (const c of from) if ((roll -= SURPRISE_WEIGHT[c.section]) <= 0) return c;
  return from.at(-1) ?? null;
}
