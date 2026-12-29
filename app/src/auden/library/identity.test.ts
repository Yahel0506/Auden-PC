import { describe, expect, it } from 'vitest';
import { type IdentitySong, normalizeKey, parseDurationText, sameSong } from './identity';

const song = (over: Partial<IdentitySong> = {}): IdentitySong => ({
  videoId: null,
  localUri: null,
  title: 'Song',
  artist: 'Artist',
  durationSec: null,
  ...over,
});

describe('normalizeKey', () => {
  it('lowercases, strips accents, bracketed credits and punctuation', () => {
    expect(normalizeKey('Café Déjà Vu (Remastered 2011)')).toBe('cafe deja vu');
    expect(normalizeKey('Song [feat. X]')).toBe('song');
    expect(normalizeKey('  Hello,   World!  ')).toBe('hello world');
    expect(normalizeKey('...')).toBe('');
  });
});

describe('parseDurationText', () => {
  it('reads m:ss and h:mm:ss', () => {
    expect(parseDurationText('3:45')).toBe(225);
    expect(parseDurationText('1:02:03')).toBe(3723);
    expect(parseDurationText(' 3:45 ')).toBe(225);
  });

  it('returns null for blank, malformed or zero durations', () => {
    expect(parseDurationText(null)).toBeNull();
    expect(parseDurationText(undefined)).toBeNull();
    expect(parseDurationText('')).toBeNull();
    expect(parseDurationText('  ')).toBeNull();
    expect(parseDurationText('3:')).toBeNull();
    expect(parseDurationText('a:bc')).toBeNull();
    expect(parseDurationText('0:00')).toBeNull();
  });
});

