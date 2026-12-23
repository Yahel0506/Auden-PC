import { describe, expect, it } from 'vitest';
import type { StoredBucket } from '../db/schema';
import { hasPhoneArt, withShowableArt } from './phoneArt';

const file = 'file:///data/user/0/dev.auden.app/files/download-artwork/a.jpg';
const track = (id: string, album: string, art: string) => ({ id, title: id, artist: 'Nsqk & Other', album, albumId: null, artistId: null, art, ms: 1, plays: 1, last: 0, days: {} });
const name = (n: string, art: string) => ({ name: n, sub: null, art, id: null, ms: 1, plays: 1, key: null, days: {} });
const month = (m: string, tracks: StoredBucket['tracks'], artists: StoredBucket['artists'] = [], albums: StoredBucket['albums'] = []): StoredBucket => ({
  version: 2, month: m, tracks, artists, albums, hours: [], days: {}, trackDays: null, artistDays: null, albumDays: null,
});

describe('covers the phone kept as files', () => {
  it('come from another month, the library, the album, then YouTube; the stored months are not touched', () => {
    const months = [
      month('2026-11', [track('aaaaaaaaaaa', 'One', 'https://x/a')]),
      month(
        '2026-12',
        [track('aaaaaaaaaaa', 'One', file), track('bbbbbbbbbbb', 'Two', file), track('ccccccccccc', 'One', file), track('ddddddddddd', 'Four', file)],
        [name('Nsqk', file)],
        [name('Two', file), name('Unknown', file)],
      ),
    ];
    const [, dec] = withShowableArt(months, [{ videoId: 'bbbbbbbbbbb', thumbnailUrl: 'https://x/b' }]);
    expect(dec!.tracks.map((t) => t.art)).toEqual(['https://x/a', 'https://x/b', 'https://x/a', 'https://i.ytimg.com/vi/ddddddddddd/hqdefault.jpg']);
    expect(dec!.artists[0]!.art).toBe('https://x/a');
    expect(dec!.albums.map((a) => a.art)).toEqual(['https://x/b', null]);
    expect(months[1]!.tracks[0]!.art).toBe(file);
    expect(hasPhoneArt(months)).toBe(true);
    expect(hasPhoneArt([months[0]!])).toBe(false);
  });

  it('an artist kept without a picture gets the cover of one of their songs', () => {
    const months = [month('2026-11', [track('aaaaaaaaaaa', 'One', 'https://x/a')], [{ ...name('Nsqk', ''), art: null }])];
    expect(hasPhoneArt(months)).toBe(true);
    expect(withShowableArt(months, [])[0]!.artists[0]!.art).toBe('https://x/a');
  });
});
