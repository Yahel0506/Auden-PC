// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { newTrack } from '@/auden/db/dao';
import { openAudenDb, closeAudenDb, type PlaylistRow, type StoredBucket } from '@/auden/db/schema';
import { followedArtists, setFollowedArtists } from '@/auden/library/followedArtists';
import { MAX_PINNED, usePins } from '@/auden/playlists/pins';
import { LIKED_PLAYLIST_ID } from '@/auden/playlists/store';
import { COLLECTIONS, LibrarySync, type Recs } from './sync';

/** A device: its own databases and settings, put in place while it acts. */
class Device {
  private idb = new IDBFactory();
  private settings = new Map<string, string>();
  readonly sync: LibrarySync;
  constructor(readonly id: string, private readonly clock: { now: number }, readonly firstAt = 1) {
    this.sync = new LibrarySync(id, () => clock.now);
  }
  async as<T>(job: () => Promise<T>): Promise<T> {
    await closeAudenDb();
    globalThis.indexedDB = this.idb;
    localStorage.clear();
    for (const [k, v] of this.settings) localStorage.setItem(k, v);
    setFollowedArtists(this.artists);
    usePins.setState({ pinned: this.pins });
    const out = await job();
    this.artists = followedArtists();
    this.pins = usePins.getState().pinned;
    this.settings = new Map(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)!]));
    return out;
  }
  private artists: ReturnType<typeof followedArtists> = [];
  pins: string[] = [];
  look(incoming: Recs = {}, plays = true, from = '') {
    return this.as(async () => (await this.sync.take(from, incoming, { plays, firstAt: this.firstAt })).changed);
  }
  take(from: Device, incoming: Recs) {
    return this.as(() => this.sync.take(from.id, incoming, { plays: true, firstAt: this.firstAt }));
  }
  list(id: string, title: string, over: Partial<PlaylistRow> = {}) {
    return this.as(async () => void (await (await openAudenDb()).put('playlist', { id, title, createdAt: 1, updatedAt: 1, sourceId: null, coverUrl: null, ...over } as PlaylistRow)));
  }
  add(list: string, song: string | null, title = song ?? 'file', position?: number) {
    return this.as(async () => {
      const db = await openAudenDb();
      const { id: _id, ...row } = newTrack({ videoId: song, title, artist: 'X', ...(song ? {} : { localUri: `/m/${title}` }) } as Parameters<typeof newTrack>[0]);
      void _id;
      const trackId = (await db.add('track', row as never)) as number;
      const n = (await db.getAll('playlist_entry')).filter((e) => e.playlistId === list).length;
      await db.add('playlist_entry', { playlistId: list, trackId, position: position ?? n, addedAt: this.clock.now } as never);
    });
  }
  drop(list: string, title: string) {
    return this.as(async () => {
      const db = await openAudenDb();
      for (const e of await db.getAll('playlist_entry')) if (e.playlistId === list && (await db.get('track', e.trackId))?.title === title) await db.delete('playlist_entry', e.entryId!);
    });
  }
  songs(list: string) {
    return this.as(async () => {
      const db = await openAudenDb();
      const entries = (await db.getAll('playlist_entry')).filter((e) => e.playlistId === list).sort((a, b) => a.position - b.position);
      return Promise.all(entries.map(async (e) => (await db.get('track', e.trackId))!.title));
    });
  }
  row(id: string) {
    return this.as(async () => (await openAudenDb()).get('playlist', id));
  }
  hear(month: string, id: string, ms: number, plays: number) {
    return this.as(async () => {
      const db = await openAudenDb();
      const old = await db.get('listening', month);
      const { withShare } = await import('./listening');
      await db.put('listening', withShare(old, share(month, id, ms, plays)));
    });
  }
  heard(month: string) {
    return this.as(async () => Object.fromEntries(((await (await openAudenDb()).get('listening', month))?.tracks ?? []).map((t) => [t.id, [Math.round(t.ms), t.plays]])));
  }
}

