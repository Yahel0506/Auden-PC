// Port of dev/auden/dj/DjModel.kt: what the DJ chooses from and what a set of songs has in common.

/** A song the DJ may play, with only what choosing needs. */
export interface DjTrack {
  /** The video id, or `auden:local:<id>` for a track that is only a file. */
  id: string;
  title: string;
  artist: string;
  album?: string | null;
  genre?: string | null;
  year?: number | null;
  trackNumber?: number | null;
  art?: string | null;
  localUri?: string | null;
  plays: number;
  plays30: number;
  lastPlayedAt: number;
  addedAt: number;
  /** Known only for tracks the analyzer has already seen; never computed for the DJ's sake. */
  bpm?: number | null;
  /** Found by the DJ on YouTube Music's radio of something the listener knows: new to them, and on-theme. */
  discovery?: boolean;
  /** The listener's playlists this song is in. */
  playlists?: string[];
  /** For a discovery: the artist of the song it was found from. */
  because?: string | null;
}

/** A DjTrack with the defaults Kotlin gives (plays 0 …). */
export const djTrack = (t: Pick<DjTrack, 'id' | 'title' | 'artist'> & Partial<DjTrack>): DjTrack => ({ plays: 0, plays30: 0, lastPlayedAt: 0, addedAt: 0, ...t });

const LEAD_SPLIT = / & |, | feat\. | ft\. | x | y /i;
/** The lead of a credit: "A & B", "A, B" and "A feat. B" are all A's. */
export const leadOf = (credit: string): string => (credit.split(LEAD_SPLIT)[0] ?? credit).trim();
export const leadArtist = (t: Pick<DjTrack, 'artist'>): string => leadOf(t.artist);
export const decadeOf = (t: Pick<DjTrack, 'year'>): number | null => (t.year != null && t.year >= 1900 && t.year <= 2099 ? Math.floor(t.year / 10) * 10 : null);

/** "Rock; Pop" and "rock/pop" are rock: the first named genre, lowercased. */
export function normalizeGenre(raw: string): string | null {
  const first = raw.split(/[;/,\u0000]/)[0]?.trim().toLowerCase();
  return first ? first : null;
}
export const genreKeyOf = (t: Pick<DjTrack, 'genre'>): string | null => (t.genre ? normalizeGenre(t.genre) : null);

export const DjMood = {
  FOCUS: 'FOCUS',
  CHILL: 'CHILL',
  ENERGY: 'ENERGY',
  ACOUSTIC: 'ACOUSTIC',
  PARTY: 'PARTY',
  WORKOUT: 'WORKOUT',
  ROMANTIC: 'ROMANTIC',
  MELANCHOLY: 'MELANCHOLY',
  HAPPY: 'HAPPY',
  SLEEP: 'SLEEP',
  ROAD_TRIP: 'ROAD_TRIP',
  NOSTALGIC: 'NOSTALGIC',
  LATIN: 'LATIN',
  NIGHT: 'NIGHT',
  COFFEE: 'COFFEE',
  RAINY: 'RAINY',
} as const;
export type DjMood = (typeof DjMood)[keyof typeof DjMood];

