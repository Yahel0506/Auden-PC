// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { MAX_PINNED, pinnedFirst, usePins } from './pins';

describe('pinned playlists', () => {
  it('keeps six, pushes none out, and lists them first in pin order', () => {
    for (let i = 0; i < MAX_PINNED; i++) expect(usePins.getState().toggle(`p${i}`)).toBe(true);
    expect(usePins.getState().toggle('extra')).toBe(false);
    expect(usePins.getState().toggle('p0')).toBe(true);
    expect(pinnedFirst(['a', 'p2', 'b', 'p1'], (x) => x, usePins.getState().pinned)).toEqual(['p1', 'p2', 'a', 'b']);
  });

  it('takes one out, and never puts one in', () => {
    usePins.setState({ pinned: ['a', 'b'] });
    usePins.getState().unpin('a');
    usePins.getState().unpin('c');
    expect(usePins.getState().pinned).toEqual(['b']);
  });
});
