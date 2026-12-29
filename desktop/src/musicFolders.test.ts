import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ListedMusic, MusicFolders } from './musicFolders';

const coversOf = (listed: ListedMusic) => Object.fromEntries(Object.entries(listed.covers).map(([folder, cover]) => [folder, cover.relPath]));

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
    expect(coversOf(listed)).toEqual({ 'R.E.M./Out of Time?': 'R.E.M./Out of Time?/cover.jpg', 'Solo/Disco': 'Solo/Disco/foto.png' });
    expect(listed.errors).toEqual([]);
  });

  it('finds the picture of each record, on its discs too, and the words beside the songs', async () => {
    put('M/.5: The Gray Chapter/...And Justice.flac');
    put('M/A/Álbum/01 - Uno.flac');
    put('M/A/Álbum/01 - Uno.lrc');
    put('M/A/Álbum/Letras/02 - Dos.ttml');
    put('M/A/Álbum/back cover.jpg');
    put('M/A/Álbum/album.jpg');
    put('M/A/Álbum/CD 2/01.flac');
    put('M/A/Álbum/Extras/01.flac');
    put('M/B/Folder Name/1.flac');
    put('M/B/Folder Name/Folder name.png');
    put('M/B/Folder Name/other.png');
    put('M/C/D/1.flac');
    put('M/C/D/one.png');
    put('M/C/D/two.png');
    await folders.add(join(top, 'M'), 'm');
    const listed = (await folders.list('m'))!;
    expect(listed.files.map((f) => f.relPath)).toContain('.5: The Gray Chapter/...And Justice.flac');
    expect(coversOf(listed)).toEqual({ 'A/Álbum': 'A/Álbum/album.jpg', 'A/Álbum/CD 2': 'A/Álbum/album.jpg', 'B/Folder Name': 'B/Folder Name/Folder name.png' });
    expect(listed.lyrics).toEqual({ 'A/Álbum': ['A/Álbum/01 - Uno.lrc', 'A/Álbum/Letras/02 - Dos.ttml'] });
    expect(await folders.fileAt('m/A/Álbum/01 - Uno.lrc')).toMatchObject({ mime: 'text/plain' });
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
    put('Música/secreto.pdf');
    put('fuera.mp3');
    await folders.add(join(top, 'Música'), 'm');
    expect(await folders.fileAt('m/Artista/b c?.mp3')).toMatchObject({ mime: 'audio/mpeg', sizeBytes: 4 });
    for (const bad of ['m/secreto.pdf', 'm/../fuera.mp3', 'x/Artista/b c?.mp3', 'm', 'm/', 'm/Artista']) expect(await folders.fileAt(bad)).toBeNull();
  });
});
