import { describe, expect, it } from 'vitest';
import { clampOpacity, glassCss } from './glass';

describe('glass or solid', () => {
  it('leaves the design alone at 1, thins under it, thickens over it', () => {
    expect(glassCss(false, 1)).toBe('');
    expect(glassCss(false, 0.6)).toBe(':root{--glass-keep:60%;--glass-add:0%;}');
    expect(glassCss(false, 1.5)).toBe(':root{--glass-keep:100%;--glass-add:50%;}');
    expect(clampOpacity(9)).toBe(1.5);
  });
  it('drops every blur when solid', () => {
    expect(glassCss(true, 0.6)).toContain('backdrop-filter:none');
  });
});
