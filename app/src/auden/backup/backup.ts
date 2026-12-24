import { LIBRARY_RESTORED, librarySync } from '../connect/link/sync';
import { openAudenDb } from '../db/schema';
import { artKeyFromUrl } from '../library/scan/diff';
import { drawMosaics, MOSAICS_PENDING } from './mosaics';
import { coverImagePrefix, isCustomCover, isReplayCover } from '../playlists/store';
import { buildBackup, readSnapshot, selfCheck, type ExportReport, type Snapshot } from './export';
import { suggestedBackupName, type BackupFile, type PcCover } from './format';
import { importBackup, isBitChord, type ImportSummary } from './import';
import { phonePlaylistId } from './ids';
import { readHeldExtras, readHeldOffline, readHeldSettings } from './passthrough';
import { applyNickname, applySettings, currentDjSets, currentNickname, currentSettings } from './settingsMap';

/**
 * A backup, whole: the library and the listening (export.ts, import.ts) with the settings of the app around them
 * (settingsMap.ts). A file from here restores on the phone as one of its own, and the other way round.
 */

/** Pictures past this stay behind: the file is read whole into memory on both sides. */
const MAX_COVER_BYTES = 16 * 1024 * 1024;

function base64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let text = '';
  for (let i = 0; i < view.length; i += 0x8000) text += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(text);
}

/** The covers the listener made here, with the pictures they are made of; mosaics are drawn again (drawMosaics). */
async function readCovers(playlists: Snapshot['playlists']): Promise<PcCover[]> {
  const own = playlists.filter((p) => isCustomCover(p.coverUrl) || isReplayCover(p.coverUrl));
  if (!own.length) return [];
  const db = await openAudenDb();
  const covers: PcCover[] = [];
  let size = 0;
  for (const p of own) {
    const prefix = coverImagePrefix(p.id);
    const [cover, inside] = await Promise.all([
      db.get('local_art', artKeyFromUrl(p.coverUrl)!),
      p.coverDesign ? db.getAll('local_art', IDBKeyRange.bound(prefix, `${prefix}\uffff`)) : [],
    ]);
    if (!cover) continue;
    const rows = [cover, ...inside];
    size += rows.reduce((n, r) => n + r.bytes.byteLength, 0);
    if (size > MAX_COVER_BYTES) break;
    covers.push({ playlistId: phonePlaylistId(p.id), coverUrl: p.coverUrl!, ...(p.coverDesign && { design: p.coverDesign }), pictures: rows.map((r) => ({ key: r.key, mime: r.mime, data: base64(r.bytes) })) });
  }
  return covers;
}

/** The backup as text, its suggested name and what it holds and leaves out. */
export async function exportBackup(versionName = 'web'): Promise<{ text: string; name: string; report: ExportReport }> {
  const snapshot = await readSnapshot();
  const held = readHeldSettings();
  const heldExtras = readHeldExtras();
  const { file, report } = buildBackup(snapshot, held, {
    versionName,
    heldOffline: readHeldOffline(),
    heldExtras,
    settings: currentSettings(held?.settings ?? {}),
    nickname: currentNickname() || heldExtras.listenTogether?.nickname,
    djSets: currentDjSets(),
    covers: await readCovers(snapshot.playlists),
  });
  const problems = selfCheck(file);
  // Better no file than one the phone would refuse, or one that makes it lose a song's place in a playlist.
  if (problems.length) throw new Error(`The backup was not written: ${problems.join('; ')}.`);
  // Android pretty-prints; so does this, so the two read alike in a diff.
  return { text: JSON.stringify(file, null, 2), name: suggestedBackupName(), report };
}

/** Restores [file] and, once its library is in, the settings it carries. Throws, having changed nothing, if it fails. */
export async function restoreBackup(file: BackupFile): Promise<ImportSummary> {
  const summary = await importBackup(file);
  // An earlier app's file is only its listening, as on the phone.
  if (isBitChord(file)) return summary;
  applySettings(file.settings, file.pc?.djSets);
  if (file.listenTogether) applyNickname(file.listenTogether.nickname);
  // Once now and once more at the next start, where the network may have what it did not have here.
  localStorage.setItem(MOSAICS_PENDING, '1');
  // To a linked phone this is what the library is now, not a list of things removed one by one.
  await librarySync().forget({ asOfNow: true });
  window.dispatchEvent(new Event(LIBRARY_RESTORED));
  await drawMosaics();
  return summary;
}
