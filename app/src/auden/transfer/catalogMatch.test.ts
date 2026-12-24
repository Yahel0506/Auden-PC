import { describe, expect, it, vi } from 'vitest';
import type { MusicItem } from '@/data/music/types';

vi.mock('@/data/music/api', () => ({ fetchSearchFiltered: vi.fn() }));
import { pickAlbum } from './catalogMatch';

const album = (id: string, title: string, subtitle = 'Album • The Beatles • 1969'): MusicItem => ({ kind: 'album', id: `MPREb_${id}`, title, subtitle, artists: [], album: null, thumbnail: null, wide: false, durationSec: null, explicit: false });

describe('pickAlbum', () => {
  it('takes the very title before another edition of it', () => {
    expect(pickAlbum([album('1', 'Abbey Road (Super Deluxe)'), album('2', 'Abbey Road')], 'Abbey Road', 'The Beatles')?.id).toBe('MPREb_2');
    expect(pickAlbum([album('1', 'Abbey Road (Super Deluxe)')], 'Abbey Road (Remastered)', 'The Beatles')?.id).toBe('MPREb_1');
  });
  it('never takes another artist, a live album for the studio one, or another title', () => {
    expect(pickAlbum([album('1', 'Abbey Road', 'Album • Tribute Band')], 'Abbey Road', 'The Beatles')).toBeNull();
    expect(pickAlbum([album('1', 'Let It Be (Live)')], 'Let It Be', 'The Beatles')).toBeNull();
    expect(pickAlbum([album('1', 'Help!')], 'Abbey Road', 'The Beatles')).toBeNull();
  });
  it('reads past accents, case and punctuation', () => {
    expect(pickAlbum([album('1', 'Un Dia Normal', 'Álbum • Juanes')], 'Un Día Normal', 'JUANES, Otro')?.id).toBe('MPREb_1');
  });
});
