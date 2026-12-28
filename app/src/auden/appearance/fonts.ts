/*
 * The app's typeface: one of the phone's own faces (AppFonts.kt), the system's, or a file of the listener's
 * (CustomFonts.kt), which is kept in this app's own storage and nowhere else.
 */
import { create } from 'zustand';

export const DEFAULT_FONT = 'inter';
const FALLBACK = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export interface BuiltInFont {
  id: string;
  /** Null for the system's, which is named in the listener's language. */
  name: string | null;
  /** The ground it is shown on, then the blobs melted into it. */
  colours: readonly [string, string, string, string];
}

export const BUILT_IN_FONTS: readonly BuiltInFont[] = [
  { id: 'system', name: null, colours: ['#8D919A', '#C8D2DE', '#A1ADC0', '#E4E9F0'] },
  { id: 'inter', name: 'Inter', colours: ['#7B90D6', '#97DCFF', '#AA97FF', '#7AABFF'] },
  { id: 'google_sans', name: 'Google Sans', colours: ['#73A999', '#ABF5C7', '#70DBD0', '#DCF7A0'] },
  { id: 'google_sans_flex', name: 'Sans Flex', colours: ['#DC9676', '#FFE29D', '#FFAA95', '#FFC26E'] },
  { id: 'outfit', name: 'Outfit', colours: ['#9781D1', '#DBBFFF', '#FFAAE7', '#A2ABFF'] },
  { id: 'plus_jakarta_sans', name: 'Plus Jakarta Sans', colours: ['#719FB1', '#A3F5EB', '#81C2FF', '#73DCD7'] },
  { id: 'playfair_display', name: 'Playfair Display', colours: ['#BD7B8D', '#FFCCB4', '#FF92A3', '#E596C2'] },
  { id: 'poppins', name: 'Poppins', colours: ['#CA80B3', '#FFC6E5', '#FFA0B5', '#CCA0FF'] },
  { id: 'space_mono', name: 'Space Mono', colours: ['#96A976', '#F0F7AA', '#ABE595', '#F7DC8C'] },
];
const FAMILY: Record<string, string> = { google_sans_flex: 'Google Sans Flex' };
const IMPORTED_COLOURS: ReadonlyArray<BuiltInFont['colours']> = [
  ['#8686BE', '#C0CEFF', '#D7B5FF', '#95DCFC'],
  ['#B2867C', '#FFD8C3', '#FFADA0', '#F7CD97'],
  ['#789B97', '#C6F5E3', '#97DBE5', '#B7E8AA'],
  ['#9F80B1', '#F5D0FF', '#FFB7D7', '#B5ABFF'],
];
export const importedColours = (index: number) => IMPORTED_COLOURS[index % IMPORTED_COLOURS.length]!;

const CUSTOM = 'custom:';
export const isCustomFont = (id: string): boolean => id.startsWith(CUSTOM);
/** What was saved, as one of today's: 'default' was the only other face there was. */
export const fontId = (saved: unknown): string =>
  typeof saved !== 'string' ? DEFAULT_FONT : isCustomFont(saved) || BUILT_IN_FONTS.some((f) => f.id === saved) ? saved : DEFAULT_FONT;

const quoted = (name: string) => `'${name.replace(/['\\]/g, '')}'`;

/** The family list [id] is written with; Inter stands in for whatever a face does not have. */
export function fontStack(id: string): string {
  if (id === 'system') return FALLBACK;
  const name = isCustomFont(id) ? `Auden ${id}` : (FAMILY[id] ?? BUILT_IN_FONTS.find((f) => f.id === id)?.name ?? 'Inter');
  return id === DEFAULT_FONT ? `'Inter', ${FALLBACK}` : `${quoted(name)}, 'Inter', ${FALLBACK}`;
}

export function applyFont(id: string): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (id === DEFAULT_FONT) root.style.removeProperty('--font-family');
  else root.style.setProperty('--font-family', fontStack(id));
}

// ---- The listener's own ----------------------------------------------------------------------------------------

