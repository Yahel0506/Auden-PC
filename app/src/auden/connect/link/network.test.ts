import { describe, expect, it } from 'vitest';
import { linkChannel, newDeviceKeys, readCode, sharedSecret } from './crypto';
import { aloneNet, joinNets, membersOf, mergeNets, moved, parseNet, renamed, roomOwner, sameNet, withMember, withoutMember, type Net } from './network';

const self = (id: string) => ({ id, plat: 'pc', name: `PC ${id}`, pub: `04${id.repeat(128)}`.slice(0, 130) });
const three = (): Net => withMember(withMember(aloneNet(self('a')), self('b'), 'a', 10), { ...self('c'), plat: 'android' }, 'b', 20);

describe('the keys of a network', () => {
  it('give both sides the secret of the fixed example', async () => {
    const pub = '04dad0b65394221cf9b051e1feca5787d098dfe637fc90b9ef945d0c37725811805271a0461cdb8252d61f1c456fa3e59ab1f45b33accf5f58389e0577b8990bb3';
    const priv = 'c88f01f510d9ac3f70a292daa2316de544e9aab8afe84049c62a9c57862d1433';
    const other = '04d12dfb5289c8d4f81208b70270398c342296970a0bccb74c736fc7554494bf6356fbf3ca366cc23e8157854c13c58d6aac23f046ada30f8353e74f33039872ab';
    const secret = await sharedSecret({ pub, priv }, other);
    expect(secret).toBe('845981559c1a5df55a4de983b0d86054b6fc0e9c2b48e284cc2fb92cbe10d6e5');
    expect((await linkChannel(secret)).room).toBe('f2b1107524c310cefc55b16765d7991b');
    const [x, y] = [await newDeviceKeys(), await newDeviceKeys()];
    expect(x.pub).toMatch(/^04[0-9a-f]{128}$/);
    expect(await sharedSecret(x, y.pub)).toBe(await sharedSecret(y, x.pub));
  });

  it('a typed code is read as it is meant', () => {
    expect(readCode(' abcd-23o1 ')).toBe('ABCD2301');
    expect(readCode('ilil 0000')).toBe('11110000');
    expect(readCode('ABCD234')).toBeNull();
    expect(readCode('ABCDU345')).toBeNull();
  });
});

describe('the list of a network', () => {
  it('ends the same whichever way it is told', () => {
    const start = three();
    const x = renamed(start, 'b', ' Sala ', 'a', 50);
    const y = moved(withoutMember(start, 'b', 'c', 60), 'c', 60);
    const [xy, yx] = [mergeNets(x, y), mergeNets(y, x)];
    expect(sameNet(xy, yx)).toBe(true);
    // Renaming one that was taken out doesn't bring it back.
    expect(xy.dev.find((m) => m.id === 'b')).toMatchObject({ in: false, name: 'Sala' });
    expect(xy.room.id).toBe(y.room.id);
    expect(sameNet(mergeNets(xy, start), xy)).toBe(true);
    // Back in with a code: later than being out, and with the name it has.
    expect(withMember(xy, self('b'), 'a', 5).dev.find((m) => m.id === 'b')).toMatchObject({ in: true, t: 61, name: 'Sala' });
  });

  it('the last name wins, and one given by hand wins over the maker’s', () => {
    const net = three();
    expect(mergeNets(renamed(net, 'a', 'Uno', 'a', 70), renamed(net, 'a', 'Dos', 'c', 71)).dev[0]!.name).toBe('Dos');
    expect(mergeNets(renamed(net, 'a', 'Uno', 'a', 70), net).dev[0]!.name).toBe('Uno');
    expect(renamed(net, 'a', '   ', 'a', 70)).toBe(net);
  });

  it('goes over the wire, with what is malformed left out', () => {
    const net = three();
    expect(sameNet(parseNet(JSON.parse(JSON.stringify(net)))!, net)).toBe(true);
    const odd = parseNet({ room: net.room, dev: [{ id: 'x' }, null, { id: 'z', in: true, t: 1, d: '', plat: 'fridge', pub: '05', name: ' ', nt: 9, nd: 'z' }] })!;
    expect(odd.dev).toEqual([{ id: 'z', plat: 'fridge', in: true, t: 1, d: '', name: 'Auden', nt: 0, nd: '' }]);
    expect(parseNet({ room: { id: 'no' }, dev: [] })).toBeNull();
  });

  it('keeps to the room of a phone from before, which takes no other', () => {
    const old = withMember(three(), { id: 'p', plat: 'android', name: 'Phone' }, 'a', 30);
    expect(roomOwner(old)?.id).toBe('p');
    expect(moved(old, 'a', 99).room).toEqual(old.room);
    expect(moved(three(), 'a', 99).room.id).not.toBe(three().room.id);
  });

  it('linking puts both in, though one is said to have left later than now', () => {
    const theirs = withoutMember(three(), 'a', 'c', 9_000);
    const net = joinNets(withMember(aloneNet(self('a')), self('a'), 'a', 100), theirs, ['a', 'c'], 'a', 100);
    expect(net.dev.find((m) => m.id === 'a')).toMatchObject({ in: true, t: 9_001, d: 'a', pub: self('a').pub });
  });

  it('remembers those who left, up to a limit', () => {
    let net = aloneNet(self('a'));
    for (let i = 0; i < 80; i++) net = withoutMember(withMember(net, { id: `g${i}`, plat: 'pc', name: 'x' }, 'a', 100 + i), `g${i}`, 'a', 200 + i);
    net = mergeNets(net, net);
    expect(net.dev).toHaveLength(65);
    expect(net.dev.some((m) => m.id === 'g79')).toBe(true);
    expect(membersOf(net)).toHaveLength(1);
  });
});