const share = (month: string, id: string, ms: number, plays: number): StoredBucket => ({
  month,
  tracks: [{ id, title: id, artist: 'X', artistId: null, albumId: null, cover: null, ms, plays, days: { [`${month}-05`]: { ms, plays } } }],
  artists: [{ name: 'X', id: null, cover: null, sub: null, ms, plays, days: { [`${month}-05`]: { ms, plays } } }],
  albums: [],
  hours: Array.from({ length: 24 }, (_, i) => (i === 9 ? ms : 0)),
  days: { [`${month}-05`]: ms },
  trackDays: {},
  artistDays: {},
  albumDays: {},
}) as unknown as StoredBucket;

/** [from] sends [recs] and [to] says what it has of them; returns what [to] has to say back. */
async function tell(from: Device, to: Device, recs: Recs): Promise<Recs> {
  const back = await to.look(recs, true, from.id);
  for (const c of COLLECTIONS) if (recs[c]) await from.sync.told(to.id, c, await to.as(() => to.sync.has(c, recs[c]!)));
  return back;
}

/** What two devices do when they meet. */
async function meet(a: Device, b: Device) {
  await a.look();
  await b.look();
  for (const c of COLLECTIONS) {
    const [ia, ib] = [await a.sync.indexOf(c), await b.sync.indexOf(c)];
    const [ra, rb] = [await a.sync.newerThan(c, ib), await b.sync.newerThan(c, ia)];
    // As on the wire: what comes may be answered with more.
    await tell(b, a, await tell(a, b, { [c]: ra }));
    await tell(a, b, await tell(b, a, { [c]: rb }));
  }
  return [await a.sync.digest(), await b.sync.digest()];
}

let clock: { now: number };
let pc: Device;
let phone: Device;
beforeEach(() => {
  clock = { now: 1_000_000 };
  pc = new Device('pc', clock, 1);
  phone = new Device('phone', clock, 2);
});
const same = async (list: string) => {
  const [a, b] = [await pc.songs(list), await phone.songs(list)];
  expect(b).toEqual(a);
  return a;
};

