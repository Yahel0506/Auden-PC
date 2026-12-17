import { describe, expect, it } from 'vitest';
import { bestLrcRedHit, romajiOf } from './providers';

// Ported from the native TrackMatcher's romaji and lrc.red matching.

describe('romajiOf (TrackMatcher.romajiOf)', () => {
  it('reads katakana and hiragana as Hepburn romaji', () => {
    expect(romajiOf('コイコガレ')).toBe('koikogare');
    expect(romajiOf('アブナイキオク')).toBe('abunaikioku');
    expect(romajiOf('こいこがれ')).toBe('koikogare');
    expect(romajiOf('ガンダム')).toBe('gandamu');
  });
  it('reads the youon and the sh/ch/j glide', () => {
    expect(romajiOf('しゃ')).toBe('sha');
    expect(romajiOf('ジャ')).toBe('ja');
    expect(romajiOf('ちょ')).toBe('cho');
  });
  it('doubles a consonant after the small tsu, and lengthens a long vowel', () => {
    expect(romajiOf('ニッポン')).toBe('nippon');
    expect(romajiOf('ラッキー')).toBe('rakkii');
  });
  it('writes m before b, m and p', () => {
    expect(romajiOf('サンバ')).toBe('samba');
    expect(romajiOf('ホンダ')).toBe('honda');
  });
  it('leaves kanji and Latin as they are', () => {
    expect(romajiOf('紅蓮華')).toBe('紅蓮華');
    expect(romajiOf('Koi')).toBe('Koi');
  });
});

describe('lrc.red hit matching', () => {
  const ISRC = 'JPABC1234567';
  const hit = (title: string) => ({ isrc: ISRC, title, artist: 'Artist', duration: 200 });

  it('matches a kana title to its romanized hit', () => {
    expect(bestLrcRedHit([hit('Koi Kogare')], 'コイコガレ', 'Artist', 200_000)).toMatchObject({ title: 'Koi Kogare' });
  });
  it('keeps the dakuten of a voiced kana title', () => {
    expect(bestLrcRedHit([hit('Gojira')], 'ゴジラ', 'Artist', 200_000)).toMatchObject({ title: 'Gojira' });
  });
  it('does not match two different Latin titles', () => {
    expect(bestLrcRedHit([hit('Koi Kogare')], 'Other Song', 'Artist', 200_000)).toBeNull();
  });
  it('does not match a kanji title to a Latin one it cannot be read as', () => {
    expect(bestLrcRedHit([hit('Guren Ka')], '紅蓮華', 'Artist', 200_000)).toBeNull();
  });
});
