// @vitest-environment happy-dom
import { beforeEach, expect, it } from 'vitest';
import { followArtists, followedArtists, unfollowArtist } from './followedArtists';

const artist = (id: string, originId = id, name = id) => ({ id, name, thumb: null, originService: 'SPOTIFY', originId, addedAt: 1 });
beforeEach(() => localStorage.clear());

it('follows each artist once, and takes the page of one kept by its Spotify id', () => {
  expect(followArtists([artist('UC1', 's1'), artist('spotify:artist:s2', 's2')])).toBe(2);
  expect(followArtists([artist('UC1', 's1'), artist('spotify:artist:s2', 's2')])).toBe(0);
  expect(followArtists([artist('UC2', 's2')])).toBe(0);
  expect(followedArtists().map((a) => a.id)).toEqual(['UC1', 'UC2']);
  unfollowArtist('UC1');
  expect(followedArtists().map((a) => a.id)).toEqual(['UC2']);
});

it('keeps the same list between reads', () => {
  followArtists([artist('UC1')]);
  expect(followedArtists()).toBe(followedArtists());
});
