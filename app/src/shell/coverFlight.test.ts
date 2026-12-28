// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { bow, coverBy } from './coverFlight';
import { Entrance, entranceFrames } from './pageEntrance';

afterEach(() => void (document.body.innerHTML = ''));

describe('a cover on its way', () => {
  it('leaves the straight way at the start and is back on it well before the end', () => {
    expect(bow(0)).toBe(0);
    expect(bow(1 / 3)).toBeCloseTo(1, 1);
    expect(bow(0.85)).toBeLessThan(0.14);
    expect(bow(1)).toBe(0);
  });
  it('is the one of the card its link belongs to', () => {
    document.body.innerHTML = '<ul><li><div data-cover="a"><canvas data-cover="in"></canvas></div><p><a href="/album/1">One</a></p></li><li><div data-cover="b"></div><a href="/album/2">Two</a></li></ul><a id="lone" href="/album/3">x</a>';
    const [one, two, lone] = [...document.querySelectorAll('a')];
    expect(coverBy(one!)?.dataset.cover).toBe('a');
    expect(coverBy(two!)?.dataset.cover).toBe('b');
    // Two covers in reach and no telling which: it opens as any page does.
    expect(coverBy(lone!)).toBeNull();
  });
});

describe('a page coming in', () => {
  it('takes its elements one after another, and no more than so many turns', () => {
    const entrance = new Entrance();
    expect(entrance.turn('head', 0)).toBe(0);
    expect(entrance.turn('head', 0)).toBe(18);
    for (let i = 0; i < 30; i++) entrance.turn('tracks', 0);
    expect(entrance.turn('tracks', 0)).toBe(13 * 18);
  });
  it('brings in what loads later as a wave of its own, and a row only scrolled to not at all', () => {
    const entrance = new Entrance();
    entrance.turn('tracks', 0);
    expect(entrance.turn('tracks', 4000)).toBeNull();
    expect(entrance.turn('signature', 4000)).toBe(0);
  });
  it('slides up without passing its place', () => {
    const { frames, duration } = entranceFrames({ rise: 24, stiffness: 180 });
    expect(frames[0]).toMatchObject({ opacity: 0, translate: '0 24.00px' });
    expect(frames.at(-1)).toMatchObject({ opacity: 1, translate: '0 0.00px' });
    expect(duration).toBeLessThan(700);
  });
});
