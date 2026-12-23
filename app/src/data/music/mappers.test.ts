import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { YTMusic } from 'youtubei.js';
import { firstBrowseArtwork, mapAlbum, mapArtist, mapCategories, mapHome, mapPlaylist, mapSearch, mapSearchFiltered, mapShelves, mapSuggestions } from './mappers';
import { SEARCH_FILTER_PARAMS } from './searchFilter';
import type { BrowsePage } from './types';

// Real responses captured by scripts/capture-fixtures.mjs (prompt §0:
// parsers are tested against what YouTube actually sends). YouTube.js parses
// them exactly as it would a live response.

const fixture = (name: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../fixtures/innertube/${name}.json`, import.meta.url)), 'utf8'));
const response = (name: string) => ({ success: true, status_code: 200, data: fixture(name) }) as never;
const actions = { session: { context: { client: {} } } } as never;

describe('home', () => {
  it('maps every carousel into a titled shelf with items', () => {
    const shelves = mapHome(new YTMusic.HomeFeed(response('browse-home'), actions));
    expect(shelves.length).toBeGreaterThan(1);
    for (const shelf of shelves) {
      expect(shelf.title).not.toBe('');
      expect(shelf.items.length).toBeGreaterThan(0);
      for (const item of shelf.items) {
        expect(item.id).not.toBe('');
        expect(item.title).not.toBe('');
        expect(item.thumbnail).toMatch(/^https:/);
      }
    }
    // This capture (signed out) holds playlist and album carousels only.
    expect(shelves.every((s) => s.layout === 'square' || s.layout === 'video')).toBe(true);
  });
});

describe('explore', () => {
  it('lays out a list of songs as a tracks shelf', () => {
    const explore = new YTMusic.Explore(response('browse-explore'));
    const trending = mapShelves(explore.sections).find((s) => s.items[0]?.kind === 'video' && s.layout === 'tracks');
    expect(trending?.items.length).toBeGreaterThan(0);
  });

  it('maps new releases as albums and new videos as wide', () => {
    const explore = new YTMusic.Explore(response('browse-explore'));
    const shelves = mapShelves(explore.sections);
    const albums = shelves.find((s) => s.items[0]?.kind === 'album');
    expect(albums?.layout).toBe('square');
    expect(albums?.seeAll?.browseId).toMatch(/^FEmusic_/);
    expect(shelves.some((s) => s.layout === 'video')).toBe(true);
  });
});

describe('album', () => {
  const album = mapAlbum('MPREb_test', new YTMusic.Album(response('browse-album')));

  it('reads the header', () => {
    expect(album.title).not.toBe('');
    expect(album.subtitle).toMatch(/•/);
    expect(album.meta).toMatch(/songs?|minutes?/i);
    expect(album.thumbnail).toMatch(/^https:/);
    expect(album.artists.length).toBeGreaterThan(0);
    expect(album.artists[0]!.id).toMatch(/^UC/);
    expect(album.playlistId).toMatch(/^OLAK/);
    expect(album.description).toContain('https://en.wikipedia.org/wiki/OK_Computer');
    expect(album.description).not.toContain('OK_Comp...');
  });

  it('does not take the word that joins two artists for a third one', () => {
    const header = { title: { text: 'La Limonada' }, strapline_text_one: { runs: [{ text: 'Bacilos' }, { text: ' y ' }, { text: 'Jósean Log' }] } };
    const joined = mapAlbum('MPREb_y', { header, contents: [], sections: [], url: null } as unknown as Parameters<typeof mapAlbum>[1]);
    expect(joined.artists.map((a) => a.name)).toEqual(['Bacilos', 'Jósean Log']);
  });

  it('reads numbered tracks with durations', () => {
    expect(album.tracks.length).toBeGreaterThan(3);
    album.tracks.forEach((track, i) => {
      expect(track.videoId).toMatch(/^[\w-]{11}$/);
      expect(track.title).not.toBe('');
      expect(track.index).toBe(i + 1);
      expect(track.durationSec).toBeGreaterThan(0);
    });
  });
});

describe('playlist', () => {
  it('reads the header and tracks with artists and artwork', () => {
    const page = new YTMusic.Playlist(response('browse-playlist'), actions);
    const playlist = mapPlaylist('VLtest', page);
    expect(playlist.title).not.toBe('');
    expect(playlist.thumbnail).toMatch(/^https:/);
    expect(playlist.tracks.length).toBeGreaterThan(3);
    const track = playlist.tracks[0]!;
    expect(track.artists.length).toBeGreaterThan(0);
    expect(track.thumbnail).toMatch(/^https:/);
    expect(track.durationSec).toBeGreaterThan(0);
  });
});

describe('artist', () => {
  it('reads the hero, top songs and shelves', () => {
    const artist = mapArtist('UCtest', new YTMusic.Artist(response('browse-artist'), actions));
    expect(artist.name).not.toBe('');
    expect(artist.heroImage).toMatch(/^https:/);
    expect(artist.topSongs.length).toBeGreaterThan(0);
    expect(artist.shelves.some((s) => s.items[0]?.kind === 'album')).toBe(true);
    expect(artist.shelves.some((s) => s.layout === 'circle')).toBe(true);
    expect(artist.description).toContain('https://en.wikipedia.org/wiki/Radiohead');
    expect(artist.description).toContain('http://creativecommons.org/licenses/by-sa/3.0/legalcode');
  });
});

describe('search', () => {
  it('groups results by kind behind a top result', () => {
    const results = mapSearch(new YTMusic.Search(response('search-all'), actions, { is_filtered: false } as never));
    expect(results.top.length).toBeGreaterThan(1);
    expect(results.top[0]!.title).not.toBe('');
    expect(results.songs.length).toBeGreaterThan(0);
    expect(results.albums.length + results.playlists.length).toBeGreaterThan(0);
    const ids = [...results.songs, ...results.albums, ...results.artists, ...results.playlists, ...results.videos].map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('filtered search', () => {
  it('asks with the phone\'s SearchFilter params', () => {
    expect(SEARCH_FILTER_PARAMS).toEqual({
      songs: 'EgWKAQIIAWoKEAkQChAFEAMQBA==',
      videos: 'EgWKAQIQAWoKEAkQChAFEAMQBA==',
      albums: 'EgWKAQIYAWoKEAkQChAFEAMQBA==',
      artists: 'EgWKAQIgAWoKEAkQChAFEAMQBA==',
      playlists: 'EgWKAQIoAWoKEAkQChAFEAMQBA==',
    });
  });
  it('keeps one kind of a page, and reads a continuation\'s single shelf the same way', () => {
    const page = new YTMusic.Search(response('search-all'), actions, { is_filtered: false } as never);
    const songs = mapSearchFiltered(page, 'songs');
    expect(songs.length).toBeGreaterThan(0);
    expect(songs.every((i) => i.kind === 'song')).toBe(true);
    const shelf = (page.contents as unknown as { type: string; contents?: unknown[] }[]).find((c) => (c.contents?.length ?? 0) > 0);
    expect(shelf).toBeDefined();
    const kinds = (['songs', 'videos', 'albums', 'artists', 'playlists'] as const).map((k) => mapSearchFiltered({ contents: shelf }, k).length);
    expect(kinds.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('suggestions', () => {
  it('splits completions into typed and remaining parts', async () => {
    // As YouTube.js's getSearchSuggestions reads them.
    const { Parser, YTNodes } = await import('youtubei.js');
    const parsed = Parser.parseResponse(fixture('search-suggestions'));
    const suggestions = mapSuggestions(parsed.contents_memo!.getType(YTNodes.SearchSuggestionsSection));
    expect(suggestions.queries.length).toBeGreaterThan(0);
    for (const q of suggestions.queries) expect(q.parts.map((p) => p.text).join('')).toBe(q.text);
  });

  it('keeps the words in order when the typed ones are not at the start', () => {
    const runs = [{ text: 'numeros ' }, { text: 'de', bold: true }, { text: ' la ' }, { text: 'cancion', bold: true }];
    const node = { type: 'SearchSuggestion', suggestion: { text: 'numeros de la cancion', runs } };
    const [query] = mapSuggestions([{ contents: [node] }]).queries;
    expect(query!.parts.map((p) => p.text).join('')).toBe('numeros de la cancion');
    expect(query!.parts.map((p) => p.typed)).toEqual([false, true, false, true]);
  });
});

describe('categories', () => {
  it('reads tile titles, colours and links from the raw moods page', () => {
    const groups = mapCategories(fixture('browse-moods-and-genres'));
    expect(groups.map((g) => g.title)).toEqual(expect.arrayContaining(['Genres']));
    const tile = groups[0]!.categories[0]!;
    expect(tile.title).not.toBe('');
    expect(tile.color).toMatch(/^rgb\(/);
    expect(tile.link.browseId).toBe('FEmusic_moods_and_genres_category');
  });

  it('borrows the tile cover from the first artwork on the page the tile opens', () => {
    const page = {
      title: 'Chill',
      shelves: [
        {
          title: 'Playlists',
          strapline: null,
          layout: 'square',
          items: [
            { thumbnail: null, wide: false },
            { thumbnail: 'https://img/shelf-cover.jpg', wide: false },
          ],
          seeAll: null,
        },
      ],
      grid: [{ thumbnail: 'https://img/grid-cover.jpg', wide: true }],
      tracks: [{ thumbnail: 'https://img/track-cover.jpg' }],
    } as unknown as BrowsePage;
    expect(firstBrowseArtwork(page)).toEqual({ thumbnail: 'https://img/shelf-cover.jpg', wide: false });
    expect(firstBrowseArtwork({ ...page, shelves: [] })).toEqual({ thumbnail: 'https://img/grid-cover.jpg', wide: true });
    expect(firstBrowseArtwork({ ...page, shelves: [], grid: [] })).toEqual({ thumbnail: 'https://img/track-cover.jpg', wide: false });
    expect(firstBrowseArtwork({ title: '', shelves: [], grid: [], tracks: [] })).toBeNull();
  });
});
