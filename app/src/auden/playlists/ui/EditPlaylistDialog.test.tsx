// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistRow } from '@/auden/db/schema';
import { EditPlaylistDialog } from './EditPlaylistDialog';

vi.mock('../store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../store')>()),
  setPlaylistDetails: vi.fn(async () => true),
  setPlaylistCover: vi.fn(async () => true),
  getCoverDesign: vi.fn(async () => undefined),
  getCoverImages: vi.fn(async () => []),
  setCoverImages: vi.fn(async () => true),
}));
vi.mock('../covers', () => ({ refreshCoverFor: vi.fn(async () => undefined) }));
// The creator is a large module; the test only checks what the editor hands it and takes back.
vi.mock('@/auden/cover/ui/CoverCreatorDialog', async () => {
  const React = await import('react');
  return {
    CoverCreatorDialog: (props: {
      open: boolean;
      playlistTitle: string;
      songCount: number;
      initialDesign?: string;
      images?: Blob[];
      onSave(blob: Blob, design: string, images: Blob[]): void;
    }) =>
      props.open
        ? React.createElement(
            'div',
            {
              'data-testid': 'creator',
              'data-title': props.playlistTitle,
              'data-count': String(props.songCount),
              'data-design': props.initialDesign ?? '',
              'data-images': String(props.images?.length ?? 0),
            },
            React.createElement('button', { type: 'button', onClick: () => props.onSave(new Blob(['png'], { type: 'image/png' }), '{"d":2}', [new Blob(['pic'])]) }, 'stub save'),
          )
        : null,
  };
});

import { getCoverDesign, getCoverImages, setCoverImages, setPlaylistCover, setPlaylistDetails } from '../store';
import { refreshCoverFor } from '../covers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const plain: PlaylistRow = { id: 'local:playlist:p1', title: 'Road', createdAt: 1, updatedAt: 1, pinned: false, sourceId: null, coverUrl: null };
const own: PlaylistRow = {
  ...plain,
  note: 'For the drive.',
  coverUrl: `auden-art://${encodeURIComponent('playlist:local:playlist:p1:custom-abc123')}`,
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.mocked(setPlaylistDetails).mockClear();
  vi.mocked(setPlaylistCover).mockClear();
  vi.mocked(refreshCoverFor).mockClear();
  vi.mocked(getCoverDesign).mockClear();
  vi.mocked(getCoverImages).mockClear();
  vi.mocked(setCoverImages).mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (playlist: PlaylistRow, onClose = vi.fn()) => {
  act(() => root.render(<EditPlaylistDialog playlist={playlist} cover={null} songCount={3} onClose={onClose} />));
  return onClose;
};
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const nameField = () => document.querySelector<HTMLInputElement>('input[type=text], input:not([type])')!;
const noteField = () => document.querySelector<HTMLTextAreaElement>('textarea')!;
const click = (el: Element | undefined) => act(() => (el as HTMLElement).click());
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('EditPlaylistDialog', () => {
  it('shows the title, the name, the description and the cover rows', () => {
    render({ ...plain, note: 'What it is for' });
    expect(document.querySelector('h2')?.textContent).toBe('Edit playlist');
    expect(nameField().value).toBe('Road');
    expect(noteField().value).toBe('What it is for');
    expect(noteField().placeholder).toBe('What it is for, who it is for…');
    expect(button('Choose a photo')).toBeDefined();
    expect(button('Create cover')).toBeDefined();
  });

  it('shows Remove cover only when the cover is the listener’s own', () => {
    render(plain);
    expect(button('Remove cover')).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(host);
    render(own);
    expect(button('Remove cover')).toBeDefined();
  });

  it('Save keeps the edited name and description and closes', async () => {
    const onClose = render(plain);
    type(nameField(), '  Night Road ');
    type(noteField(), 'For late drives');
    await act(async () => click(button('Save')));
    expect(setPlaylistDetails).toHaveBeenCalledWith('local:playlist:p1', { title: '  Night Road ', note: 'For late drives' });
    expect(onClose).toHaveBeenCalled();
  });

  it('Save waits for an edit to the name or the description', () => {
    render(plain);
    expect(button('Save')!.disabled).toBe(true);
  });

  it('Save is off while the name is blank, and nothing is written', async () => {
    render(plain);
    type(nameField(), '   ');
    expect(button('Save')!.disabled).toBe(true);
    await act(async () => click(button('Save')));
    expect(setPlaylistDetails).not.toHaveBeenCalled();
  });

  it('Remove takes the listener’s cover off and brings the mosaic back', async () => {
    render(own);
    await act(async () => click(button('Remove cover')));
    expect(setPlaylistCover).toHaveBeenCalledWith('local:playlist:p1', null);
    expect(refreshCoverFor).toHaveBeenCalledWith('local:playlist:p1');
  });

  it('Create cover opens the creator with the saved design', async () => {
    vi.mocked(getCoverDesign).mockResolvedValueOnce('{"layers":[]}');
    render(plain);
    await act(async () => click(button('Create cover')));
    expect(getCoverDesign).toHaveBeenCalledWith('local:playlist:p1');
  });

  it('Create cover opens the creator with the name, the count, the saved design and pictures; saving keeps both', async () => {
    const picture = new Blob(['old'], { type: 'image/png' });
    vi.mocked(getCoverDesign).mockResolvedValueOnce('{"d":1}');
    vi.mocked(getCoverImages).mockResolvedValueOnce([picture]);
    render({ ...plain, title: 'Road' });
    type(nameField(), 'Road trip');
    await act(async () => click(button('Create cover')));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const creator = document.querySelector('[data-testid=creator]');
    expect(creator?.getAttribute('data-title')).toBe('Road trip');
    expect(creator?.getAttribute('data-count')).toBe('3');
    expect(creator?.getAttribute('data-design')).toBe('{"d":1}');
    expect(creator?.getAttribute('data-images')).toBe('1');

    await act(async () => click(document.querySelector('[data-testid=creator] button') ?? undefined));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(vi.mocked(setPlaylistCover)).toHaveBeenCalledWith(plain.id, expect.any(Blob), '{"d":2}');
    expect(vi.mocked(setCoverImages)).toHaveBeenCalledWith(plain.id, [expect.any(Blob)]);
    expect(document.querySelector('[data-testid=creator]')).toBeNull();
  });
});
