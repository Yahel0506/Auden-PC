import { tracks } from '../db/dao';
import { TrackOrigin, type TrackRow } from '../db/schema';
import { IdentStatus } from './identify/identifier';

/**
 * Unlinks a local song from the YouTube Music song it was matched to (Android 2.1: "Unlink a wrong match").
 *
 * The pair is vetoed on the file's row, so neither identification nor the metadata matcher relates them again.
 * A file row that is only a file becomes a local-only song. A row that is also the streamed song (it holds a
 * YouTube id of its own) keeps the streamed song, with its likes, playlists and history, and the file moves to a
 * row of its own. Returns the undo, which puts every row back as it was; null when there is no link to undo.
 */
export async function unlinkMatch(rowId: number): Promise<(() => Promise<void>) | null> {
  const row = await tracks.get(rowId);
  if (!row?.localUri || !row.videoId) return null;
  const rejectedVideoIds = [...new Set([...(row.rejectedVideoIds ?? []), row.videoId])];
  const vetoedFile = {
    videoId: null,
    identStatus: IdentStatus.REJECTED,
    identSource: null,
    suggestedVideoId: null,
    suggestedTitle: null,
    suggestedArtist: null,
    identifiedAt: Date.now(),
    rejectedVideoIds,
  };

  if (row.origin === TrackOrigin.LOCAL) {
    await tracks.put({ ...row, ...vetoedFile, id: rowId });
    return async () => {
      await tracks.put(row as TrackRow & { id: number });
    };
  }

  // The row is also the streamed song: the streamed song keeps the row (and its file leaves it first, freeing the
  // unique localUri), the file gets a row of its own.
  await tracks.put({ ...row, id: rowId, localUri: null, path: null, folder: null, sizeBytes: null, modifiedAt: null });
  let fileRowId: number;
  try {
    const { id: _id, ...fileFields } = row;
    fileRowId = await tracks.add({
      ...fileFields,
      ...vetoedFile,
      spotifyId: null,
      isrc: null,
      origin: TrackOrigin.LOCAL,
    });
  } catch (error) {
    await tracks.put(row as TrackRow & { id: number });
    throw error;
  }
  return async () => {
    await tracks.remove(fileRowId);
    await tracks.put(row as TrackRow & { id: number });
  };
}