// The phone's sixteen moods and their words (DjModel.kt), in its order.
export const MOOD_KEYWORDS: Record<DjMood, ReadonlySet<string>> = {
  FOCUS: new Set(['instrumental', 'ambient', 'piano', 'classical', 'clásica', 'clasica', 'lo-fi', 'lofi', 'study', 'focus', 'minimal', 'post-rock', 'soundtrack']),
  CHILL: new Set(['chill', 'lounge', 'downtempo', 'bossa', 'soft', 'jazz', 'r&b', 'soul', 'trip hop', 'easy listening', 'dream pop', 'indie pop']),
  ENERGY: new Set(['rock', 'metal', 'punk', 'dance', 'edm', 'electro', 'house', 'techno', 'hip hop', 'hip-hop', 'rap', 'reggaeton', 'trap', 'workout', 'hard', 'drum', 'pop', 'funk']),
  ACOUSTIC: new Set(['acoustic', 'acústico', 'acustico', 'unplugged', 'folk', 'singer-songwriter', 'country', 'bluegrass']),
  PARTY: new Set(['party', 'fiesta', 'club', 'dance', 'edm', 'house', 'reggaeton', 'dembow', 'perreo', 'electro', 'disco', 'antro']),
  WORKOUT: new Set(['workout', 'gym', 'entreno', 'ejercicio', 'metal', 'trap', 'drill', 'hip hop', 'hip-hop', 'rap', 'edm', 'hard', 'drum and bass']),
  ROMANTIC: new Set(['love', 'amor', 'romantic', 'romántic', 'romantico', 'romántico', 'ballad', 'balada', 'bolero', 'r&b', 'soul', 'serenata', 'corazón', 'corazon']),
  MELANCHOLY: new Set(['sad', 'triste', 'melanchol', 'blues', 'heartbreak', 'desamor', 'dolor', 'lágrimas', 'lagrimas', 'indie folk', 'slowcore', 'emo']),
  HAPPY: new Set(['happy', 'feliz', 'sunshine', 'summer', 'verano', 'tropical', 'good vibes', 'dance pop', 'funk', 'disco', 'reggae', 'ska', 'alegr']),
  SLEEP: new Set(['sleep', 'dormir', 'ambient', 'lullaby', 'nana', 'piano', 'nature', 'white noise', 'meditation', 'meditación', 'meditacion']),
  ROAD_TRIP: new Set(['road trip', 'highway', 'carretera', 'viaje', 'classic rock', 'country', 'americana', 'southern', 'soft rock', 'heartland']),
  NOSTALGIC: new Set(['nostalg', 'retro', 'oldies', 'classic', 'clásic', 'vintage', 'golden', 'synthpop', 'new wave', '80s', '90s', '70s', '60s']),
  LATIN: new Set(['latin', 'latino', 'reggaeton', 'salsa', 'bachata', 'cumbia', 'merengue', 'regional', 'mexic', 'corrido', 'banda', 'vallenato', 'urbano']),
  NIGHT: new Set(['night', 'noche', 'midnight', 'nocturn', 'synthwave', 'deep house', 'trip hop', 'downtempo', 'noir', 'chillwave', 'darkwave']),
  COFFEE: new Set(['coffee', 'café', 'cafe', 'jazz', 'bossa', 'lounge', 'brunch', 'singer-songwriter', 'indie', 'acoustic']),
  RAINY: new Set(['rain', 'lluvia', 'rainy', 'mellow', 'shoegaze', 'dream pop', 'slowcore', 'lo-fi', 'lofi', 'indie folk']),
};
export const DJ_MOODS = Object.values(DjMood) as readonly DjMood[];

/** What a block of songs has in common: the thing the DJ says out loud, and the rule the songs obey. */
export type DjTheme =
  | { type: 'artist'; artist: string }
  | { type: 'decade'; decade: number }
  | { type: 'genre'; genre: string }
  | { type: 'mood'; mood: DjMood }
  | { type: 'album'; album: string; artist: string }
  | { type: 'favorites' }
  | { type: 'rediscover' }
  | { type: 'playlist'; name: string }
  | { type: 'fresh' }
  | { type: 'discover' }
  /** What the listener typed, as YouTube Music understood it: songs found by searching it. */
  | { type: 'request'; text: string; taste?: string | null };

const lower = (s: string) => s.toLowerCase();

/** Identity, for not repeating a theme and for the listener's "more / less of this". */
export function themeKey(theme: DjTheme): string {
  switch (theme.type) {
    case 'artist': return `artist:${lower(theme.artist)}`;
    case 'decade': return `decade:${theme.decade}`;
    case 'genre': return `genre:${theme.genre}`;
    case 'mood': return `mood:${theme.mood}`;
    case 'album': return `album:${lower(theme.artist)}:${lower(theme.album)}`;
    case 'favorites': return 'favorites';
    case 'rediscover': return 'rediscover';
    case 'playlist': return `playlist:${lower(theme.name)}`;
    case 'fresh': return 'fresh';
    case 'discover': return 'discover';
    case 'request': return `request:${lower(theme.text)}`;
  }
}

/** The family a theme belongs to; two blocks in a row are never of the same one unless asked for. */
export const themeKind = (theme: DjTheme): string => themeKey(theme).split(':')[0]!;

/** A run of songs that all obey one theme. */
export interface DjBlock {
  theme: DjTheme;
  tracks: DjTrack[];
}

/** What the listener asked for, understood. Every filter is optional and they combine. */
export interface DjRequest {
  text: string;
  artist?: string | null;
  decade?: number | null;
  genre?: string | null;
  mood?: DjMood | null;
  favorites?: boolean;
  fresh?: boolean;
  rediscover?: boolean;
  localOnly?: boolean;
  /** What a set of the DJ's page asks for by name (the phone's DjRequest). */
  album?: string | null;
  playlist?: string | null;
  discover?: boolean;
  /** The artist the discoveries follow. */
  discoverSeed?: string | null;
  /** Discoveries from the songs hardly played. */
  discoverFar?: boolean;
}

/** True when the text said something the DJ could act on. */
export const understood = (r: DjRequest): boolean => !!(r.artist || r.decade != null || r.genre || r.mood || r.favorites || r.fresh || r.rediscover || r.localOnly || r.album || r.playlist || r.discover);
