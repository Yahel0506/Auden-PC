import { describe, expect, it } from 'vitest';
import en from '@/auden/backup/ui/messages/en.json';
import es from '@/auden/backup/ui/messages/es.json';
import { playbackErrorText } from './errorText';
import { CLIP_GONE, FILE_UNAVAILABLE } from './source';

describe('playbackErrorText', () => {
  it('says the reasons it knows and leaves the rest alone', () => {
    const said = [en['playback_error.file_unavailable'], es['playback_error.file_unavailable']];
    expect(said).toContain(playbackErrorText(FILE_UNAVAILABLE));
    expect([en['playback_error.clip_gone'], es['playback_error.clip_gone']]).toContain(playbackErrorText(CLIP_GONE));
    expect([en['playback_error.no_network'], es['playback_error.no_network']]).toContain(playbackErrorText('TypeError: Failed to fetch'));
    expect(playbackErrorText('Something YouTube said')).toBe('Something YouTube said');
    expect(playbackErrorText(null)).toBeNull();
  });
});
