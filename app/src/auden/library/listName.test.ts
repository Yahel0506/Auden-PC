import { describe, expect, it } from 'vitest';
import { findList, type KnownList } from './listName';

const LIKED: KnownList = { id: 'local:playlist:liked', title: 'Liked', sourceId: null };
const MINE: KnownList = { id: 'local:playlist:77', title: 'Mine', sourceId: null };
const SAVED: KnownList = { id: 'local:playlist:78', title: 'Saved', sourceId: 'PLabc' };
const ALBUM: KnownList = { id: 'local:playlist:79', title: 'Album', sourceId: 'MPREb_x' };
const SPOTIFY: KnownList = { id: 'local:playlist:80', title: 'From Spotify', sourceId: 'spotify:playlist:37i' };
const lists = [LIKED, MINE, SAVED, ALBUM, SPOTIFY];
const named = (id?: string, src?: string) => findList(lists, { id, src })?.title ?? null;

describe('the list a page names', () => {
  it('takes either app’s id for it', () => {
    expect(named('local:playlist:77')).toBe('Mine');
    expect(named('local:playlist:sp_local_77')).toBe('Mine');
    expect(named('local:playlist:liked')).toBe('Liked');
    expect(named('local:offline:liked')).toBe('Liked');
  });

  it('then what it was saved from, and then the service’s own page', () => {
    expect(named('local:playlist:other', 'PLabc')).toBe('Saved');
    expect(named(undefined, 'VLPLabc')).toBe('Saved');
    expect(named('VLPLabc')).toBe('Saved');
    expect(named('MPREb_x')).toBe('Album');
    expect(named('spotify:37i')).toBe('From Spotify');
    expect(named('local:playlist:77', 'PLabc')).toBe('Mine');
  });

  it('is nobody’s when the library has no such list', () => {
    expect(named('local:playlist:sp_local_1')).toBeNull();
    expect(named('local:offline:downloads')).toBeNull();
    expect(named('VLPLother')).toBeNull();
    expect(named()).toBeNull();
    expect(named('VL')).toBeNull();
  });
});
