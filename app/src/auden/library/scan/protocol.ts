/** Messages between the indexer (main thread) and its Worker. Everything here is structured-cloneable. */

export interface ParsedTags {
  title: string | null;
  artist: string | null;
  album: string | null;
  albumArtist: string | null;
  genre: string | null;
  year: number | null;
  trackNumber: number | null;
  discNumber: number | null;
  durationSec: number | null;
}

export interface ScanEntry {
  relPath: string;
  size: number;
  modifiedAt: number;
  /** Null when the tags could not be read: the file is still indexed, named after its file name. */
  tags: ParsedTags | null;
  /** Key of the cover in `local_art` (the cover itself travels in the batch's `art`). */
  artKey: string | null;
}

export interface SongCover {
  relPath: string;
  artKey: string | null;
}

export interface ScanArt {
  key: string;
  bytes: ArrayBuffer;
  mime: string;
}

export type ScanSource =
  | { kind: 'dir'; handle: FileSystemDirectoryHandle }
  /**
   * Firefox: files from `<input webkitdirectory>`, already keyed by their path inside the folder (the main thread
   * reads `webkitRelativePath`; it is not relied on to survive being posted to a Worker).
   */
  | { kind: 'files'; files: Array<{ relPath: string; file: File }> }
  /** The desktop app: already listed, and read from these addresses. [covers]: the picture beside the songs of a folder. */
  | { kind: 'urls'; files: Array<{ relPath: string; url: string; size: number; modifiedAt: number }>; covers: Record<string, FolderCover>; errors: string[] };

/** The picture beside the songs of a folder. [key]: what it is kept under, another when the picture changes. */
export interface FolderCover {
  url: string;
  key: string;
}

/** What the index already holds of a file. */
export interface KnownSong {
  relPath: string;
  size: number;
  modifiedAt: number;
  album: string | null;
  artKey: string | null;
}

export interface ScanRequest {
  type: 'scan';
  scanId: number;
  source: ScanSource;
  /** What the index already holds for this root. Unchanged files are not parsed again. */
  known: KnownSong[];
  /** Read every file again: the index was made by an app that read less of them ([SCAN_VERSION]). */
  reread: boolean;
}

export type ScanMessage =
  /** [found] audio files so far; [total] is null until the whole folder is listed, then [seen] of them were looked at. */
  | { type: 'progress'; scanId: number; found: number; total: number | null; seen: number; parsed: number }
  /** [covers]: songs that are as they were but for their picture. */
  | { type: 'batch'; scanId: number; entries: ScanEntry[]; art: ScanArt[]; covers: SongCover[] }
  | {
      type: 'done';
      scanId: number;
      /** Every audio file the walk saw. */
      seen: string[];
      /** False when any folder or file could not be walked: nothing may be treated as gone then. */
      complete: boolean;
      errors: string[];
      /** Stopped by the listener: not a failure. */
      cancelled?: boolean;
    };
