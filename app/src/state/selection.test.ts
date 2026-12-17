import { beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import { useSelection } from './selection';

const track = (videoId: string): Track => ({
  videoId,
  title: `Song ${videoId}`,
  artists: [],
  album: null,
  durationSec: 180,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
});

const ids = (tracks: Track[]) => tracks.map((t) => t.videoId);

describe('useSelection', () => {
  beforeEach(() => useSelection.getState().exit());

  it('starts closed and empty', () => {
    const s = useSelection.getState();
    expect(s.selecting).toBe(false);
    expect(s.count).toBe(0);
  });

  it('enter opens the selection, picking the track it was started from', () => {
    useSelection.getState().enter(track('a'));
    const s = useSelection.getState();
    expect(s.selecting).toBe(true);
    expect(s.count).toBe(1);
    expect(s.picked.has('a')).toBe(true);
  });

  it('enter without a track opens an empty selection', () => {
    useSelection.getState().enter();
    expect(useSelection.getState().selecting).toBe(true);
    expect(useSelection.getState().count).toBe(0);
  });

  it('toggle picks and unpicks, and keeps the track whole', () => {
    const a = track('a');
    useSelection.getState().toggle(a);
    expect(useSelection.getState().picked.get('a')).toBe(a);
    expect(useSelection.getState().selecting).toBe(true);
    useSelection.getState().toggle(a);
    expect(useSelection.getState().count).toBe(0);
  });

  it('selectAll adds every track and does not duplicate picks', () => {
    const s = useSelection.getState();
    s.toggle(track('b'));
    s.selectAll([track('a'), track('b'), track('c')]);
    expect(useSelection.getState().count).toBe(3);
  });

  it('deselect removes only the given tracks and stays open', () => {
    const s = useSelection.getState();
    s.selectAll([track('a'), track('b'), track('c')]);
    s.deselect([track('b')]);
    expect(ids([...useSelection.getState().picked.values()])).toEqual(['a', 'c']);
    expect(useSelection.getState().selecting).toBe(true);
  });

  it('clear unpicks everything but stays open', () => {
    const s = useSelection.getState();
    s.selectAll([track('a'), track('b')]);
    s.clear();
    expect(useSelection.getState().count).toBe(0);
    expect(useSelection.getState().selecting).toBe(true);
  });

  it('exit leaves selection mode and unpicks everything', () => {
    const s = useSelection.getState();
    s.selectAll([track('a')]);
    s.offer([track('a')]);
    s.exit();
    const after = useSelection.getState();
    expect(after.selecting).toBe(false);
    expect(after.count).toBe(0);
    expect(after.listTracks).toEqual([]);
  });

  it('ordered puts the picks back in the list order', () => {
    const s = useSelection.getState();
    s.toggle(track('c'));
    s.toggle(track('a'));
    expect(ids(useSelection.getState().ordered([track('a'), track('b'), track('c')]))).toEqual(['a', 'c']);
  });

  it('ordered keeps picks no longer on the list after the rest, in pick order', () => {
    const s = useSelection.getState();
    s.toggle(track('x'));
    s.toggle(track('b'));
    s.toggle(track('y'));
    expect(ids(useSelection.getState().ordered([track('a'), track('b')]))).toEqual(['b', 'x', 'y']);
  });

  it('ordered does not repeat a song the list shows twice', () => {
    useSelection.getState().toggle(track('a'));
    expect(ids(useSelection.getState().ordered([track('a'), track('a')]))).toEqual(['a']);
  });

  it('keeps the last toggled song as the anchor for shift-click ranges', () => {
    const s = useSelection.getState();
    s.toggle(track('a'));
    s.toggle(track('d'));
    expect(useSelection.getState().anchor).toBe('d');
  });

  it('stores and clears the page context', () => {
    const removeFromPlaylist = () => {};
    useSelection.getState().setContext({ removeFromPlaylist });
    expect(useSelection.getState().selectionContext?.removeFromPlaylist).toBe(removeFromPlaylist);
    useSelection.getState().setContext(null);
    expect(useSelection.getState().selectionContext).toBeNull();
  });
});
