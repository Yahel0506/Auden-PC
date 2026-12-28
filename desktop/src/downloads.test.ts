import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configReset } from './configStore';

const mockShowItemInFolder = vi.fn();
const mockOpenPath = vi.fn().mockResolvedValue('');
let musicRoot = '';

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => (name === 'music' ? musicRoot : join(tmpdir(), 'auden-no-profile')),
  },
  shell: {
    showItemInFolder: (...args: unknown[]) => mockShowItemInFolder(...args),
    openPath: (...args: unknown[]) => mockOpenPath(...args),
  },
}));

import { APP_SUBFOLDERS, ensureAppFolders } from './appPaths';
import { cleanFileName, deleteDownload, findCanvas, saveCanvas, downloadFolderStatus, downloadsStorage, clearCacheFolder, listDownloadsWithStatus, safeSegments, setDownloadFolder, downloadExists, findAnimatedArt, handleLocalAudioRequest, handleLocalThumbRequest, listDownloads, readDownloadCover, readLyrics, revealDownload, saveAnimatedArt, saveDownload, saveLyrics } from './downloads';

beforeEach(() => {
  configReset();
  musicRoot = mkdtempSync(join(tmpdir(), 'bitchord-dl-test-'));
  mockShowItemInFolder.mockClear();
  mockOpenPath.mockClear();
});

afterEach(() => {
  configReset();
  if (musicRoot) rmSync(musicRoot, { recursive: true, force: true });
});

