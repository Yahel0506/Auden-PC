import { describe, expect, it } from 'vitest';
import { localTarget } from './LocalRedirect';

describe('localTarget', () => {
  it('sends the old tabs to their sections', () => {
    expect(localTarget(null, null)).toBe('/downloads');
    expect(localTarget('songs', null)).toBe('/downloads');
    expect(localTarget('artists', null)).toBe('/library/artists');
    expect(localTarget('folders', 'Music/Rock')).toBe('/library/folders?group=Music%2FRock');
    expect(localTarget('playlists', null)).toBe('/library/playlists');
    expect(localTarget('nonsense', null)).toBe('/downloads');
  });
});
