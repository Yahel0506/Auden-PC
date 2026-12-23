// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Dialog, DialogButton } from './Dialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('Dialog frame', () => {
  it('keeps the title and the buttons out of the scrolling body, and caps the card at the viewport', () => {
    act(() =>
      root.render(
        <Dialog
          title="New playlist"
          description="Describe it."
          actions={<DialogButton tone="primary">Create</DialogButton>}
          onClose={() => {}}
        >
          <p>Field</p>
        </Dialog>,
      ),
    );
    const card = document.querySelector<HTMLElement>('[role=dialog]')!;
    expect(card.className).toContain('max-h-[calc(100vh-96px)]');
    const title = card.querySelector('h2')!;
    const body = card.querySelector<HTMLElement>('.overflow-y-auto')!;
    const footer = card.querySelector<HTMLElement>('button:last-of-type')!;
    expect(body.className).toContain('min-h-0');
    expect(body.contains(title)).toBe(false);
    expect(body.textContent).toContain('Describe it.');
    expect(body.textContent).toContain('Field');
    expect(body.contains(footer)).toBe(false);
    expect(footer.textContent).toBe('Create');
  });

  it('sits beside the modal scrim (portalled to the body, above the page chrome)', () => {
    act(() => root.render(<Dialog title="T" actions={null} onClose={() => {}} />));
    const card = document.querySelector('[role=dialog]')!;
    const layer = card.parentElement!;
    expect(layer.className).toContain('z-(--z-modal)');
    expect(layer.parentElement).toBe(document.body);
    // Around the card, the scrim would be what its glass sees instead of the page.
    expect(layer.querySelector('[data-popup-scrim]')!.contains(card)).toBe(false);
  });
});
