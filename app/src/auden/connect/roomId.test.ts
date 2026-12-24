import { beforeEach, describe, expect, it, vi } from 'vitest';

let auth: unknown;
let spotify: unknown = undefined;
vi.mock('@/lib/queryClient', () => ({ queryClient: { getQueryData: () => spotify } }));
vi.mock('@/extension/useYtAuth', () => ({ ytAuthSnapshot: () => auth }));
const { connectRoomId, connectRoomIds, partySettings, rename, setNickname } = await import('@/party/listenTogether');
const { linkPhone, unlinkPhone } = await import('./phoneLink');
const { useProfile } = await import('@/auden/profile/store');

const SPOTIFY_SOMEUSER = '1ca227dbebe11111ec5325bdc6250731';
const LOCAL_YAEL = 'fce7ecee6ca56cd4b6f7e11bab1fba74';
const LOCAL_GUEST = 'e8646db4ea2016f2f1747ef3303a2047';

const signedIn = (email: string | null, handle: string | null = null) => ({
  signedIn: true,
  active: { id: 'c', authUser: '1', handle },
  accounts: [{ authUser: '0', email: 'other@example.com' }, { authUser: '1', email }],
});

describe('connectRoomId by handle', () => {
  it('prefers the active channel’s @handle, which the phone reads from the same place', async () => {
    auth = signedIn(null, '@SomeChannel');
    // Kotlin: ListenTogether.connectRoomIdFor(handle = "@SomeChannel", email = "") (ConnectRoomIdTest).
    expect(await connectRoomId()).toBe('d0695fb667171a671dc9e9c054acfcd7');
    auth = signedIn('person@example.com', '@SomeChannel');
    expect(await connectRoomId()).toBe('d0695fb667171a671dc9e9c054acfcd7');
  });

  it('ignores a "handle" that is really the email fallback', async () => {
    auth = signedIn('Person@Example.com', 'person@example.com');
    expect(await connectRoomId()).toBe('2c33f5f9e51c05093f360ef8f4dde494');
  });
});

describe('connectRoomId', () => {
  beforeEach(() => (auth = signedIn('Person@Example.com ')));

  it('hashes the login email, case and spaces aside, to the value the phone computes', async () => {
    // Kotlin: ListenTogether.connectRoomIdFor("person@example.com") == the same 32 digits (ConnectRoomIdTest).
    expect(await connectRoomId()).toBe('2c33f5f9e51c05093f360ef8f4dde494');
  });

  it('uses the email of the login the active channel belongs to', async () => {
    auth = { ...signedIn('person@example.com'), active: { id: 'c', authUser: '0' } };
    expect(await connectRoomId()).not.toBe('2c33f5f9e51c05093f360ef8f4dde494');
  });

  it('is the local room when signed out or when the email is unknown', async () => {
    auth = { signedIn: false, active: null, accounts: [] };
    expect(await connectRoomId()).toMatch(/^local\/[0-9a-f]{32}$/);
    auth = signedIn(null);
    expect(await connectRoomId()).toMatch(/^local\/[0-9a-f]{32}$/);
  });
});

describe('local room', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    auth = { signedIn: false, active: null, accounts: [] };
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });

  it('is the hash of the party name, lower-cased and trimmed, with the local prefix', async () => {
    // Kotlin: ListenTogether.localRoomIdFor("yael") (ConnectRoomIdTest).
    localStorage.setItem('bitchord:party', JSON.stringify({ nickname: ' Yael ' }));
    expect(await connectRoomId()).toBe('local/' + LOCAL_YAEL);
  });

  it('falls back to a shared "guest" name when no name was chosen', async () => {
    expect(await connectRoomId()).toBe('local/' + LOCAL_GUEST);
  });

  it('is the Spotify account’s room when there is no Google one', async () => {
    // Kotlin: ListenTogether.spotifyRoomIdFor("SomeUser") (ConnectRoomIdTest).
    spotify = { signedIn: true, user: { name: 'n', id: 'SomeUser' } };
    expect(await connectRoomId()).toBe(SPOTIFY_SOMEUSER);
    spotify = undefined;
  });

  it('keeps an account’s room when there is one', async () => {
    auth = signedIn('Person@Example.com ');
    expect(await connectRoomId()).toBe('2c33f5f9e51c05093f360ef8f4dde494');
  });
});

