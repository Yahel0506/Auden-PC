import { describe, expect, it } from 'vitest';
import { discordAudioQualityLine } from './discordAudioQuality';

describe('discordAudioQualityLine', () => {
  it('names a hi-res lossless stream with its measurements', () => {
    expect(discordAudioQualityLine({ codec: 'FLAC', bitDepth: 24, sampleRateHz: 96000, bitrateKbps: null, channels: 2 })).toBe(
      'Hi-Res Lossless · FLAC · 24-bit · 96 kHz · Stereo',
    );
  });
  it('names plain lossless', () => {
    expect(discordAudioQualityLine({ codec: 'FLAC', bitDepth: 16, sampleRateHz: 44100, bitrateKbps: null, channels: 2 })).toBe(
      'Lossless · FLAC · 16-bit · 44.1 kHz · Stereo',
    );
  });
  it('says nothing for an ordinary lossy stream or no stream', () => {
    expect(discordAudioQualityLine({ codec: 'Opus', bitDepth: null, sampleRateHz: 48000, bitrateKbps: 128, channels: 2 })).toBeNull();
    expect(discordAudioQualityLine(null)).toBeNull();
  });
});
