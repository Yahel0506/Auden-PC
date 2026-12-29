// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ReplayChip, ReplayYearBanner, replaySeasonOn, replaySeasonYear } from './HomeReplay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('replaySeasonOn', () => {
  beforeEach(() => localStorage.clear());

  it('is on from 1 to 31 December and off the rest of the year', () => {
    expect(replaySeasonOn(new Date(2026, 11, 1, 9), '')).toBe(true);
    expect(replaySeasonOn(new Date(2026, 11, 31, 23), '')).toBe(true);
    expect(replaySeasonOn(new Date(2026, 10, 30, 12), '')).toBe(false);
    expect(replaySeasonOn(new Date(2027, 0, 1, 0, 30), '')).toBe(false);
  });

  it('can be forced with ?replay=season or the localStorage key', () => {
    const june = new Date(2026, 5, 10, 12);
    expect(replaySeasonOn(june, '?replay=season')).toBe(true);
    expect(replaySeasonOn(june, '?replay=other')).toBe(false);
    localStorage.setItem('auden:replay-season', 'on');
    expect(replaySeasonOn(june, '')).toBe(true);
  });

  it('names the year that is ending in the banner', () => {
    expect(replaySeasonYear(new Date(2026, 11, 20))).toBe(2026);
    expect(replaySeasonYear(new Date(2026, 5, 20))).toBe(2026);
  });
});

describe('Home Replay entry points', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const render = (node: ReactNode) =>
    act(() => {
      root.render(<MemoryRouter>{node}</MemoryRouter>);
    });

  it('the season banner shows the year in large type and opens the year story', () => {
    render(<ReplayYearBanner year={2026} />);
    const link = host.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/replay/year');
    expect(link?.textContent).toContain('2026');
    expect(link?.textContent).toContain('REWIND');
    expect(link?.getAttribute('aria-label')).toBe('Auden Stats 2026');
  });

  it('outside the season the header chip opens the Replay page', () => {
    render(<ReplayChip />);
    const link = host.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/replay');
    expect(link?.textContent).toBe('Auden Stats');
  });
});
