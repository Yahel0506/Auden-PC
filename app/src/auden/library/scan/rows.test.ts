import { describe, expect, it } from 'vitest';
import { newTrack } from '../../db/dao';
import type { ScanEntry } from './protocol';
import { formatDuration, fromPath, idFromEntry, rowFromEntry, titleFromFileName } from './rows';

const entry = (over: Partial<ScanEntry> = {}): ScanEntry => ({
  relPath: 'Rock/Hits/01 Song.mp3',
  size: 1000,
  modifiedAt: 5,
  artKey: 'album:a|b',
  tags: { title: 'Song', artist: 'A & B', album: 'Hits', albumArtist: 'A', genre: 'Rock', year: 1999, trackNumber: 1, discNumber: 1, durationSec: 215.4 },
  ...over,
});

describe('rowFromEntry', () => {
  it('maps tags to the Room-named fields with an auden-file uri', () => {
    const row = rowFromEntry('r1', entry());
    expect(row).toMatchObject({
      localUri: 'auden-file://r1/Rock/Hits/01%20Song.mp3',
      path: 'Rock/Hits/01 Song.mp3',
      folder: 'Rock/Hits',
      title: 'Song',
      artist: 'A & B',
      genre: 'Rock',
      durationMs: 215400,
      durationText: '3:35',
      origin: 'LOCAL',
      videoId: null,
    });
  });
  it('goes by where the file is when its tags say nothing', () => {
    const row = rowFromEntry('r1', entry({ tags: null, relPath: 'x/Artist - Title [dQw4w9WgXcQ].m4a' }));
    expect(row).toMatchObject({ title: 'Title', artist: 'Artist', album: null });
    expect(idFromEntry(entry({ relPath: 'x/Artist - Title [dQw4w9WgXcQ].m4a' }))).toBe('dQw4w9WgXcQ');
    expect(rowFromEntry('r1', entry({ tags: null, relPath: 'x/Title.m4a' }))).toMatchObject({ title: 'Title', artist: 'Unknown Artist' });
    expect(fromPath('Música/Zoé/Reptilectric/CD 1/03 - Nada.flac')).toEqual({ title: 'Nada', artist: 'Zoé', album: 'Reptilectric' });
    expect(fromPath('Zoé/Reptilectric/1-03 Zoé - Nada.flac')).toEqual({ title: 'Nada', artist: 'Zoé', album: 'Reptilectric' });
    expect(fromPath('Zoé/Unplugged/Luna - En Vivo.flac').title).toBe('Luna - En Vivo');
    expect(fromPath('Ariana/Thank U/7 rings.flac').title).toBe('7 rings');
    expect(fromPath('Pumpkins/Mellon/1979.flac').title).toBe('1979');
  });
  it('keeps the cover a song has on YouTube Music', () => {
    const existing = newTrack({ id: 7, title: 'Old', artist: 'Old', videoId: 'dQw4w9WgXcQ', thumbnailUrl: 'https://x/y.jpg' });
    expect(rowFromEntry('r1', entry(), existing).thumbnailUrl).toBe('https://x/y.jpg');
  });
  it('keeps the id, when it was added, the YouTube id and the identification of a changed file', () => {
    const existing = newTrack({
      id: 7, title: 'Old', artist: 'Old', addedAt: 111, videoId: 'dQw4w9WgXcQ', identStatus: 'MATCHED', identSource: 'SEARCH', identifiedAt: 9, origin: 'DOWNLOAD',
    });
    const row = rowFromEntry('r1', entry(), existing);
    expect(row).toMatchObject({ id: 7, addedAt: 111, videoId: 'dQw4w9WgXcQ', identStatus: 'MATCHED', identSource: 'SEARCH', identifiedAt: 9, origin: 'DOWNLOAD', title: 'Song' });
  });
  it('formats durations and names', () => {
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(titleFromFileName('a/b/Name [dQw4w9WgXcQ].opus')).toBe('Name');
  });
});
