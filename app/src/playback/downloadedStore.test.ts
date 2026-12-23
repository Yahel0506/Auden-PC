import { describe, expect, it } from 'vitest';
import { localDownloadUrlForPath } from './downloadedStore';

describe('localDownloadUrlForPath', () => {
  it('gives two albums that both hold "01 - Intro.flac" different URLs that decode to their own file', () => {
    const a = '/home/me/Music/BitChord/songs/Artist/Album A/01 - Intro.flac';
    const b = '/home/me/Music/BitChord/songs/Artist/Album B/01 - Intro.flac';
    expect(localDownloadUrlForPath(a)).not.toBe(localDownloadUrlForPath(b));
    for (const path of [a, b]) {
      const url = new URL(localDownloadUrlForPath(path));
      expect(decodeURIComponent(url.pathname.replace(/^\/+/, ''))).toBe(path);
    }
  });

  it('carries a flat record\'s full path too, which the main process resolves as before', () => {
    expect(localDownloadUrlForPath('C:\\Music\\BitChord\\songs\\Old Song.flac')).toBe(
      'bitchord-local://track/C%3A%5CMusic%5CBitChord%5Csongs%5COld%20Song.flac',
    );
  });
});
