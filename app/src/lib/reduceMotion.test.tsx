// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { prefersReducedMotion, reducedMotionMedia, setReduceAnimation, useReducedMotion } from './reduceMotion';

afterEach(() => setReduceAnimation(false));

function Probe() {
  return <i data-reduced={String(useReducedMotion())} />;
}

describe('reduce animation', () => {
  it('sets the root attribute and answers like prefers-reduced-motion everywhere', () => {
    expect(prefersReducedMotion()).toBe(false);
    setReduceAnimation(true);
    expect(document.documentElement.hasAttribute('data-reduce-animation')).toBe(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(reducedMotionMedia.matches).toBe(true);
    expect(localStorage.getItem('auden:reduce-animation')).toBe('1');
    setReduceAnimation(false);
    expect(document.documentElement.hasAttribute('data-reduce-animation')).toBe(false);
    expect(reducedMotionMedia.matches).toBe(false);
  });

  it('re-renders hooks and notifies change listeners when switched', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    expect(host.firstElementChild!.getAttribute('data-reduced')).toBe('false');
    const onChange = vi.fn();
    reducedMotionMedia.addEventListener('change', onChange);
    act(() => setReduceAnimation(true));
    expect(host.firstElementChild!.getAttribute('data-reduced')).toBe('true');
    expect(onChange).toHaveBeenCalled();
    reducedMotionMedia.removeEventListener('change', onChange);
    onChange.mockClear();
    act(() => setReduceAnimation(false));
    expect(onChange).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});
