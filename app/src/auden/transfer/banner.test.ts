// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { useJobs } from '../jobs/jobs';
import { showTransferOnBanner } from './banner';
import { fakeDeps } from './fakes';
import { unitId } from './model';
import { setTransferDeps, useTransfer } from './session';

afterEach(() => setTransferDeps(null));

it('is one line on the banner only while the page is left', async () => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  setTransferDeps(fakeDeps({ saveSpotifyCopy: vi.fn(async (_i: string, name: string) => (await held, { playlistId: 'x', created: true, added: 1, removed: 0, name, unmatched: 0 })) }));
  showTransferOnBanner(false);
  const t = useTransfer.getState();
  t.setRoute('spotify', 'device');
  await t.open();
  t.toggle(unitId('playlist', 'p1'));
  t.toggle(unitId('playlist', 'p2'));
  t.review();
  const run = t.confirm();
  await new Promise((r) => setTimeout(r));
  expect(useJobs.getState().jobs).toEqual([]);
  showTransferOnBanner(true);
  expect(useJobs.getState().jobs).toMatchObject([{ id: 'transfer', done: 1, total: 2, finished: false }]);
  release();
  await run;
  expect(useJobs.getState().jobs).toMatchObject([{ id: 'transfer', finished: true }]);
  showTransferOnBanner(false);
  expect(useJobs.getState().jobs).toEqual([]);
});
