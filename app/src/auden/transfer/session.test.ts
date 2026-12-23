// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDeps, offerOf, unit } from './fakes';
import { unitId } from './model';
import { readResume } from './resume';
import { setTransferDeps, useTransfer } from './session';

beforeEach(() => {
  localStorage.clear();
  useTransfer.getState().reset();
});
afterEach(() => setTransferDeps(null));

async function toConfirm(deps: ReturnType<typeof fakeDeps>, source: 'ytmusic' | 'spotify', target: 'device' | 'ytmusic', ids: string[]) {
  setTransferDeps(deps);
  const s = useTransfer.getState();
  s.setRoute(source, target);
  await useTransfer.getState().open();
  for (const id of ids) useTransfer.getState().toggle(id);
  useTransfer.getState().review();
}

describe('what is written, and when', () => {
  it('writes nothing to the account until confirmed, and asks with the counts first', async () => {
    const deps = fakeDeps();
    await toConfirm(deps, 'spotify', 'ytmusic', [unitId('likes', 'liked'), unitId('playlist', 'p1'), unitId('playlist', 'p2')]);
    const s = useTransfer.getState();
    expect(s.phase).toBe('confirming');
    expect(s.summary).toMatchObject({ target: 'ytmusic', writesAccount: true, likes: true, playlists: 2, total: 3 });
    expect(deps.createAccountPlaylist).not.toHaveBeenCalled();
    expect(deps.likeInAccount).not.toHaveBeenCalled();
    await useTransfer.getState().confirm();
    expect(useTransfer.getState().phase).toBe('done');
    expect(deps.createAccountPlaylist).toHaveBeenCalledTimes(2);
    expect(deps.likeInAccount).toHaveBeenCalledTimes(2);
  });

  it('confirm does nothing from the chooser: no confirmation step, no write', async () => {
    const deps = fakeDeps();
    setTransferDeps(deps);
    useTransfer.getState().setRoute('spotify', 'ytmusic');
    await useTransfer.getState().open();
    useTransfer.getState().toggle(unitId('playlist', 'p1'));
    await useTransfer.getState().confirm();
    expect(useTransfer.getState().phase).toBe('choosing');
    expect(deps.createAccountPlaylist).not.toHaveBeenCalled();
  });

  it('needs something ticked to go to the confirmation', async () => {
    await toConfirm(fakeDeps(), 'ytmusic', 'device', []);
    expect(useTransfer.getState().phase).toBe('choosing');
  });

  it('does not offer a route the readers cannot do (YouTube Music to itself)', () => {
    useTransfer.getState().setRoute('ytmusic', 'ytmusic');
    expect(useTransfer.getState().target).toBeNull();
  });

  it('shows an unreadable source as failed, not as an empty chooser', async () => {
    setTransferDeps(fakeDeps({ readOffer: vi.fn(async () => offerOf({ likes: false, playlists: [], albums: [], unreadable: new Set(['playlist', 'album']) })) }));
    useTransfer.getState().setRoute('ytmusic', 'device');
    await useTransfer.getState().open();
    expect(useTransfer.getState().phase).toBe('failed');
  });
});

describe('stopping and resuming', () => {
  it('a stop keeps what was done, and the resume asks again and skips it', async () => {
    let calls = 0;
    const deps = fakeDeps();
    vi.mocked(deps.saveYouTubeCopy).mockImplementation(async (_id: string, title: string) => {
      if (++calls === 2) useTransfer.getState().cancel();
      return { playlistId: `c-${title}`, created: true, added: 1, removed: 0, name: title, unmatched: 0 };
    });
    await toConfirm(deps, 'ytmusic', 'device', [unitId('playlist', 'p1'), unitId('playlist', 'p2'), unitId('album', 'MPREb_a')]);
    await useTransfer.getState().confirm();
    expect(useTransfer.getState().phase).toBe('idle');
    const saved = readResume();
    expect(saved?.done).toEqual([unitId('playlist', 'p1'), unitId('playlist', 'p2')].slice(0, saved?.done.length));
    expect(saved!.done.length).toBeGreaterThanOrEqual(1);
    expect(saved!.units).toHaveLength(3);

    vi.mocked(deps.saveYouTubeCopy).mockClear();
    useTransfer.getState().reset();
    expect(useTransfer.getState().resumable).not.toBeNull();
    useTransfer.getState().resume();
    expect(useTransfer.getState().phase).toBe('confirming');
    expect(useTransfer.getState().summary!.total).toBe(3 - saved!.done.length);
    await useTransfer.getState().confirm();
    expect(useTransfer.getState().phase).toBe('done');
    expect(deps.saveYouTubeCopy).toHaveBeenCalledTimes(3 - saved!.done.length);
    expect(readResume()).toBeNull();
  });

  it('a resumed account write asks again before writing', async () => {
    const deps = fakeDeps();
    setTransferDeps(deps);
    localStorage.setItem('auden:transfer:resume', JSON.stringify({ source: 'spotify', target: 'ytmusic', units: [unit('playlist', 'p1'), unit('playlist', 'p2')], done: [unitId('playlist', 'p1')] }));
    useTransfer.getState().reset();
    useTransfer.getState().resume();
    expect(useTransfer.getState().phase).toBe('confirming');
    expect(deps.createAccountPlaylist).not.toHaveBeenCalled();
  });

  it('discarding forgets it', () => {
    localStorage.setItem('auden:transfer:resume', JSON.stringify({ source: 'spotify', target: 'device', units: [unit('playlist', 'p1')], done: [] }));
    useTransfer.getState().reset();
    expect(useTransfer.getState().resumable).not.toBeNull();
    useTransfer.getState().discardResume();
    expect(useTransfer.getState().resumable).toBeNull();
    expect(readResume()).toBeNull();
  });

  it('picked files are listed ticked and go to this computer only', async () => {
    const deps = fakeDeps();
    setTransferDeps(deps);
    useTransfer.getState().openFiles([new File(['x'], 'mix.m3u8')]);
    expect(useTransfer.getState().target).toBe('device');
    useTransfer.getState().review();
    await useTransfer.getState().confirm();
    expect(deps.importFile).toHaveBeenCalledTimes(1);
    expect(readResume()).toBeNull();
  });
});
