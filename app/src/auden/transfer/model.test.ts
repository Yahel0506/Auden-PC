import { describe, expect, it } from 'vitest';
import { fractionOf, support, targetsFor } from './model';

describe('what can go where', () => {
  it('YouTube Music to this computer: likes, playlists and albums, not artists', () => {
    expect(support('ytmusic', 'device', 'likes').ok).toBe(true);
    expect(support('ytmusic', 'device', 'playlist').ok).toBe(true);
    expect(support('ytmusic', 'device', 'album').ok).toBe(true);
    expect(support('ytmusic', 'device', 'artist')).toEqual({ ok: false, reason: 'transfer.no_artists_here' });
  });
  it('Spotify to this computer: likes and playlists; albums and artists have no reader', () => {
    expect(support('spotify', 'device', 'playlist').ok).toBe(true);
    expect(support('spotify', 'device', 'album')).toEqual({ ok: false, reason: 'transfer.no_spotify_albums' });
  });
  it('Spotify to the account: likes and playlists only', () => {
    expect(support('spotify', 'ytmusic', 'likes').ok).toBe(true);
    expect(support('spotify', 'ytmusic', 'album')).toEqual({ ok: false, reason: 'transfer.no_albums_write' });
    expect(support('spotify', 'ytmusic', 'artist')).toEqual({ ok: false, reason: 'transfer.no_artists_write' });
  });
  it('a service never goes to itself, and files only to this computer', () => {
    expect(targetsFor('ytmusic')).toEqual(['device']);
    expect(targetsFor('spotify')).toEqual(['device', 'ytmusic']);
    expect(targetsFor('files')).toEqual(['device']);
    expect(support('ytmusic', 'ytmusic', 'playlist').ok).toBe(false);
  });
});

describe('fractionOf', () => {
  it('counts units done plus a share of the one in hand, never full', () => {
    expect(fractionOf(1, 4, 0.5)).toBeCloseTo(0.375);
    expect(fractionOf(4, 4, 1)).toBe(0.99);
    expect(fractionOf(0, 0, 0)).toBe(0);
  });
});
