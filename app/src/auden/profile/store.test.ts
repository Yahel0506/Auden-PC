import { describe, expect, it } from 'vitest';
import { MAX_NAME, partyName, sharablePhoto, useProfile } from './store';

describe('the Auden profile', () => {
  it('keeps a chosen name, cut to the party limit, and falls back to the placeholder', () => {
    useProfile.getState().setName('  Ana  ');
    expect(partyName(useProfile.getState())).toBe('Ana');
    useProfile.getState().setName('x'.repeat(200));
    expect(useProfile.getState().name).toHaveLength(MAX_NAME);
    useProfile.getState().setName('   ');
    expect(partyName(useProfile.getState())).toBeNull();
  });
  it('never sends a picture that is only on this computer', () => {
    expect(sharablePhoto({ photo: 'data:image/jpeg;base64,x' })).toBeNull();
    expect(sharablePhoto({ photo: 'https://example.com/a.jpg' })).toBe('https://example.com/a.jpg');
  });
});
