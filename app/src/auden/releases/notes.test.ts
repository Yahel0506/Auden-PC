import { describe, expect, it } from 'vitest';
import { parseChangelog, releaseNotes, releaseVersions } from './notes';

describe('the changelog that comes with the app', () => {
  it('has every version, newest first, and this one', () => {
    expect(releaseVersions.slice(-3)).toEqual(['0.2.1', '0.2.0', '0.1.0']);
    expect(releaseVersions).toContain(__APP_VERSION__.replace(/-.*$/, ''));
  });

  it('is read in the app’s language, in English where there is none, without how to install it', () => {
    expect(releaseNotes('0.2.0', 'es')?.sections.map((s) => s.title)).toEqual(['Reproductor', 'Diseño', 'Biblioteca', 'Tus dispositivos']);
    expect(releaseNotes('0.2.0', 'de')?.sections[0]?.title).toBe('Player');
    expect(releaseNotes('0.2.0-beta1', 'en')?.sections).toHaveLength(4);
    expect(releaseNotes('9.9.9')).toBeNull();
  });

  it('is split at its sections, with how many entries each holds', () => {
    expect(parseChangelog('Hello.\n\n## Player\n- One\n- Two\n\n## Other\nText')).toEqual({
      intro: 'Hello.',
      sections: [{ title: 'Player', body: '- One\n- Two', entries: 2 }, { title: 'Other', body: 'Text', entries: 0 }],
    });
  });
});
