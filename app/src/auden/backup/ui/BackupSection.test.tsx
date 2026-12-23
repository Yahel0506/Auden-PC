// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeAudenDb, openAudenDb } from '../../db/schema';
import golden from '../fixtures/android-golden.json';
import previousApp from '../fixtures/bitchord-v1.json';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const downloads = vi.hoisted(() => [] as string[]);
vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:backup-test');
vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
  downloads.push(this.download);
});

const { BackupSection } = await import('./BackupSection');
const { readHeldSettings, forgetHeldSettings } = await import('../passthrough');

let root: Root;
let host: HTMLElement;
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  downloads.length = 0;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(BackupSection)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  await closeAudenDb();
  forgetHeldSettings();
});

const button = (text: string) => [...document.querySelectorAll('button')].find((b) => (b.querySelector('span span') ?? b).textContent?.trim() === text) as HTMLButtonElement | undefined;
const settle = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

async function choose(content: unknown | string) {
  const input = host.querySelector('input[type=file]') as HTMLInputElement;
  const file = new File([typeof content === 'string' ? content : JSON.stringify(content)], 'backup.json', { type: 'application/json' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  await settle(120);
}

describe('Auden backup section', () => {
  it('requires acknowledgement before exporting settings without a phone backup', async () => {
    expect(button('Export data')?.disabled).toBe(true);
    await act(async () => (host.querySelector('input[type=checkbox]') as HTMLInputElement).click());
    expect(button('Export data')?.disabled).toBe(false);
    await act(async () => button('Export data')?.click());
    await settle();
    expect(downloads[0]).toMatch(/^auden-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(host.querySelector('[role=status]')?.textContent).toContain('Exported 0 songs');
  });

  it('previews a restore without changing data until confirmation', async () => {
    await choose(golden);
    expect(document.querySelector('[role=alertdialog]')?.textContent).toContain('This replaces the library in this computer');
    const db = await openAudenDb();
    expect(await db.count('track')).toBe(0);
    await act(async () => button('Replace and Restore')?.click());
    await settle(200);
    expect(host.textContent).toContain('Restored.');
    expect(host.textContent).toContain('Reload');
    expect(await db.count('track')).toBeGreaterThan(0);
    expect(await db.count('playlist')).toBe(2);
    expect(await db.count('listening')).toBe(2);
    expect(Object.keys(readHeldSettings()!.settings).length).toBeGreaterThan(0);
  });

  it('cancels a restore without touching the library', async () => {
    await choose(golden);
    await act(async () => button('Cancel')?.click());
    expect(document.querySelector('[role=alertdialog]')).toBeNull();
    expect(await (await openAudenDb()).count('track')).toBe(0);
  });

  it('restores a previous app backup as listening only', async () => {
    const db = await openAudenDb();
    await db.add('playlist', { id: 'sp_local_1', title: 'Mine', createdAt: 1, updatedAt: 1, pinned: false, sourceId: null, coverUrl: null });
    await choose(previousApp);
    expect(document.querySelector('[role=alertdialog]')?.textContent).toContain('only your listening history is replaced');
    await act(async () => button('Replace and Restore')?.click());
    await settle(150);
    expect(await db.count('playlist')).toBe(1);
    expect(await db.count('listening')).toBeGreaterThan(0);
  });

  it('rejects invalid and newer backups without changing data', async () => {
    await choose('{"hello":"world"}');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('doesn’t look like an Auden backup');
    await choose({ app: 'auden', version: 3 });
    expect(host.querySelector('[role=alert]')?.textContent).toContain('newer version of Auden');
    expect(await (await openAudenDb()).count('track')).toBe(0);
  });
});
