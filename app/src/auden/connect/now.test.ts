import { describe, expect, it } from 'vitest';
import type { PlaybackState } from '@bitchord/shared/auden-connect';
import { afterCommand, encodeSide, headMs, parseSide, saysNoMoreThan, tiersOf, type ConnectNow } from './now';

const now: ConnectNow = { song: 'b', positionMs: 1000, atServerMs: 5000, moving: true, lengthMs: 60_000, tiers: 'ccua' };
const state = (ids: string[], index: number, over: Partial<PlaybackState> = {}): PlaybackState => ({ queue: ids.map((videoId) => ({ videoId, title: videoId, artist: '' })), index, positionMs: 0, isPlaying: true, volume: 1, shuffle: false, repeat: 'off', ...over });

describe('the side messages of Auden Connect', () => {
  it('go out and come back the same, and a wrong field is as if it were not there', () => {
    const full: ConnectNow = { ...now, source: { title: 'Rock', type: 'playlist', id: 'PL' }, auto: { on: true, chips: ['chill'], chip: null, loading: false } };
    expect(parseSide(encodeSide({ k: 'now', now: full }))).toEqual({ k: 'now', now: full });
    expect(parseSide(encodeSide({ k: 'chip', chip: null }))).toEqual({ k: 'chip', chip: null });
    expect(parseSide(encodeSide({ k: 'auto', on: false }))).toEqual({ k: 'auto', on: false });
    expect(parseSide('{"k":"now","song":"b","pos":-5,"at":1,"moving":false,"len":"x","source":{"title":" "},"auto":{"on":1},"tiers":3}')).toEqual({ k: 'now', now: { song: 'b', positionMs: 0, atServerMs: 1, moving: false, tiers: '' } });
    for (const bad of ['', '[]', '{"k":"other"}', '{"k":"now","song":"b"}', '{"k":"auto","chip":3}', '{"k":"load","song":"b"}']) expect(parseSide(bad)).toBeNull();
  });

  it('the clock runs only while the song moves, up to its end', () => {
    expect(headMs(now, 7000)).toBe(3000);
    expect(headMs(now, 4000)).toBe(1000);
    expect(headMs(now, 900_000)).toBe(60_000);
    expect(headMs({ ...now, moving: false }, 9000)).toBe(1000);
  });

  it('is told again only when the others would be wrong', () => {
    expect(saysNoMoreThan({ ...now, positionMs: 3300, atServerMs: 7000 }, now, 400)).toBe(true);
    expect(saysNoMoreThan({ ...now, positionMs: 3500, atServerMs: 7000 }, now, 400)).toBe(false);
    expect(saysNoMoreThan({ ...now, tiers: 'cc' }, now, 400)).toBe(false);
  });

  it('sections follow a remote’s own command, and another queue’s letters are not used', () => {
    const before = state(['a', 'b', 'c', 'd'], 1);
    expect(afterCommand(now, { action: 'playNext', tracks: [{ videoId: 'x', title: 'x', artist: '' }] }, before, state(['a', 'b', 'x', 'c', 'd'], 1), 0).tiers).toBe('ccuua');
    expect(afterCommand(now, { action: 'move', value: 3, to: 2 }, before, state(['a', 'b', 'd', 'c'], 1), 0).tiers).toBe('ccau');
    const next = afterCommand(now, { action: 'next' }, before, state(['a', 'b', 'c', 'd'], 2), 9000);
    expect(next).toMatchObject({ song: 'c', positionMs: 0, atServerMs: 9000, tiers: 'ccua' });
    expect(next.lengthMs).toBeUndefined();
    expect(tiersOf('cua', 3)).toEqual(['context', 'user', 'autoplay']);
    expect(tiersOf('cua', 2)).toBeNull();
  });
});
