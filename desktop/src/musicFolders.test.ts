import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MusicFolders } from './musicFolders';

let top: string;
let folders: MusicFolders;
const put = (path: string, body = 'x') => {
  mkdirSync(join(top, path, '..'), { recursive: true });
  writeFileSync(join(top, path), body);
};
beforeEach(() => {
  top = mkdtempSync(join(tmpdir(), 'auden-music-'));
  folders = new MusicFolders(() => join(top, 'config', 'music-folders.json'));
});
afterEach(() => rmSync(top, { recursive: true, force: true }));

describe('a folder of music on this computer', () => {
  it('is read whole: artists, albums, names of any kind and what is reached by a link', async () => {
    put('Música/Mägo de Oz/Gaia/01.FLAC');
    put('Música/R.E.M./Out of Time?/01.flac');
    put('Música/R.E.M./Out of Time?/cover.jpg');
    put('Música/Solo/Disco/a.opus');
    put('Música/Solo/Disco/foto.png');
    put('Música/Solo/Disco/notas.txt');
    put('Música/.Trash/viejo.mp3');
    put('Música/Solo/Disco/._a.opus');
    put('Otro/Enlazado/b.mp3');
    symlinkSync(join(top, 'Otro/Enlazado'), join(top, 'Música/Enlazado'));
    symlinkSync(join(top, 'Música'), join(top, 'Música/Vuelta'));
    symlinkSync(join(top, 'no-está.mp3'), join(top, 'Música/roto.mp3'));
    expect(await folders.add(join(top, 'Música'), 'm')).toEqual({ id: 'm', name: 'Música' });
    const listed = (await folders.list('m'))!;
    expect(listed.files.map((f) => f.relPath).sort()).toEqual(['Enlazado/b.mp3', 'Mägo de Oz/Gaia/01.FLAC', 'R.E.M./Out of Time?/01.flac', 'Solo/Disco/a.opus']);
    expect(listed.covers).toEqual({ 'R.E.M./Out of Time?': 'R.E.M./Out of Time?/cover.jpg', 'Solo/Disco': 'Solo/Disco/foto.png' });
    expect(listed.errors).toEqual([]);
  });

  it('is remembered, and is not taken twice', async () => {
    put('Música/a.mp3');
    put('Música/Artista/b.mp3');
    await folders.add(join(top, 'Música'), 'm');
    expect(await folders.add(join(top, 'Música/Artista'), 'n')).toEqual({ taken: 'm' });
    const again = new MusicFolders(() => join(top, 'config', 'music-folders.json'));
    expect(await again.there(['m', 'n'])).toEqual({ m: true, n: false });
    again.remove('m');
    expect(await again.list('m')).toBeNull();
  });

  it('gives only its songs and pictures', async () => {
    put('Música/Artista/b c?.mp3', 'song');
    put('Música/secreto.txt');
    put('fuera.mp3');
    await folders.add(join(top, 'Música'), 'm');
    expect(await folders.fileAt('m/Artista/b c?.mp3')).toMatchObject({ mime: 'audio/mpeg', sizeBytes: 4 });
    for (const bad of ['m/secreto.txt', 'm/../fuera.mp3', 'x/Artista/b c?.mp3', 'm', 'm/', 'm/Artista']) expect(await folders.fileAt(bad)).toBeNull();
  });
});
