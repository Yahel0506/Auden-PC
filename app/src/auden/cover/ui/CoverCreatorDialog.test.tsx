// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newImageLayer, parseDesign, serializeDesign } from '../design';
import { renderCoverToBlob } from '../render';
import { CoverCreatorDialog, type CoverCreatorProps } from './CoverCreatorDialog';
import { initialEditorState } from './editorState';

vi.mock('../render', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../render')>()),
  renderCoverToBlob: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.mocked(renderCoverToBlob).mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function renderDialog(props: Partial<CoverCreatorProps> = {}) {
  const onSave = vi.fn<(blob: Blob, designJson: string, images: Blob[]) => void>();
  const onCancel = vi.fn<() => void>();
  act(() =>
    root.render(
      <CoverCreatorDialog open playlistTitle="Road trip" songCount={12} onSave={onSave} onCancel={onCancel} {...props} />,
    ),
  );
  return { onSave, onCancel };
}

const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error('no such element');
  act(() => (el as HTMLElement).click());
};
const layers = () => document.querySelector('[data-cover-square]')?.getAttribute('data-layers') ?? '';
const selection = () => document.querySelector('[data-testid="selection"]')?.getAttribute('data-layer-id') ?? null;

function typeInto(el: HTMLTextAreaElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function pressKey(key: string) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  });
}

describe('CoverCreatorDialog', () => {
  it('renders nothing while closed', () => {
    renderDialog({ open: false });
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('shows the five tabs, starts on Background, and starts the cover from the playlist name', () => {
    renderDialog();
    const dialog = document.querySelector('[role=dialog]');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    for (const name of ['Background', 'Text', 'Image', 'Labels', 'Stickers']) {
      expect(button(name)).not.toBeNull();
    }
    expect(button('Background')?.getAttribute('aria-pressed')).toBe('true');
    expect(layers()).toBe('text:1');
  });

  it('adds a text from the Text tab and types into it', () => {
    renderDialog();
    click(button('Text'));
    click(button('Add text'));
    expect(layers()).toBe('text:1 text:2');
    expect(selection()).toBe('2');
    const area = document.querySelector('textarea');
    expect(area).not.toBeNull();
    typeInto(area as HTMLTextAreaElement, 'Hello');
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Hello');
  });

  it('adds a sticker and then a label from their tabs', () => {
    renderDialog();
    click(button('Stickers'));
    click(document.querySelector('[data-testid="sticker-LOGO"]'));
    expect(layers()).toBe('text:1 sticker:2');
    expect(selection()).toBe('2');

    click(button('Labels'));
    click(document.querySelector('[data-testid="label-TICKET"]'));
    expect(layers()).toBe('text:1 sticker:2 label:3');
    expect(selection()).toBe('3');
  });

  it('deletes the selected layer with the Delete key', () => {
    renderDialog();
    click(button('Stickers'));
    click(document.querySelector('[data-testid="sticker-STAR"]'));
    expect(layers()).toBe('text:1 sticker:2');
    pressKey('Delete');
    expect(layers()).toBe('text:1');
    expect(selection()).toBeNull();
  });

  it('releases the selection on Escape, then leaves on the next Escape', () => {
    const { onCancel } = renderDialog();
    click(button('Stickers'));
    click(document.querySelector('[data-testid="sticker-STAR"]'));
    pressKey('Escape');
    expect(selection()).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
    pressKey('Escape');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cancels from the Cancel button', () => {
    const { onCancel } = renderDialog();
    click(button('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('offers the twelve background styles, and picking one selects it', () => {
    renderDialog();
    click(button('Style'));
    for (const name of ['Horizontal', 'Vertical', 'Radial', 'Corners', 'Solid', 'Mesh', 'Aurora', 'Sunburst', 'Stripes', 'Waves', 'Dots', 'Ripple']) {
      expect(button(name)).not.toBeNull();
    }
    click(button('Radial'));
    expect(button('Radial')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('moves the selected sticker by dragging it on the cover, and the saved design keeps the place', async () => {
    // happy-dom has no pointer capture; the gesture only needs it to be a no-op.
    const proto = Element.prototype as unknown as Record<string, unknown>;
    proto.setPointerCapture ??= () => {};
    proto.releasePointerCapture ??= () => {};
    proto.hasPointerCapture ??= () => false;
    const { onSave } = renderDialog();
    click(button('Stickers'));
    click(document.querySelector('[data-testid="sticker-STAR"]'));
    const canvas = document.querySelector('[data-cover-square] canvas') as HTMLCanvasElement;
    // The square measures 160 px here (no layout), and the sticker sits at its centre.
    const pointer = (type: string, x: number, y: number) =>
      act(() => {
        canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }));
      });
    pointer('pointerdown', 80, 80);
    pointer('pointermove', 100, 90);
    pointer('pointerup', 100, 90);
    await act(async () => {
      button('Save')?.click();
    });
    const saved = parseDesign(onSave.mock.calls[0]?.[1] ?? '');
    const sticker = saved.layers[1];
    expect(sticker?.kind).toBe('sticker');
    expect(sticker?.cx).toBeCloseTo(0.625);
    expect(sticker?.cy).toBeCloseTo(0.5625);
  });

  it('saves the cover as a picture and its design', async () => {
    const { onSave } = renderDialog();
    await act(async () => {
      button('Save')?.click();
    });
    expect(renderCoverToBlob).toHaveBeenCalledTimes(1);
    const [design, side] = vi.mocked(renderCoverToBlob).mock.calls[0] ?? [];
    expect(side).toBe(1024);
    expect(design?.layers).toHaveLength(1);

    expect(onSave).toHaveBeenCalledTimes(1);
    const [blob, json] = onSave.mock.calls[0] ?? [];
    expect(blob).toBeInstanceOf(Blob);
    const saved = parseDesign(json ?? '');
    expect(saved.layers[0]).toMatchObject({ kind: 'text', text: 'Road trip' });
  });

  it('hands over only the pictures the design still uses, renumbered from "0"', async () => {
    const start = initialEditorState('Road trip').design;
    // Two pictures are given; the design uses only the second one.
    const design = serializeDesign({ ...start, layers: [...start.layers, newImageLayer(2, '1')] });
    const kept = new Blob(['second'], { type: 'image/jpeg' });
    const { onSave } = renderDialog({ initialDesign: design, images: [new Blob(['first']), kept] });
    await act(async () => {
      button('Save')?.click();
    });
    const [, json, images] = onSave.mock.calls[0] ?? [];
    expect(images).toEqual([kept]);
    expect(images?.[0]?.type).toBe('image/jpeg');
    const saved = parseDesign(json ?? '');
    expect(saved.layers[1]).toMatchObject({ kind: 'image', blobId: '0' });
  });
});
