// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { decodeText, parseLyricsFile } from './file';

const lines = (raw: string) => (parseLyricsFile(raw)?.lines ?? []).filter((l) => l.text).map((l) => [l.timeMs, l.text]);
const bytes = (...b: number[]) => new Uint8Array(b).buffer;

describe('a file with a song’s words', () => {
  it('reads an LRC, whatever its extension says', () => {
    expect(lines('[ti:Song]\n[ar:Someone]\n[00:01.50]One\n[00:04.250]Two')).toEqual([[1500, 'One'], [4250, 'Two']]);
  });

  it('reads stamps with no hundredths, and a repeated line', () => {
    expect(lines('[00:01]One\n[0:04]Two\n[00:08][00:12]Again')).toEqual([[1000, 'One'], [4000, 'Two'], [8000, 'Again'], [12000, 'Again']]);
  });

  it('moves the lines by the file’s own offset', () => {
    expect(lines('[offset:+500]\n[00:01.50]One\n[00:04.00]Two')).toEqual([[1000, 'One'], [3500, 'Two']]);
    expect(lines('[offset:-500]\n[00:01.50]One')).toEqual([[2000, 'One']]);
  });

  it('reads word stamps', () => {
    const parsed = parseLyricsFile('[00:01.00]<00:01.00>One <00:02.00>two<00:03.00>\n[00:05.00]<00:05.00>Three<00:06.00>');
    expect(parsed?.lines[0]?.words.map((w) => w.startMs)).toEqual([1000, 2000]);
  });

  it('reads TTML', () => {
    const parsed = parseLyricsFile('<?xml version="1.0"?>\n<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="1.0" end="3.0">One</p><p begin="4.0" end="6.0">Two</p></div></body></tt>');
    expect(parsed?.lines.filter((l) => l.text).map((l) => l.timeMs)).toEqual([1000, 4000]);
    expect(parsed?.ttml).toBeTruthy();
  });

  it('reads subtitles', () => {
    expect(lines('1\r\n00:00:01,000 --> 00:00:03,000\r\n<i>One</i>\r\nhalf\r\n\r\n2\r\n00:00:04,500 --> 00:00:06,000\r\nTwo\r\n')).toEqual([[1000, 'One half'], [4500, 'Two']]);
    expect(lines('WEBVTT\n\n00:01.000 --> 00:03.000 align:start\nOne\n\n01:00:04.000 --> 01:00:05.000\nTwo')).toEqual([[1000, 'One'], [3_604_000, 'Two']]);
  });

  it('takes bare text as it is, words a provider’s answer would be doubted for included', () => {
    expect(lines('Not found\n\nError in my heart\n')).toEqual([[0, 'Not found'], [0, 'Error in my heart']]);
    // Brackets that are not stamps are words: a chorus mark, a name.
    expect(lines('[Chorus]\nOne')).toEqual([[0, '[Chorus]'], [0, 'One']]);
  });

  it('finds nothing in an empty file, one that is no text and markup with no words', () => {
    expect(parseLyricsFile('  \n')).toBeNull();
    expect(parseLyricsFile('ID3\0\0\0')).toBeNull();
    expect(parseLyricsFile('[ti:Song]\n[ar:Someone]')).toBeNull();
    expect(parseLyricsFile('<html><body>hi</body></html>')).toBeNull();
  });

  it('reads the text whatever it was saved as', () => {
    expect(decodeText(new TextEncoder().encode('canción').buffer as ArrayBuffer)).toBe('canción');
    expect(decodeText(bytes(0x63, 0x61, 0xf1, 0xf3, 0x6e))).toBe('cañón');
    expect(decodeText(bytes(0xff, 0xfe, 0xf1, 0x00))).toBe('ñ');
    expect(decodeText(bytes(0xfe, 0xff, 0x00, 0xf1))).toBe('ñ');
  });
});