describe('desktop downloads storage', () => {
  it('uses songs and lyrics subfolders under BitChord', () => {
    expect(APP_SUBFOLDERS).toContain('songs');
    expect(APP_SUBFOLDERS).toContain('lyrics');
    expect(APP_SUBFOLDERS).not.toContain('downloads');
    const root = ensureAppFolders();
    expect(root).toBe(join(musicRoot, 'BitChord'));
  });

  it('saves songs into BitChord/songs and numbers duplicate names', async () => {
    const first = await saveDownload('Artist - Title?', 'm4a', new Uint8Array([1, 2, 3]));
    const second = await saveDownload('Artist - Title?', 'm4a', new Uint8Array([4, 5, 6]));
    expect(first).toBe(join(musicRoot, 'BitChord', 'songs', 'Artist - Title-.m4a'));
    expect(second).toBe(join(musicRoot, 'BitChord', 'songs', 'Artist - Title- (2).m4a'));
    expect(cleanFileName('COM1')).toBe('Track');
  });

  it('saves TTML and LRC lyrics into BitChord/lyrics and reveals both folders', async () => {
    const lrcPath = await saveLyrics('Artist - Song', 'lrc', '[00:01.00]Hello');
    const ttmlPath = await saveLyrics('Artist - Two', 'ttml', '<tt><body><div><p>Hi</p></div></body></tt>');
    expect(lrcPath).toBe(join(musicRoot, 'BitChord', 'lyrics', 'Artist - Song.lrc'));
    expect(ttmlPath).toBe(join(musicRoot, 'BitChord', 'lyrics', 'Artist - Two.ttml'));
    expect(readFileSync(lrcPath!, 'utf8')).toBe('[00:01.00]Hello');

    expect(revealDownload(ttmlPath)).toBe(true);
    expect(mockShowItemInFolder).toHaveBeenCalledWith(ttmlPath);

    expect(revealDownload(null)).toBe(false);
    expect(mockOpenPath).toHaveBeenCalledWith(join(musicRoot, 'BitChord', 'songs'));

    const songPath = await saveDownload('Track A', 'flac', new Uint8Array([0x66, 0x4c, 0x61, 0x43]));
    const sidecarPath = await saveLyrics('Track A', 'ttml', '<tt/>');
    const motionPath = await saveAnimatedArt('Track A', 'mp4', new Uint8Array([0x00, 0x00, 0x00, 0x18]));
    expect(motionPath).toBe(join(musicRoot, 'BitChord', 'thumbnails', 'Track A.mp4'));
    expect(revealDownload(motionPath)).toBe(true);

    const listed = await listDownloads();
    expect(listed.some((f) => f.stem === 'Track A' && f.ext === 'flac' && f.lyricsExt === 'ttml' && f.animatedArtExt === 'mp4')).toBe(true);

    expect(downloadExists(songPath)).toBe(true);
    expect(await deleteDownload(songPath)).toBe(true);
    expect(downloadExists(songPath)).toBe(false);
    expect(() => readFileSync(sidecarPath!, 'utf8')).toThrow();
    expect(() => readFileSync(motionPath!)).toThrow();
  });

  it('extracts embedded tags, duration, and cover artwork from downloaded FLAC files', async () => {
    const streamInfo = Buffer.alloc(34, 0);
    // 44100 Hz sample rate at bits 80..99, 8820000 total samples (200s) at bits 108..143
    streamInfo[10] = (44100 >> 12) & 0xff;
    streamInfo[11] = (44100 >> 4) & 0xff;
    streamInfo[12] = (44100 & 0x0f) << 4;
    streamInfo.writeUInt32BE(8820000, 14);

    const fields = ['TITLE=Starlight', 'ARTIST=Muse', 'ALBUM=Black Holes'].map((entry) => {
      const text = Buffer.from(entry, 'utf8');
      const item = Buffer.alloc(4 + text.byteLength);
      item.writeUInt32LE(text.byteLength, 0);
      text.copy(item, 4);
      return item;
    });
    const vendor = Buffer.from('BitChord', 'utf8');
    const vcHead = Buffer.alloc(8 + vendor.byteLength);
    vcHead.writeUInt32LE(vendor.byteLength, 0);
    vendor.copy(vcHead, 4);
    vcHead.writeUInt32LE(fields.length, 4 + vendor.byteLength);
    const vcPayload = Buffer.concat([vcHead, ...fields]);

    const mime = Buffer.from('image/jpeg', 'ascii');
    const coverBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
    const picPayload = Buffer.alloc(4 + 4 + mime.byteLength + 20 + 4 + coverBytes.byteLength);
    let p = 0;
    picPayload.writeUInt32BE(3, p); p += 4;
    picPayload.writeUInt32BE(mime.byteLength, p); p += 4;
    mime.copy(picPayload, p); p += mime.byteLength;
    p += 20;
    picPayload.writeUInt32BE(coverBytes.byteLength, p); p += 4;
    coverBytes.copy(picPayload, p);

    const blockHeader = (type: number, len: number, last: boolean) =>
      Buffer.from([(last ? 0x80 : 0) | type, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff]);
    const flacBytes = Buffer.concat([
      Buffer.from('fLaC', 'ascii'),
      blockHeader(0, streamInfo.byteLength, false),
      streamInfo,
      blockHeader(4, vcPayload.byteLength, false),
      vcPayload,
      blockHeader(6, picPayload.byteLength, true),
      picPayload,
      Buffer.from([0xff, 0xf8]),
    ]);

    await saveDownload('Muse - Starlight', 'flac', new Uint8Array(flacBytes));
    const listed = await listDownloads();
    const item = listed.find((f) => f.fileName === 'Muse - Starlight.flac')!;
    expect(item).toMatchObject({
      title: 'Starlight',
      artist: 'Muse',
      album: 'Black Holes',
      durationSec: 200,
      hasCover: true,
      coverUrl: 'bitchord-cover://track/Muse%20-%20Starlight.flac',
    });

    const cover = await readDownloadCover('Muse - Starlight.flac');
    expect(cover?.mime).toBe('image/jpeg');
    expect(Buffer.from(cover!.bytes)).toEqual(coverBytes);
    expect(await readDownloadCover('../outside.flac')).toBeNull();
  });

  it('serves local downloaded audio over HTTP 200 and 206 byte ranges safely', async () => {
    const sample = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 10, 20, 30, 40]);
    await saveDownload('Local Song', 'flac', sample);

    const fullRes = await handleLocalAudioRequest(new Request('bitchord-local://track/Local%20Song.flac'));
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get('content-type')).toBe('audio/flac');
    expect(fullRes.headers.get('accept-ranges')).toBe('bytes');
    expect(new Uint8Array(await fullRes.arrayBuffer())).toEqual(sample);

    const rangeRes = await handleLocalAudioRequest(
      new Request('bitchord-local://track/Local%20Song.flac', { headers: { range: 'bytes=2-5' } }),
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe('bytes 2-5/8');
    expect(new Uint8Array(await rangeRes.arrayBuffer())).toEqual(new Uint8Array([0x61, 0x43, 10, 20]));

    const badRange = await handleLocalAudioRequest(
      new Request('bitchord-local://track/Local%20Song.flac', { headers: { range: 'bytes=50-60' } }),
    );
    expect(badRange.status).toBe(416);

    const traversal = await handleLocalAudioRequest(new Request('bitchord-local://track/..%2Foutside.flac'));
    expect(traversal.status).toBe(404);
  });

  it('reads saved sidecar lyrics (preferring .ttml then .lrc) safely from Music/BitChord/lyrics', async () => {
    const songPath = await saveDownload('Offline Track', 'm4a', new Uint8Array([1, 2, 3, 4]));
    expect(await readLyrics(songPath)).toBeNull();

    await saveLyrics('Offline Track', 'lrc', '[00:01.00]From LRC');
    expect(await readLyrics(songPath)).toEqual({ ext: 'lrc', content: '[00:01.00]From LRC' });

    await saveLyrics('Offline Track', 'ttml', '<tt><body><div><p begin="1s" end="3s">From TTML</p></div></body></tt>');
    expect(await readLyrics(songPath)).toEqual({
      ext: 'ttml',
      content: '<tt><body><div><p begin="1s" end="3s">From TTML</p></div></body></tt>',
    });

    expect(await readLyrics(join(musicRoot, 'outside.m4a'))).toBeNull();
  });

  it('finds shared album animated art across songs with matching album metadata and serves bitchord-thumb:// ranges', async () => {
    const atom = (type: string, body: Buffer) => {
      const hdr = Buffer.alloc(8);
      hdr.writeUInt32BE(8 + body.byteLength, 0);
      hdr.write(type, 4, 'ascii');
      return Buffer.concat([hdr, body]);
    };
    const dataAtom = (val: string) => {
      const payload = Buffer.from(val, 'utf8');
      const hdr = Buffer.alloc(8);
      hdr.writeUInt32BE(1, 0);
      return atom('data', Buffer.concat([hdr, payload]));
    };
    const ilst = atom('ilst', Buffer.concat([
      atom('©alb', dataAtom('Shared Album')),
      atom('©ART', dataAtom('Album Artist')),
    ]));
    const metaBody = Buffer.concat([Buffer.alloc(4), ilst]);
    const mp4 = Buffer.concat([
      atom('ftyp', Buffer.from('mp42\0\0\0\0', 'ascii')),
      atom('moov', atom('udta', atom('meta', metaBody))),
      atom('mdat', Buffer.from([1, 2, 3, 4])),
    ]);

    const song1 = (await saveDownload('Track One', 'm4a', mp4))!;
    const song2 = (await saveDownload('Track Two', 'm4a', mp4))!;
    await saveAnimatedArt('Custom Named Clip', 'mp4', mp4);

    // Both tracks (and an album lookup without songPath) resolve the same shared album MP4 by embedded album metadata.
    const hit1 = await findAnimatedArt({ songPath: song1 });
    const hit2 = await findAnimatedArt({ songPath: song2 });
    const hitByAlbum = await findAnimatedArt({ album: 'Shared Album', artist: 'Featured Artist' });
    expect(hit1?.url).toBe('bitchord-thumb://track/Custom%20Named%20Clip.mp4');
    expect(hit2?.url).toBe(hit1?.url);
    expect(hitByAlbum?.url).toBe(hit1?.url);

    const listed = await listDownloads();
    expect(listed.every((item) => item.animatedArtExt === 'mp4')).toBe(true);

    const thumbRes = await handleLocalThumbRequest(new Request(hit1!.url));
    expect(thumbRes.status).toBe(200);
    expect(thumbRes.headers.get('content-type')).toBe('video/mp4');
    expect(Buffer.from(await thumbRes.arrayBuffer())).toEqual(mp4);

    // Deleting one song keeps the shared album animated art alive for Track Two; deleting Track Two cleans it up.
    await deleteDownload(song1);
    expect(await findAnimatedArt({ songPath: song2 })).not.toBeNull();
    await deleteDownload(song2);
    expect(await findAnimatedArt({ album: 'Shared Album' })).toBeNull();
  });
});