describe('two linked libraries', () => {
  it('become the sum of both the first time, and nothing is taken for removed', async () => {
    await pc.list('p1', 'Mine');
    await pc.add('p1', 'aaa');
    await phone.list('p2', 'Theirs');
    await phone.add('p2', 'bbb');
    await pc.list(LIKED_PLAYLIST_ID, 'Me gusta');
    await pc.add(LIKED_PLAYLIST_ID, 'l1');
    await phone.list(LIKED_PLAYLIST_ID, 'Liked');
    await phone.add(LIKED_PLAYLIST_ID, 'l2');
    const [x, y] = await meet(pc, phone);
    expect(x).toEqual(y);
    expect(await same('p1')).toEqual(['aaa']);
    expect(await same('p2')).toEqual(['bbb']);
    expect((await same(LIKED_PLAYLIST_ID)).sort()).toEqual(['l1', 'l2']);
    expect((await pc.row(LIKED_PLAYLIST_ID))?.title).toBe('Me gusta');
    expect((await phone.row(LIKED_PLAYLIST_ID))?.title).toBe('Liked');
  });

  it('carry a rename, a song added, a song removed and a list removed, live', async () => {
    await pc.list('p1', 'Mine');
    for (const s of ['a', 'b', 'c']) await pc.add('p1', s);
    await meet(pc, phone);
    clock.now += 1000;
    await phone.drop('p1', 'b');
    await phone.add('p1', 'd');
    await phone.list('p1', 'Renamed');
    const told = await phone.look();
    expect(told.item?.length).toBe(2);
    expect(await tell(phone, pc, told)).toEqual({});
    expect(await same('p1')).toEqual(['a', 'c', 'd']);
    expect((await pc.row('p1'))?.title).toBe('Renamed');
    expect(await pc.sync.digest()).toEqual(await phone.sync.digest());
    clock.now += 1000;
    await pc.as(async () => {
      const db = await openAudenDb();
      await db.delete('playlist', 'p1');
      for (const e of await db.getAll('playlist_entry')) await db.delete('playlist_entry', e.entryId!);
    });
    expect(await tell(pc, phone, await pc.look())).toEqual({});
    expect(await phone.row('p1')).toBeUndefined();
    expect(await phone.songs('p1')).toEqual([]);
    const [x, y] = await meet(pc, phone);
    expect(x).toEqual(y);
    expect(await pc.row('p1')).toBeUndefined();
  });

  it('settle what both changed while apart: later wins, songs of both stay', async () => {
    await pc.list('p1', 'One');
    await pc.add('p1', 'a');
    await meet(pc, phone);
    clock.now += 1000;
    await pc.list('p1', 'From PC');
    await pc.add('p1', 'b');
    await pc.look();
    clock.now += 1000;
    await phone.list('p1', 'From phone');
    await phone.add('p1', 'c');
    await phone.look();
    const [x, y] = await meet(pc, phone);
    expect(x).toEqual(y);
    expect((await pc.row('p1'))?.title).toBe('From phone');
    expect((await same('p1')).sort()).toEqual(['a', 'b', 'c']);
  });

  describe('changed apart', () => {
    const wipe = (d: Device, id = 'p1') =>
      d.as(async () => {
        const db = await openAudenDb();
        await db.delete('playlist', id);
        for (const e of await db.getAll('playlist_entry')) if (e.playlistId === id) await db.delete('playlist_entry', e.entryId!);
      });
    const change = (d: Device, over: Partial<PlaylistRow>) => d.as(async () => void (await (await openAudenDb()).put('playlist', { ...(await (await openAudenDb()).get('playlist', 'p1'))!, ...over })));
    /** Each acts with the other away, the first one before. */
    const apart = async (...acts: [Device, () => Promise<unknown>][]) => {
      for (const [d, act] of acts) {
        clock.now += 1000;
        await act();
        await d.look();
      }
      clock.now += 1000;
      const [x, y] = await meet(pc, phone);
      expect(x).toEqual(y);
      expect(await phone.row('p1').then((r) => r && [r.title, r.note, r.coverUrl])).toEqual(await pc.row('p1').then((r) => r && [r.title, r.note, r.coverUrl]));
      expect(phone.pins).toEqual(pc.pins);
      const [again, too] = await meet(pc, phone);
      expect([again, too]).toEqual([x, y]);
      return same('p1');
    };
    beforeEach(async () => {
      await pc.list('p1', 'Trip');
      for (const s of ['a', 'b', 'c']) await pc.add('p1', s);
      await meet(pc, phone);
    });

    it('keep the name, the cover, the note and the songs each gave', async () => {
      const songs = await apart(
        [phone, () => change(phone, { title: 'Renamed', coverUrl: 'https://x/c.jpg' })],
        [pc, async () => { pc.pins = ['p1']; await change(pc, { note: 'Hi' }); }],
        [phone, () => phone.drop('p1', 'a')],
        [pc, () => pc.add('p1', 'd')],
      );
      expect(songs).toEqual(['b', 'c', 'd']);
      expect(await pc.row('p1')).toMatchObject({ title: 'Renamed', coverUrl: 'https://x/c.jpg', note: 'Hi' });
      expect(phone.pins).toEqual(['p1']);
      expect(await apart([phone, () => { phone.pins = []; return change(phone, { note: undefined }); }])).toEqual(songs);
      expect((await pc.row('p1'))?.note).toBeUndefined();
    });

    for (const [name, remover, editor] of [['phone', () => phone, () => pc], ['computer', () => pc, () => phone]] as const) {
      it(`keep whole a list removed on the ${name} and added to on the other, whichever was first`, async () => {
        const remove: [Device, () => Promise<unknown>] = [remover(), () => wipe(remover())];
        expect(await apart(remove, [editor(), () => editor().add('p1', 'd')])).toEqual(['a', 'b', 'c', 'd']);
        expect(await apart([editor(), () => editor().add('p1', 'e')], remove)).toEqual(['a', 'b', 'c', 'd', 'e']);
        expect(await apart([editor(), () => change(editor(), { title: 'Kept' })], remove)).toEqual(['a', 'b', 'c', 'd', 'e']);
        expect((await pc.row('p1'))?.title).toBe('Kept');
      });
      it(`remove on both a list removed on the ${name} that the other left as it was`, async () => {
        expect(await apart([remover(), () => wipe(remover())])).toEqual([]);
        expect(await editor().row('p1')).toBeUndefined();
      });
      it(`remove a list added to and then removed on the ${name}`, async () => {
        await apart([remover(), async () => { await remover().add('p1', 'd'); await remover().look(); await wipe(remover()); }]);
        expect(await editor().row('p1')).toBeUndefined();
      });
    }

    it('keep a song on its way to a list that was being removed', async () => {
      clock.now += 1000;
      await pc.add('p1', 'd');
      const sent = await pc.look();
      await wipe(phone);
      const removed = await phone.look();
      expect(await tell(pc, phone, sent)).toEqual({});
      await tell(pc, phone, await tell(phone, pc, removed));
      expect(await same('p1')).toEqual(['a', 'b', 'c', 'd']);
    });
  });

  describe('pinned lists', () => {
    const meetSame = async () => {
      clock.now += 1000;
      const [x, y] = await meet(pc, phone);
      expect(x).toEqual(y);
    };
    beforeEach(async () => {
      for (const id of [LIKED_PLAYLIST_ID, 'p1']) await pc.list(id, id);
      await meet(pc, phone);
    });

    for (const [name, from, to] of [['computer', () => pc, () => phone], ['phone', () => phone, () => pc]] as const) {
      it(`go up and down with those of the ${name}, Liked too, and leave other pins alone`, async () => {
        to().pins = ['not-a-list-of-both'];
        for (const [pins, there] of [[['p1', LIKED_PLAYLIST_ID], ['p1', LIKED_PLAYLIST_ID]], [[LIKED_PLAYLIST_ID], [LIKED_PLAYLIST_ID]], [[], []]] as const) {
          clock.now += 1000;
          from().pins = [...pins];
          const told = await from().look();
          expect(Object.keys(told)).toEqual(['detail']);
          expect(await tell(from(), to(), told)).toEqual({});
          expect([...to().pins].sort()).toEqual(['not-a-list-of-both', ...there].sort());
        }
        await meetSame();
      });
    }

    it('with no place left push none out, and are not unpinned where they are', async () => {
      const full = Array.from({ length: MAX_PINNED }, (_, i) => `x${i}`);
      pc.pins = full;
      phone.pins = ['p1'];
      await meetSame();
      await meetSame();
      expect([pc.pins, phone.pins]).toEqual([full, ['p1']]);
      // Another change to the list says nothing of the pin.
      await pc.add('p1', 'a');
      await meetSame();
      expect(phone.pins).toEqual(['p1']);
      // A place is made and it is pinned by hand: from then on it is unpinned from here too.
      pc.pins = ['p1'];
      await meetSame();
      expect([pc.pins, phone.pins]).toEqual([['p1'], ['p1']]);
      pc.pins = [];
      await meetSame();
      expect(phone.pins).toEqual([]);
    });

    it('with no place left, and unpinned there, are pinned nowhere', async () => {
      pc.pins = Array.from({ length: MAX_PINNED }, (_, i) => `x${i}`);
      phone.pins = ['p1'];
      await meetSame();
      phone.pins = [];
      await meetSame();
      pc.pins = [];
      await meetSame();
      expect([pc.pins, phone.pins]).toEqual([[], []]);
    });

    it('go with a list that is removed', async () => {
      phone.pins = ['p1'];
      await meetSame();
      expect(pc.pins).toEqual(['p1']);
      await phone.as(async () => (await openAudenDb()).delete('playlist', 'p1'));
      await meetSame();
      expect(pc.pins).toEqual([]);
    });
  });

  it('leave alone a file only this computer has, where it was', async () => {
    await pc.list('p1', 'Mixed');
    await pc.add('p1', 'a');
    await pc.add('p1', null, 'file');
    await pc.add('p1', 'b');
    await meet(pc, phone);
    expect(await phone.songs('p1')).toEqual(['a', 'b']);
    clock.now += 1000;
    await phone.drop('p1', 'b');
    await phone.add('p1', 'z');
    await tell(phone, pc, await phone.look());
    expect(await pc.songs('p1')).toEqual(['a', 'file', 'z']);
  });

  it('keep the cover made here when the other has none to show', async () => {
    await pc.list('p1', 'Art', { coverUrl: 'data:image/png;base64,AAAA' });
    await meet(pc, phone);
    clock.now += 1000;
    await phone.list('p1', 'Art 2');
    await tell(phone, pc, await phone.look());
    expect(await pc.row('p1')).toMatchObject({ title: 'Art 2', coverUrl: 'data:image/png;base64,AAAA' });
  });

  it('follow and leave the same artists', async () => {
    await pc.as(async () => setFollowedArtists([{ id: 'UC1', name: 'Uno', thumb: null, originService: null, originId: null, addedAt: 5 }]));
    await meet(pc, phone);
    expect(await phone.as(async () => followedArtists().map((a) => a.id))).toEqual(['UC1']);
    clock.now += 1000;
    await phone.as(async () => setFollowedArtists([]));
    await tell(phone, pc, await phone.look());
    expect(await pc.as(async () => followedArtists())).toEqual([]);
  });

  it('add up what was heard on each once, however often they meet', async () => {
    await pc.hear('2026-12', 'a', 60_000, 1);
    await phone.hear('2026-12', 'a', 30_000, 2);
    await phone.hear('2026-12', 'b', 10_000, 1);
    for (let i = 0; i < 3; i++) {
      const [x, y] = await meet(pc, phone);
      expect(x).toEqual(y);
      expect(await pc.heard('2026-12')).toEqual({ a: [90_000, 3], b: [10_000, 1] });
      expect(await phone.heard('2026-12')).toEqual({ a: [90_000, 3], b: [10_000, 1] });
      clock.now += 1000;
    }
    await phone.hear('2026-12', 'b', 5_000, 1);
    await meet(pc, phone);
    expect(await pc.heard('2026-12')).toEqual({ a: [90_000, 3], b: [15_000, 2] });
    await pc.as(() => pc.sync.forget());
    await phone.as(() => phone.sync.forget());
    await meet(pc, phone);
    expect(await pc.heard('2026-12')).toEqual({ a: [90_000, 3], b: [15_000, 2] });
  });

  it('do not count again the listening a computer was set up with', async () => {
    await phone.hear('2026-11', 'a', 60_000, 2);
    await pc.hear('2026-11', 'a', 60_000, 2);
    await pc.as(() => pc.sync.forget({ heard: { device: 'phone', months: [share('2026-11', 'a', 60_000, 2)] } }));
    await meet(pc, phone);
    expect(await pc.heard('2026-11')).toEqual({ a: [60_000, 2] });
    expect(await phone.heard('2026-11')).toEqual({ a: [60_000, 2] });
  });

  it('take a restored backup as changed now, without removing what it does not name', async () => {
    await pc.list('p1', 'Old');
    await pc.add('p1', 'a');
    await meet(pc, phone);
    clock.now += 1000;
    await pc.as(async () => {
      const db = await openAudenDb();
      await db.delete('playlist', 'p1');
      for (const e of await db.getAll('playlist_entry')) await db.delete('playlist_entry', e.entryId!);
    });
    await pc.list('p9', 'Restored');
    await pc.as(() => pc.sync.forget({ asOfNow: true }));
    await meet(pc, phone);
    expect((await phone.row('p1'))?.title).toBe('Old');
    expect((await phone.row('p9'))?.title).toBe('Restored');
    expect(await same('p1')).toEqual(['a']);
  });

  it('do not lose on linking what the phone had removed long before, and do afterwards', async () => {
    const other = new Device('other', clock);
    await phone.list('p1', 'Album');
    await phone.add('p1', 'a');
    await meet(other, phone);
    clock.now += 1000;
    await phone.drop('p1', 'a');
    await phone.look();
    clock.now += 1000;
    await pc.list('p1', 'Album');
    await pc.add('p1', 'a');
    await meet(pc, phone);
    const [x, y] = await meet(pc, phone);
    expect(x).toEqual(y);
    expect(await same('p1')).toEqual(['a']);
    clock.now += 1000;
    await phone.drop('p1', 'a');
    await tell(phone, pc, await phone.look());
    expect(await pc.songs('p1')).toEqual([]);
  });

  it('are not harmed by nonsense', async () => {
    await pc.list('p1', 'Mine');
    await pc.look();
    await pc.look({ list: [['p2', 5e6, 'phone', { title: 7 }]], item: [['p1\nv:q', 5e6, 'phone', 'x']], artist: [['UC', 5e6, 'phone', 3]], play: [['phone|2026-12', 5e6, 'phone', { month: 1 }]] });
    expect(await pc.row('p2')).toBeUndefined();
    expect(await pc.songs('p1')).toEqual([]);
    clock.now = 9e6;
    expect(await pc.look()).toEqual({});
  });
});

