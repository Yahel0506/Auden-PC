// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { needsAlias, readable } from './names';
import { catalog, downloadPack, offlineClip, packReady, type PackLine, type PackStore, withoutNames } from './offlineVoice';
import { wavBlob } from './voice';

function memory(): PackStore {
  const packs = new Map<string, PackLine[]>();
  return { read: async (l) => packs.get(l) ?? [], write: async (l, p) => void packs.set(l, [...p]) };
}

const spoken = async () => ({ clip: { blob: wavBlob(new Float32Array(2400).fill(0.5)), durationMs: 100, envelope: new Float32Array(120) } });

describe('the voice without internet', () => {
  it('keeps only what names nothing', () => {
    expect(withoutNames('Buenas noches a todos. Va {artist}.')).toBe('Buenas noches a todos.');
    expect(withoutNames('Va {artist}.')).toBeNull();
    for (const language of ['es', 'en'] as const) {
      const all = catalog(language);
      expect(all.length).toBeGreaterThan(60);
      expect(all.some((l) => l.text.includes('{'))).toBe(false);
    }
  });

  it('downloads once and then greets and announces from the pack', async () => {
    const store = memory();
    let asked = 0;
    const speak = async () => (asked++, spoken());
    expect(await downloadPack('es', undefined, { store, speak })).toEqual({ done: catalog('es').length });
    expect(await packReady('es', store)).toBe(true);
    const first = asked;
    await downloadPack('es', undefined, { store, speak });
    expect(asked).toBe(first);
    const open = await offlineClip('es', { type: 'favorites' }, { match: false, opening: true, hour: 9, rand: () => 0, store });
    // Two lines and a fifth of a second between them.
    expect(open!.clip.durationMs).toBe(400);
    expect(await offlineClip('en', { type: 'favorites' }, { match: false, opening: false, hour: 9, store })).toBeNull();
  });

  it('stops at a refused key', async () => {
    expect(await downloadPack('es', undefined, { store: memory(), speak: async () => ({ failed: 'no_credit' as const }) })).toEqual({ failed: 'no_credit' });
  });

  it('says a name in another script as MusicBrainz writes it in Latin', async () => {
    expect(needsAlias('Sigur Rós')).toBe(false);
    const fetchImpl = (async () => new Response(JSON.stringify({ artists: [{ 'sort-name': 'BTS' }] }))) as typeof fetch;
    expect(await readable('Va 방탄소년단.', ['방탄소년단'], fetchImpl)).toBe('Va BTS.');
  });
});
