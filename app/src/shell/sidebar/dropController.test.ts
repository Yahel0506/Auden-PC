// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { DropController } from './dropController';

const rect = (top: number, left = 12, width = 200, height = 36) =>
  ({ top, left, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

function mount(rows: Array<{ top: number; current: boolean; label: string }>) {
  const bar = document.createElement('nav');
  const scroll = document.createElement('div');
  const fillRegion = document.createElement('div');
  const lensRegion = document.createElement('div');
  scroll.getBoundingClientRect = () => rect(100, 0, 224, 500);
  for (const r of rows) {
    const a = document.createElement('a');
    a.textContent = r.label;
    if (r.current) a.setAttribute('aria-current', 'page');
    a.getBoundingClientRect = () => rect(r.top);
    scroll.append(a);
  }
  bar.append(fillRegion, scroll, lensRegion);
  document.body.append(bar);
  return { bar, scroll, fillRegion, lensRegion, controller: new DropController({ bar, scroll, fillRegion, lensRegion }) };
}

let mounted: ReturnType<typeof mount> | null = null;
afterEach(() => {
  mounted?.controller.dispose();
  mounted?.bar.remove();
  mounted = null;
});

describe('DropController', () => {
  it('a page that two rows link to (a recent and its playlist) is selected on one row only: the first', () => {
    mounted = mount([
      { top: 140, current: true, label: 'Recents copy' },
      { top: 300, current: true, label: 'Playlists copy' },
    ]);
    const fill = mounted.fillRegion.querySelector<HTMLElement>('.sidebar-drop-fill')!;
    // Row 1 is 40 px into the list, plus the 8 px bleed: at rest the selection is the row itself, not a pill over it.
    expect(fill.style.transform).toMatch(/^translate3d\(12(\.00)?px,\s?48(\.00)?px/);
    expect([fill.style.width, fill.style.height]).toEqual(['200px', '36px']);
    expect(mounted.fillRegion.querySelectorAll('.sidebar-drop-fill')).toHaveLength(1);
  });

  it('shows nothing when the page is not one of the rows', () => {
    mounted = mount([{ top: 140, current: false, label: 'Only row' }]);
    const fill = mounted.fillRegion.querySelector<HTMLElement>('.sidebar-drop-fill')!;
    expect(fill.style.opacity).not.toBe('1');
  });
});