describe('connectRoomIds', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    spotify = undefined;
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });

  it('is the Google account’s room alone: the others would only open it to the network', async () => {
    auth = signedIn('Person@Example.com ');
    spotify = { signedIn: true, user: { name: 'n', id: 'SomeUser' } };
    expect(await connectRoomIds()).toEqual(['2c33f5f9e51c05093f360ef8f4dde494']);
  });

  it('is the Spotify room and the local room together when there is no Google account', async () => {
    auth = { signedIn: false, active: null, accounts: [] };
    spotify = { signedIn: true, user: { name: 'n', id: 'SomeUser' } };
    store.set('bitchord:party', JSON.stringify({ nickname: 'Yael' }));
    expect(await connectRoomIds()).toEqual([SPOTIFY_SOMEUSER, 'local/' + LOCAL_YAEL]);
  });

  it('is the local room alone with no account at all', async () => {
    auth = { signedIn: false, active: null, accounts: [] };
    expect(await connectRoomIds()).toEqual(['local/' + LOCAL_GUEST]);
  });
});

describe('a phone linked here', () => {
  const store = new Map<string, string>();
  const ROOM = 'ab'.repeat(16);
  const file = (profile: object | null, nickname: string | null = null, origin?: 'web') => ({
    settings: profile ? { auden_profile: { type: 'string' as const, value: JSON.stringify(profile), values: [] } } : {},
    ...(nickname !== null && { listenTogether: { nickname } }),
    ...(origin && { origin }),
  }) as Parameters<typeof linkPhone>[0];
  beforeEach(() => {
    store.clear();
    auth = { signedIn: false, active: null, accounts: [] };
    spotify = undefined;
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });

  it('is met in the room frozen in its profile, with no account here', async () => {
    expect(linkPhone(file({ name: 'Yael', connectRoom: ROOM }, 'Yael'))).toBe(true);
    expect(await connectRoomIds()).toEqual([ROOM]);
    auth = signedIn('Person@Example.com ');
    expect(await connectRoomIds()).toEqual(['2c33f5f9e51c05093f360ef8f4dde494', ROOM]);
    unlinkPhone();
    expect(await connectRoomIds()).toEqual(['2c33f5f9e51c05093f360ef8f4dde494']);
  });

  it('is met by its own name on this network when it has no room, whatever this computer is called', async () => {
    rename('My computer');
    linkPhone(file({ name: 'Yael' }, ' Yael '));
    expect(await connectRoomIds()).toEqual(['local/' + LOCAL_YAEL]);
    linkPhone(file({ name: 'Me', nameIsDefault: true }));
    expect(await connectRoomIds()).toEqual(['local/' + LOCAL_GUEST]);
  });

  it('refuses a file that does not say, and keeps the link it had', async () => {
    linkPhone(file({ connectRoom: ROOM }));
    expect(linkPhone(file(null))).toBe(false);
    expect(linkPhone(file({ connectRoom: 'cd'.repeat(16) }, 'PC', 'web'))).toBe(false);
    expect(await connectRoomIds()).toEqual([ROOM]);
  });
});

describe('this device’s name', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    spotify = undefined;
    auth = { signedIn: false, active: null, accounts: [] };
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    useProfile.setState({ name: '', nameIsDefault: true });
  });

  it('is the profile’s when no party name was typed: the phone, where they are one, meets it there', async () => {
    useProfile.setState({ name: 'Yael', nameIsDefault: false });
    expect(await connectRoomIds()).toEqual(['local/' + LOCAL_YAEL]);
  });

  it('is one name, whichever side it is written on', () => {
    rename('Yael');
    expect(partySettings().nickname).toBe('Yael');
    setNickname('Ana');
    expect(useProfile.getState().name).toBe('Ana');
    setNickname('');
    expect(useProfile.getState().name).toBe('Ana');
  });
});

describe('a phone’s backup restored here', () => {
  const store = new Map<string, string>();
  const ROOM = 'ab'.repeat(16);
  const restore = (connectRoom: unknown) =>
    store.set('auden:backup:androidSettings', JSON.stringify({ settings: { auden_profile: { type: 'string', value: JSON.stringify({ id: 'x', connectRoom }) } }, capturedAt: '', versionName: '' }));
  beforeEach(() => {
    store.clear();
    spotify = undefined;
    auth = { signedIn: false, active: null, accounts: [] };
    useProfile.setState({ name: '', nameIsDefault: true });
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });

  it('brings the phone’s own room, which is then the only one', async () => {
    restore(ROOM);
    expect(await connectRoomIds()).toEqual([ROOM]);
    auth = signedIn('Person@Example.com ');
    expect(await connectRoomIds()).toEqual(['2c33f5f9e51c05093f360ef8f4dde494']);
  });

  it('is ignored when it names none or something that is not a room', async () => {
    for (const bad of [null, '../x', 7]) {
      restore(bad);
      expect(await connectRoomIds()).toEqual(['local/' + LOCAL_GUEST]);
    }
  });
});