describe('sameSong', () => {
  it('matches on an equal non-blank videoId', () => {
    expect(sameSong(song({ videoId: 'abc', title: 'X', artist: 'Y' }), song({ videoId: 'abc', title: 'Z', artist: 'W' }))).toBe(true);
  });

  it('does not match on a blank videoId', () => {
    expect(sameSong(song({ videoId: ' ', title: 'X', artist: 'Y' }), song({ videoId: ' ', title: 'Z', artist: 'W' }))).toBe(false);
  });

  it('matches on an equal localUri', () => {
    expect(sameSong(song({ localUri: 'content://1', title: 'X', artist: 'Y' }), song({ localUri: 'content://1', title: 'Z', artist: 'W' }))).toBe(true);
  });

  it('does not match on a null localUri', () => {
    expect(sameSong(song({ localUri: null, title: 'X', artist: 'Y' }), song({ localUri: null, title: 'Z', artist: 'W' }))).toBe(false);
  });

  it('matches on equal normalized titles with the same artist', () => {
    expect(sameSong(song({ title: 'Song (Remastered)' }), song({ title: 'song' }))).toBe(true);
  });

  it('rejects differing or empty normalized titles', () => {
    expect(sameSong(song({ title: 'Song' }), song({ title: 'Other' }))).toBe(false);
    expect(sameSong(song({ title: '!!!' }), song({ title: '!!!' }))).toBe(false);
  });

  it('requires a credit in common, a whole name and not a part of one', () => {
    expect(sameSong(song({ artist: 'Artist' }), song({ artist: 'artist' }))).toBe(true);
    expect(sameSong(song({ artist: 'Artist' }), song({ artist: 'Artist feat. Guest' }))).toBe(true);
    expect(sameSong(song({ artist: 'Ed' }), song({ artist: 'Ed Sheeran' }))).toBe(false);
    expect(sameSong(song({ artist: 'The Weeknd' }), song({ artist: 'Weeknd' }))).toBe(true);
    expect(sameSong(song({ artist: 'Guest', albumArtist: 'Artist' }), song({ artist: 'Artist' }))).toBe(true);
    expect(sameSong(song({ artist: 'Various Artists' }), song({ artist: 'Various Artists' }))).toBe(false);
    expect(sameSong(song({ artist: 'Artist' }), song({ artist: 'Someone Else' }))).toBe(false);
    expect(sameSong(song({ artist: '' }), song({ artist: '' }))).toBe(false);
    expect(sameSong(song({ artist: 'Artist' }), song({ artist: '  ' }))).toBe(false);
  });

  it('requires durations within 3 seconds when both are known', () => {
    expect(sameSong(song({ durationSec: 200 }), song({ durationSec: 203 }))).toBe(true);
    expect(sameSong(song({ durationSec: 200 }), song({ durationSec: 204 }))).toBe(false);
  });

  it('ignores durations when either is unknown', () => {
    expect(sameSong(song({ durationSec: 200 }), song({ durationSec: null }))).toBe(true);
    expect(sameSong(song({ durationSec: null }), song({ durationSec: 999 }))).toBe(true);
  });

  it('takes one song by the names that files, Spotify and YouTube give it', () => {
    for (const [a, b] of [
      ['Persiana Americana (Remasterizado 2007)', 'Persiana Americana - Remasterizado 2007'],
      ['Come Together (Remastered 2009)', 'Come Together'],
      ['Come Together - 2019 Mix', 'Come Together (2019 Mix)'],
      ['Tu Cárcel (En Vivo)', 'Tu Carcel - Live'],
      ['Under Pressure (con David Bowie)', 'Under Pressure (feat. David Bowie) - Remastered 2011'],
      ['River feat. Ed Sheeran', 'River'],
      ['Another Brick in the Wall (Pt. 2)', 'Another Brick in the Wall, Part II'],
      ['Rock & Roll', 'Rock and Roll'],
      ['Song - Single Version', 'Song'],
      ['(Intro)', 'Intro'],
    ] as const) expect(sameSong(song({ title: a }), song({ title: b })), `${a} / ${b}`).toBe(true);
  });

  it('keeps apart the takes, the remixes and the parts, however the lengths fall', () => {
    for (const [a, b] of [
      ['Song', 'Song (Live)'],
      ['Song', 'Song - En Vivo'],
      ['Song', 'Song - Acústica'],
      ['Song (Remix)', 'Song'],
      ['Song - Pop Mix', 'Song'],
      ['Song (Demo)', 'Song'],
      ["Love Story (Taylor's Version)", 'Love Story'],
      ['Song (Pt. 1)', 'Song (Pt. 2)'],
      ['Love - Hate', 'Love'],
      ['Song - Part 2', 'Song'],
    ] as const) expect(sameSong(song({ title: a, durationSec: 200 }), song({ title: b, durationSec: 200 })), `${a} / ${b}`).toBe(false);
  });

  it('never takes a take for another, both ways and whatever is known of their lengths and records', () => {
    const takes = ['Song', 'Song (Live)', 'Song - Acoustic', 'Song (Remix)', 'Song (Instrumental)', 'Song - Demo', 'Song (Sped Up)', 'Song (Radio Edit)', 'Song - Karaoke', 'Song (Someone Remix) [Extended]'];
    for (const lengths of [[null, null], [200, null], [200, 200], [200, 202], [200, 206], [200, 260]] as const)
      for (const albums of [[null, null], ['Album', null], ['Album', 'Album'], ['Album', 'Other']] as const)
        for (const a of takes)
          for (const b of takes) {
            if (a === b) continue;
            const [x, y] = [song({ title: a, durationSec: lengths[0], album: albums[0] }), song({ title: b, durationSec: lengths[1], album: albums[1] })];
            expect(sameSong(x, y), `${a} / ${b} / ${lengths} / ${albums}`).toBe(false);
          }
  });

  it('keeps a concert’s record from passing for the studio’s, unless the length is the very same', () => {
    const studio = (durationSec: number | null) => song({ album: 'Dynamo', durationSec });
    const live = (durationSec: number | null) => song({ album: 'Dynamo en vivo', durationSec });
    for (const [a, b] of [[studio(200), live(203)], [live(200), studio(202)], [studio(null), live(200)], [studio(200), song({ album: 'MTV Unplugged', durationSec: 240 })], [song({ durationSec: null }), live(null)]] as const) {
      expect(sameSong(a, b)).toBe(false);
      expect(sameSong(b, a)).toBe(false);
    }
    // A song on a studio record whose name only sounds like one ("Live Through This").
    expect(sameSong(studio(200), song({ album: 'Live Through This', durationSec: 200 }))).toBe(true);
  });

  it('hears a concert in the name of the record', () => {
    const studio = song({ album: 'Dynamo' });
    const live = song({ album: 'MTV Unplugged' });
    expect(sameSong(song({ title: 'Song (Live)', album: 'MTV Unplugged' }), live)).toBe(true);
    // With no lengths to go by.
    expect(sameSong(studio, live)).toBe(false);
  });

  it('gives a song more room on the same album', () => {
    expect(sameSong(song({ album: 'Clancy', durationSec: 200 }), song({ album: 'Clancy (Deluxe Edition)', durationSec: 208 }))).toBe(true);
    expect(sameSong(song({ album: 'Clancy', durationSec: 200 }), song({ album: 'Other', durationSec: 208 }))).toBe(false);
  });
});
