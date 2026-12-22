// Port of dev/auden/dj/DjInterpreter.kt and DjPlan.kt, as far as this planner's requests go: a model says what was asked
// (never what to play), and every name it gives is held against the library.
//
// The phone signs its requests with a secret; none is put in this app. It only asks when VITE_DJ_INTERPRETER_URL names a
// service that takes `POST /interpret` as the phone's does and keeps the secret on its side.

import { remoteBlocked } from '../offline/state';
import { DjMood, type DjRequest, type DjTrack, understood } from './model';
import { parseRequest } from './parser';

const URL_BASE = (import.meta.env.VITE_DJ_INTERPRETER_URL as string | undefined)?.trim() ?? '';
const TIMEOUT_MS = 4_500;
const MAX_ASK = 300;

export interface DjPlan {
  artists?: string[];
  decades?: number[];
  genres?: string[];
  mood?: string | null;
  playlist?: string | null;
  album?: string | null;
  favorites?: boolean;
  fresh?: boolean;
  rediscover?: boolean;
  local_only?: boolean;
  similar_to?: string[];
}

/** The taste summary the model is given: the most played artists and genres and the playlists, never songs. */
export function contextFor(pool: DjTrack[], language: string) {
  const top = (pick: (t: DjTrack) => string | null | undefined, max: number) => {
    const plays = new Map<string, number>();
    for (const t of pool) {
      const key = pick(t);
      if (key) plays.set(key, (plays.get(key) ?? 0) + 1 + (t.plays ?? 0));
    }
    return [...plays].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => k);
  };
  return { artists: top((t) => t.artist, 30), genres: top((t) => t.genre, 12), playlists: [...new Set(pool.flatMap((t) => t.playlists ?? []))].slice(0, 25), language };
}

/** The plan as the planner reads it; what it leaves empty comes from the keyword reader's [fallback]. */
export function toRequest(plan: DjPlan, text: string, pool: DjTrack[], fallback: DjRequest | null): DjRequest | null {
  const first = <T,>(names: string[] | undefined, read: (r: DjRequest) => T | null | undefined): T | null => {
    for (const name of names ?? []) {
      const parsed = parseRequest(name, pool);
      const found = parsed && read(parsed);
      if (found) return found;
    }
    return null;
  };
  const base: DjRequest = fallback ?? { text: text.trim() };
  const seed = first(plan.similar_to, (r) => r.artist);
  const decade = plan.decades?.map((d) => Math.floor(d / 10) * 10).find((d) => d >= 1900 && d <= 2090);
  const request: DjRequest = {
    ...base,
    text: text.trim(),
    artist: first(plan.artists, (r) => r.artist) ?? (plan.artists?.length ? null : base.artist),
    decade: decade ?? base.decade,
    genre: first(plan.genres, (r) => r.genre) ?? (plan.genres?.length ? null : base.genre),
    mood: Object.values(DjMood).find((m) => String(m).toLowerCase() === plan.mood?.trim().toLowerCase()) ?? base.mood,
    album: plan.album?.trim() || base.album,
    playlist: plan.playlist?.trim() || base.playlist,
    favorites: plan.favorites || base.favorites,
    fresh: plan.fresh || base.fresh,
    rediscover: plan.rediscover || base.rediscover,
    localOnly: plan.local_only || base.localOnly,
    discover: !!plan.similar_to?.length || base.discover,
    discoverSeed: seed ?? base.discoverSeed,
  };
  return understood(request) ? request : fallback;
}

/** The ask as understood once a model has read it, when a service is set and answers in time; else the keyword reading. */
export async function interpret(text: string, pool: DjTrack[], language: string, opts: { base?: string; fetchImpl?: typeof fetch } = {}): Promise<DjRequest | null> {
  const ruled = parseRequest(text, pool);
  const base = opts.base ?? URL_BASE;
  if (!base || !text.trim() || remoteBlocked()) return ruled;
  try {
    const response = await (opts.fetchImpl ?? fetch)(`${base}/interpret`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: text.trim().slice(0, MAX_ASK), context: contextFor(pool, language) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return ruled;
    const body = (await response.text()).trim().replace(/^```(json)?/, '').replace(/```$/, '');
    return toRequest(JSON.parse(body) as DjPlan, text, pool, ruled);
  } catch {
    return ruled;
  }
}