const AUDIO = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 1, 2, 3, 4]);

describe('download folders and structure', () => {
  let extra = '';
  let outside = '';
  beforeEach(() => {
    extra = mkdtempSync(join(tmpdir(), 'bitchord-dl-extra-'));
    outside = mkdtempSync(join(tmpdir(), 'bitchord-dl-outside-'));
  });
  afterEach(() => {
    rmSync(extra, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  it('sanitises every segment of a relative name and never lets ".." through', () => {
    expect(safeSegments('AC/DC/Back: in Black?')).toEqual(['AC', 'DC', 'Back- in Black-']);
    expect(safeSegments('../../etc/passwd')).toEqual(['Track', 'Track', 'etc', 'passwd']);
    expect(safeSegments('a\\..\\b')).toEqual(['a-..-b']);
    expect(safeSegments('CON.flac')).toEqual(['Track']);
    const long = safeSegments(`${'x'.repeat(400)}/${'y'.repeat(400)}`);
    expect(long.join('/').length).toBeLessThanOrEqual(220);
    expect(safeSegments('A/B/C/D/E/F/G/song').length).toBeLessThanOrEqual(5);
  });

  it('saves nested names with mirrored sidecars, lists and deletes them, and prunes only the empty folders', async () => {
    const song = (await saveDownload('Artist/Album/03 - Song', 'flac', AUDIO))!;
    expect(song).toBe(join(musicRoot, 'BitChord', 'songs', 'Artist', 'Album', '03 - Song.flac'));
    await saveLyrics('x', 'lrc', '[00:01.00]Hi', song);
    await saveAnimatedArt('x', 'mp4', new Uint8Array([0, 0, 0, 24]), song);
    expect(existsSync(join(musicRoot, 'BitChord', 'lyrics', 'Artist', 'Album', '03 - Song.lrc'))).toBe(true);
    expect(await readLyrics(song)).toEqual({ ext: 'lrc', content: '[00:01.00]Hi' });
    const other = (await saveDownload('Artist/Album/04 - Other', 'flac', AUDIO))!;
    const listed = await listDownloads();
    const item = listed.find((f) => f.path === song)!;
    expect(item).toMatchObject({ fileName: 'Artist/Album/03 - Song.flac', lyricsExt: 'lrc', animatedArtExt: 'mp4' });
    expect(await deleteDownload(song)).toBe(true);
    expect(existsSync(other)).toBe(true);
    expect(existsSync(join(musicRoot, 'BitChord', 'lyrics', 'Artist'))).toBe(false);
    expect(await deleteDownload(other)).toBe(true);
    expect(existsSync(join(musicRoot, 'BitChord', 'songs', 'Artist'))).toBe(false);
    expect(existsSync(join(musicRoot, 'BitChord', 'songs'))).toBe(true);
  });

  it("keeps a song's Spotify Canvas apart from its animated cover, and removes it with the song", async () => {
    const song = (await saveDownload('Artist/Album/03 - Song', 'flac', AUDIO))!;
    const clip = await saveCanvas(song, 'mp4', new Uint8Array([0, 0, 0, 24]));
    expect(clip).toBe(join(musicRoot, 'BitChord', 'thumbnails', 'Artist', 'Album', '03 - Song.canvas.mp4'));
    expect(await findAnimatedArt({ songPath: song, title: '03 - Song' })).toBeNull();
    expect(await findCanvas(song)).toContain('bitchord-thumb://track/');
    expect((await handleLocalThumbRequest(new Request(findCanvas(song)!))).status).toBe(200);
    expect((await listDownloads())[0]).toMatchObject({ animatedArtExt: null, hasCanvas: true });
    expect(await saveCanvas(join(outside, 'x.flac'), 'mp4', new Uint8Array([1]))).toBeNull();
    expect(await deleteDownload(song)).toBe(true);
    expect(existsSync(clip!)).toBe(false);
    expect(findCanvas(song)).toBeNull();
  });

  it('refuses a symlinked folder or file that points outside every managed root', async () => {
    const songs = join(musicRoot, 'BitChord', 'songs');
    ensureAppFolders();
    symlinkSync(outside, join(songs, 'Linked'), 'dir');
    expect(await saveDownload('Linked/Escape', 'flac', AUDIO)).toBeNull();
    expect(readdirSync(outside)).toEqual([]);

    writeFileSync(join(outside, 'secret.flac'), AUDIO);
    symlinkSync(join(outside, 'secret.flac'), join(songs, 'secret.flac'));
    expect(downloadExists(join(songs, 'secret.flac'))).toBe(false);
    expect(await deleteDownload(join(songs, 'secret.flac'))).toBe(false);
    expect(readFileSync(join(outside, 'secret.flac'))).toEqual(Buffer.from(AUDIO));
    expect((await listDownloads()).length).toBe(0);
    expect(revealDownload(join(outside, 'secret.flac'))).toBe(false);
    expect((await handleLocalAudioRequest(new Request(`bitchord-local://track/${encodeURIComponent(join(outside, 'secret.flac'))}`))).status).toBe(404);
    expect((await handleLocalAudioRequest(new Request('bitchord-local://track/..%2Fsecret.flac'))).status).toBe(404);
  });

  it('changing the folder only affects new downloads and never moves, renames or deletes what exists', async () => {
    const before = (await saveDownload('Old Song', 'flac', AUDIO))!;
    await saveLyrics('Old Song', 'lrc', '[00:01.00]old', before);
    const snapshot = () => readdirSync(join(musicRoot, 'BitChord'), { recursive: true }).map(String).sort();
    const tree = snapshot();

    const result = setDownloadFolder(extra);
    expect(result.ok).toBe(true);
    expect(snapshot().filter((p) => !p.startsWith('cache'))).toEqual(tree.filter((p) => !p.startsWith('cache')));
    expect(readFileSync(before)).toEqual(Buffer.from(AUDIO));

    const fresh = (await saveDownload('Artist/Album/01 - New', 'flac', AUDIO))!;
    expect(fresh.startsWith(join(extra))).toBe(true);
    expect(fresh).toContain(`${join('songs', 'Artist', 'Album')}`);
    await saveLyrics('x', 'lrc', '[00:01.00]new', fresh);
    expect(await readLyrics(fresh)).toEqual({ ext: 'lrc', content: '[00:01.00]new' });
    expect(await readLyrics(before)).toEqual({ ext: 'lrc', content: '[00:01.00]old' });

    const listed = await listDownloads();
    expect(listed.map((f) => f.path).sort()).toEqual([before, fresh].sort());
    const ids = new Set(listed.map((f) => f.fileName));
    expect(ids.size).toBe(2);
    const status = downloadFolderStatus();
    expect(status.folders.map((f) => f.path)).toEqual([join(musicRoot, 'BitChord'), extra]);

    // Reset to default: the picked folder stays listed and its songs stay playable and deletable one by one.
    expect(setDownloadFolder(null).ok).toBe(true);
    expect(downloadFolderStatus().folders.length).toBe(2);
    expect(existsSync(fresh)).toBe(true);
    const playing = await handleLocalAudioRequest(new Request(`bitchord-local://track/${encodeURIComponent(fresh)}`));
    expect(playing.status).toBe(200);
    expect(await deleteDownload(fresh)).toBe(true);
    expect(existsSync(before)).toBe(true);
    const next = (await saveDownload('Newer', 'flac', AUDIO))!;
    expect(next).toBe(join(musicRoot, 'BitChord', 'songs', 'Newer.flac'));
  });

  it('refuses unusable folders and the internals of a root', () => {
    ensureAppFolders();
    expect(setDownloadFolder('relative/path')).toEqual({ ok: false, reason: 'invalid' });
    expect(setDownloadFolder(join(extra, 'nope'))).toEqual({ ok: false, reason: 'missing' });
    expect(setDownloadFolder(join(musicRoot, 'BitChord', 'songs'))).toEqual({ ok: false, reason: 'invalid' });
    expect(setDownloadFolder(42)).toEqual({ ok: false, reason: 'invalid' });
    expect(setDownloadFolder(extra).ok).toBe(true);
    expect(setDownloadFolder(join(extra, 'songs'))).toEqual({ ok: false, reason: 'invalid' });
  });

  it('keeps everything when a folder is not there: reported unavailable, nothing deleted, new downloads refused', async () => {
    setDownloadFolder(extra);
    const song = (await saveDownload('Disk Song', 'flac', AUDIO))!;
    const away = `${extra}-away`;
    renameSync(extra, away);
    try {
      const status = await listDownloadsWithStatus();
      expect(status.unavailable).toEqual([extra]);
      expect(status.files).toEqual([]);
      expect(downloadFolderStatus().currentAvailable).toBe(false);
      expect(await deleteDownload(song)).toBe(false);
      expect(await saveDownload('More', 'flac', AUDIO)).toBeNull();
      expect(existsSync(extra)).toBe(false);
    } finally {
      renameSync(away, extra);
    }
    expect(existsSync(song)).toBe(true);
    expect((await listDownloadsWithStatus()).files.map((f) => f.path)).toEqual([song]);
    mkdirSync(join(extra, 'x'), { recursive: true });
  });

  it('measures storage by type and clears only the app cache files', async () => {
    const song = (await saveDownload('A/B', 'flac', AUDIO))!;
    await saveLyrics('x', 'lrc', '[00:01.00]hello', song);
    const cache = join(musicRoot, 'BitChord', 'cache');
    writeFileSync(join(cache, 'blob.bin'), Buffer.alloc(100));
    mkdirSync(join(cache, 'keep-dir'));
    const sizes = await downloadsStorage();
    expect(sizes).toMatchObject({ songs: AUDIO.byteLength, songCount: 1, caches: 100 });
    expect(sizes.lyrics).toBeGreaterThan(0);
    expect(sizes.diskTotal).toBeGreaterThan(sizes.diskFree);
    expect(await clearCacheFolder()).toBe(100);
    expect(existsSync(join(cache, 'blob.bin'))).toBe(false);
    expect(existsSync(song)).toBe(true);
    expect(await readLyrics(song)).not.toBeNull();
  });

  it('plays each of two albums\' "01 - Intro.flac" from its own full-path URL, and old flat names still play', async () => {
    const one = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 1, 1, 1, 1]);
    const two = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 2, 2, 2, 2]);
    const a = (await saveDownload('Artist/Album A/01 - Intro', 'flac', one))!;
    const b = (await saveDownload('Artist/Album B/01 - Intro', 'flac', two))!;
    await saveDownload('Flat Old', 'flac', one);
    const bytesOf = async (url: string) => new Uint8Array(await (await handleLocalAudioRequest(new Request(url))).arrayBuffer());
    expect(await bytesOf(`bitchord-local://track/${encodeURIComponent(a)}`)).toEqual(one);
    expect(await bytesOf(`bitchord-local://track/${encodeURIComponent(b)}`)).toEqual(two);
    expect(await bytesOf('bitchord-local://track/Flat%20Old.flac')).toEqual(one);
    expect(await bytesOf(`bitchord-local://track/${encodeURIComponent(join(outside, 'x.flac'))}`)).toEqual(new Uint8Array());
  });
});
