// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SortRows, sortList, type ListSort } from './SortMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const rows = () => Array.from(host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
const render = (sort: ListSort, onChange = vi.fn(), track = false) => {
  act(() => root.render(<SortRows sort={sort} onChange={onChange} onClose={() => {}} offerTrackNumber={track} />));
  return onChange;
};

describe('SortRows', () => {
  it('starts an unused row at A to Z / newest first', () => {
    const onChange = render('default');
    act(() => rows()[1]!.click());
    expect(onChange).toHaveBeenLastCalledWith('title-asc');
    act(() => rows()[2]!.click());
    expect(onChange).toHaveBeenLastCalledWith('added-desc');
  });
  it('flips the direction of the row in use', () => {
    const onChange = render('title-asc');
    act(() => rows()[1]!.click());
    expect(onChange).toHaveBeenLastCalledWith('title-desc');
    render('added-desc', onChange);
    act(() => rows()[2]!.click());
    expect(onChange).toHaveBeenLastCalledWith('added-asc');
  });
  it('goes back to the default order and offers the track number only when asked', () => {
    const onChange = render('title-desc');
    act(() => rows()[0]!.click());
    expect(onChange).toHaveBeenLastCalledWith('default');
    expect(rows()).toHaveLength(3);
    render('default', onChange, true);
    expect(rows()).toHaveLength(4);
    act(() => rows()[1]!.click());
    expect(onChange).toHaveBeenLastCalledWith('track');
  });
});

describe('sortList', () => {
  const items = [{ t: 'b', n: 2 }, { t: 'a', n: null }, { t: 'c', n: 1 }];
  const title = (i: { t: string }) => i.t;
  it('orders by title, newest added first and track number', () => {
    expect(sortList(items, 'title-asc', title).map(title)).toEqual(['a', 'b', 'c']);
    expect(sortList(items, 'title-desc', title).map(title)).toEqual(['c', 'b', 'a']);
    expect(sortList(items, 'added-desc', title).map(title)).toEqual(['c', 'a', 'b']);
    expect(sortList(items, 'track', title, (i) => i.n).map(title)).toEqual(['c', 'b', 'a']);
  });
});
