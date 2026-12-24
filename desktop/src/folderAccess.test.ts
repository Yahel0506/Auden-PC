import { describe, expect, it, vi } from 'vitest';
import { allowPickedFolders, restorePickedFolders } from './folderAccess';

type Listener = (event: unknown, details: { origin: string; isDirectory: boolean; path: string }, callback: (action: string) => void) => void;

describe('sensitive folders', () => {
  const answer = (details: Parameters<Listener>[1]) => {
    let listener: Listener | undefined;
    allowPickedFolders({ on: (_name: string, l: Listener) => (listener = l) } as never, 'app://bitchord');
    const callback = vi.fn();
    listener!({}, details, callback);
    // Always answered: silence is what leaves the picker hanging.
    expect(callback).toHaveBeenCalledTimes(1);
    return callback.mock.calls[0]![0];
  };
  it('gives our page the folder the listener picked', () => {
    expect(answer({ origin: 'app://bitchord/', isDirectory: true, path: '/home/a/Downloads' })).toBe('allow');
    expect(answer({ origin: 'app://bitchord', isDirectory: true, path: '/home/a' })).toBe('allow');
  });
  it('asks for the folders again with the rights of a click, and survives a page that fails', async () => {
    const executeJavaScript = vi.fn().mockRejectedValue(new Error('gone'));
    await expect(restorePickedFolders({ executeJavaScript })).resolves.toBeUndefined();
    expect(executeJavaScript).toHaveBeenCalledWith(expect.stringContaining('__audenRestoreFolders'), true);
  });
  it('refuses any other page, and files', () => {
    expect(answer({ origin: 'https://example.com/', isDirectory: true, path: '/home/a' })).toBe('deny');
    expect(answer({ origin: 'app://bitchord/', isDirectory: false, path: '/home/a/x' })).toBe('deny');
  });
});
