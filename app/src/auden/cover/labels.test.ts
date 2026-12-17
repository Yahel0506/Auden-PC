import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LABEL_STYLES, newLabelLayer } from './design';
import { drawLabel, drawLabelPreview, labelSize } from './labels';
import { balanced, installRecording, paints } from './recordingCanvas';
import type { Surface } from './surface';

let rec: ReturnType<typeof installRecording>;

beforeEach(() => {
  rec = installRecording();
});

afterEach(() => {
  rec.restore();
});

describe('label plates', () => {
  it.each(LABEL_STYLES)('draws the %s plate with paint, leaving the context balanced', (style) => {
    drawLabel(rec.canvas(64, 64).getContext(), newLabelLayer(1, style, 'Road trip', '12 songs'), 512);
    expect(paints(rec.log).length).toBeGreaterThan(0);
    expect(balanced(rec.log)).toBe(true);
  });

  it.each(LABEL_STYLES)('sets the title on the %s plate', (style) => {
    drawLabel(rec.canvas(64, 64).getContext(), newLabelLayer(1, style, 'Road trip', '12 songs'), 512);
    expect(rec.log.some((l) => l.startsWith('fillText(Road trip,'))).toBe(true);
  });

  it('sets the second line on the ticket and the year on the sleeve', () => {
    const year = String(new Date().getFullYear());
    drawLabel(rec.canvas(64, 64).getContext(), newLabelLayer(1, 'TICKET', 'Road trip', '12 songs'), 512);
    expect(rec.log.some((l) => l.startsWith('fillText(12 songs,'))).toBe(true);
    expect(rec.log.some((l) => l.startsWith(`fillText(${year},`))).toBe(true);
    rec.log.length = 0;
    drawLabel(rec.canvas(64, 64).getContext(), newLabelLayer(1, 'SLEEVE', 'Road trip'), 512);
    expect(rec.log.some((l) => l.includes(`AUDEN  ·  ${year}`))).toBe(true);
  });

  it('ends a title too long for the plate with an ellipsis', () => {
    drawLabel(rec.canvas(64, 64).getContext(), newLabelLayer(1, 'GLASS', 'x'.repeat(80)), 512);
    expect(rec.log.some((l) => l.startsWith('fillText(') && l.includes('…'))).toBe(true);
  });

  it('draws the stamp turned three degrees, and restores the turn', () => {
    drawLabel(rec.canvas(64, 64).getContext(), newLabelLayer(1, 'STAMP', 'Road trip'), 512);
    expect(rec.log).toContain('rotate(-0.05)');
    expect(balanced(rec.log)).toBe(true);
  });

  it.each(LABEL_STYLES)('sizes the %s plate to fit its title', (style) => {
    const [w, h] = labelSize(newLabelLayer(1, style, 'Hi'), 512);
    const [wl] = labelSize(newLabelLayer(1, style, 'Hello there, friend'), 512);
    expect(w).toBeGreaterThan(0);
    expect(h).toBeGreaterThan(0);
    expect(wl).toBeGreaterThan(w);
  });

  it('draws a preview of a plate in a surface of its own, balanced', () => {
    const surface = rec.canvas(96, 96) as unknown as Surface;
    drawLabelPreview(surface, 'NEON', 'Hi');
    expect(rec.log).toContain('clearRect(0,0,96,96)');
    expect(paints(rec.log).length).toBeGreaterThan(0);
    expect(balanced(rec.log)).toBe(true);
  });
});