describe('three devices', () => {
  let tablet: Device;
  beforeEach(() => {
    tablet = new Device('tablet', clock, 2);
  });
  /** [from] tells [to], who tells [next] what it took, as the network does. */
  const pass = async (from: Device, to: Device, next: Device, recs: Recs) => {
    const { taken } = await to.take(from, recs);
    for (const c of COLLECTIONS) if (recs[c]) await from.sync.told(to.id, c, await to.as(() => to.sync.has(c, recs[c]!)));
    if (Object.keys(taken).length) await tell(to, next, taken);
    return taken;
  };
  const all = async (list: string) => [await pc.songs(list), await phone.songs(list), await tablet.songs(list)];

  it('a change goes on to the third, once, and a removal by another way takes the list from all', async () => {
    await pc.list('p1', 'Mine');
    await pc.add('p1', 'aaa');
    await meet(pc, phone);
    await meet(phone, tablet);
    await phone.sync.joined([]);
    await tablet.add('p1', 'bbb');
    clock.now += 10;
    const recs = await tablet.look();
    await pass(tablet, phone, pc, recs);
    expect(await all('p1')).toEqual([['aaa', 'bbb'], ['aaa', 'bbb'], ['aaa', 'bbb']]);
    // Heard again the other way round: nothing new, nothing to pass on.
    expect((await phone.take(pc, recs)).taken).toEqual({});
    clock.now += 10;
    await pc.as(async () => {
      const db = await openAudenDb();
      await db.delete('playlist', 'p1');
      for (const e of await db.getAll('playlist_entry')) await db.delete('playlist_entry', e.entryId!);
    });
    // The tablet's own song goes too: the one who removed the list had it, though the phone brings the news.
    await pass(pc, phone, tablet, await pc.look());
    expect(await tablet.row('p1')).toBeUndefined();
    expect(await phone.row('p1')).toBeUndefined();
  });

  it('a list with a song that whoever removed it never saw stays, whole', async () => {
    await pc.list('p1', 'Mine');
    await pc.add('p1', 'aaa');
    await meet(pc, phone);
    await meet(phone, tablet);
    clock.now += 10;
    await tablet.add('p1', 'bbb');
    await tell(tablet, phone, await tablet.look());
    clock.now += 10;
    await pc.as(async () => {
      const db = await openAudenDb();
      await db.delete('playlist', 'p1');
      for (const e of await db.getAll('playlist_entry')) await db.delete('playlist_entry', e.entryId!);
    });
    // The phone keeps it and says so to the computer.
    await tell(phone, pc, await tell(pc, phone, await pc.look()));
    expect((await pc.songs('p1')).sort()).toEqual(['aaa', 'bbb']);
    expect((await phone.songs('p1')).sort()).toEqual(['aaa', 'bbb']);
  });

  it('what a device that has just come removed before is not of this library', async () => {
    await pc.list('p1', 'Mine');
    await meet(pc, phone);
    await tablet.look();
    await pc.sync.joined(['tablet']);
    const back = await pc.take(tablet, { list: [['p1', 5e6, 'tablet', null]] });
    expect(back.changed.list?.[0]?.slice(0, 3)).toEqual(['p1', 5e6 + 1, 'pc']);
    // From the phone, which had it, it is removed.
    await pc.take(phone, { list: [['p1', 6e6, 'phone', null]] });
    expect(await pc.row('p1')).toBeTruthy();
    await pc.sync.told('phone', 'list');
    await pc.take(phone, { list: [['p1', 7e6, 'phone', null]] });
    expect(await pc.row('p1')).toBeUndefined();
  });
});