export const MAX_FONT_BYTES = 30 * 1024 * 1024;

export interface ImportedFont {
  id: string;
  name: string;
  addedAt: number;
}
interface StoredFont extends ImportedFont {
  bytes: ArrayBuffer;
}

/** What a file is by its first bytes, whatever it was called; null when it is no font this app can read. */
export function fontKind(bytes: ArrayBuffer): 'ttf' | 'otf' | 'woff' | 'woff2' | null {
  if (bytes.byteLength < 12) return null;
  switch (new DataView(bytes).getUint32(0)) {
    case 0x00010000:
    case 0x74727565:
      return 'ttf';
    case 0x4f54544f:
      return 'otf';
    case 0x774f4646:
      return 'woff';
    case 0x774f4632:
      return 'woff2';
    default:
      return null;
  }
}

/** Whether an unpacked font carries its weights in one file: a list of tables with `fvar` in it. */
export function isVariableFont(bytes: ArrayBuffer): boolean {
  const kind = fontKind(bytes);
  if (kind !== 'ttf' && kind !== 'otf') return false;
  const view = new DataView(bytes);
  const tables = view.getUint16(4);
  for (let i = 0; i < tables && 12 + 16 * i + 4 <= bytes.byteLength; i++) if (view.getUint32(12 + 16 * i) === 0x66766172) return true;
  return false;
}

/** The name it is shown by; never empty. */
export const fontName = (file: string): string =>
  file
    .replace(/\.[^.]*$/, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 60) || 'Font';

const DB = 'auden-fonts';
const STORE = 'fonts';

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((done, fail) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
  } finally {
    db.close();
  }
}

/** Ready to be written in. A single cut is declared once, as Regular, so that the page thickens it for bold. */
async function face(font: Pick<StoredFont, 'id' | 'bytes'>): Promise<FontFace> {
  const loaded = new FontFace(`Auden ${font.id}`, font.bytes, { weight: isVariableFont(font.bytes) ? '100 900' : '400' });
  return loaded.load();
}

interface FontsState {
  imported: ImportedFont[];
  /** Reads the imported ones, once. */
  load: () => Promise<void>;
  /** Takes a file in and answers its id, or null when it is not a font. */
  add: (file: File) => Promise<string | null>;
  remove: (id: string) => Promise<void>;
}

let loading: Promise<void> | null = null;
const faces = new Map<string, FontFace>();

export const useFonts = create<FontsState>()((set, get) => ({
  imported: [],
  load: () =>
    (loading ??= (async () => {
      if (typeof indexedDB === 'undefined' || typeof FontFace === 'undefined') return;
      const stored = await run<StoredFont[]>('readonly', (store) => store.getAll()).catch(() => []);
      const imported: ImportedFont[] = [];
      for (const font of stored.sort((a, b) => a.addedAt - b.addedAt)) {
        try {
          const ready = await face(font);
          document.fonts.add(ready);
          faces.set(font.id, ready);
          imported.push({ id: font.id, name: font.name, addedAt: font.addedAt });
        } catch {
          // Unreadable now: it is not offered.
        }
      }
      set({ imported });
    })()),
  add: async (file) => {
    if (file.size > MAX_FONT_BYTES) return null;
    try {
      const bytes = await file.arrayBuffer();
      if (!fontKind(bytes)) return null;
      const font: StoredFont = { id: `${CUSTOM}${crypto.randomUUID()}`, name: fontName(file.name), addedAt: Date.now(), bytes };
      const ready = await face(font);
      await run('readwrite', (store) => store.put(font));
      document.fonts.add(ready);
      faces.set(font.id, ready);
      set({ imported: [...get().imported, { id: font.id, name: font.name, addedAt: font.addedAt }] });
      return font.id;
    } catch {
      return null;
    }
  },
  remove: async (id) => {
    await run('readwrite', (store) => store.delete(id)).catch(() => undefined);
    const gone = faces.get(id);
    if (gone) document.fonts.delete(gone);
    faces.delete(id);
    set({ imported: get().imported.filter((f) => f.id !== id) });
  },
}));
