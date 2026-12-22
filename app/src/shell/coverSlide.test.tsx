// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { useCoverSlide } from './coverSlide';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the cover row', () => {
  it('keeps the outgoing sleeve and knows which way the queue went', () => {
    let seen!: ReturnType<typeof useCoverSlide>;
    function Probe({ url, index }: { url: string; index: number }) {
      seen = useCoverSlide(url, index);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe url="a" index={1} />));
    expect(seen.prev).toBeNull();
    act(() => root.render(<Probe url="b" index={2} />));
    expect([seen.prev, seen.dir]).toEqual(['a', 1]);
    act(() => root.render(<Probe url="a" index={1} />));
    expect([seen.prev, seen.dir]).toEqual(['b', -1]);
    act(() => seen.done());
    expect(seen.prev).toBeNull();
    act(() => root.unmount());
  });
});
