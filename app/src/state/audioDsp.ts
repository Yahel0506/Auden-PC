import { create } from 'zustand';
import { manualCurve, presetMatching, PRESETS, toneCurve, TONE_STEPS, type EqCurve, type EqPresetName } from '@/playback/equalizer/curve';

/**
 * The phone's audio settings (AppSettings.kt), with its defaults: loudness normalisation on, skip silence off,
 * the equaliser off, "don't repeat suggestions" off, smart version alignment on, Automix analysis balanced.
 */
export type EqualizerMode = 'DYNAMIC' | 'MANUAL';
export type AutomixPerformance = 'EFFICIENT' | 'BALANCED' | 'PERFORMANCE';

export interface AudioDspSettings {
  loudnessNormalization: boolean;
  skipSilence: boolean;
  dontRepeatSuggestions: boolean;
  smartVersionAlignment: boolean;
  automixPerformance: AutomixPerformance;
  equalizerEnabled: boolean;
  equalizerMode: EqualizerMode;
  equalizerToneX: number;
  equalizerToneY: number;
  equalizerFocused: boolean;
  /** -1 (left) to 1 (right). */
  equalizerBalance: number;
  equalizerBands: number[];
}

export const AUDIO_DSP_DEFAULTS: AudioDspSettings = {
  loudnessNormalization: true,
  skipSilence: false,
  dontRepeatSuggestions: false,
  smartVersionAlignment: true,
  automixPerformance: 'BALANCED',
  equalizerEnabled: false,
  equalizerMode: 'DYNAMIC',
  equalizerToneX: 0,
  equalizerToneY: 0,
  equalizerFocused: false,
  equalizerBalance: 0,
  equalizerBands: [...PRESETS.FLAT],
};

const KEY = 'auden:audio-dsp';
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

function load(): AudioDspSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AudioDspSettings>;
    const merged = { ...AUDIO_DSP_DEFAULTS, ...stored };
    merged.equalizerToneX = clamp(Math.round(merged.equalizerToneX), -TONE_STEPS, TONE_STEPS);
    merged.equalizerToneY = clamp(Math.round(merged.equalizerToneY), -TONE_STEPS, TONE_STEPS);
    merged.equalizerBalance = clamp(merged.equalizerBalance, -1, 1);
    if (!Array.isArray(merged.equalizerBands) || merged.equalizerBands.length !== 7) merged.equalizerBands = [...PRESETS.FLAT];
    return merged;
  } catch {
    return { ...AUDIO_DSP_DEFAULTS };
  }
}

interface AudioDspState extends AudioDspSettings {
  set: (patch: Partial<AudioDspSettings>) => void;
}

export const useAudioDsp = create<AudioDspState>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch);
    const { set: _omit, ...settings } = get();
    void _omit;
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // storage full or unavailable: the setting holds for this session
    }
  },
}));

/** The curve the equaliser is set to, or null when it is off or flat everywhere (nothing to bypass into). */
export function equalizerCurve(s: Pick<AudioDspSettings, 'equalizerMode' | 'equalizerToneX' | 'equalizerToneY' | 'equalizerFocused' | 'equalizerBands'>): EqCurve {
  return s.equalizerMode === 'DYNAMIC' ? toneCurve(s.equalizerToneX, s.equalizerToneY, s.equalizerFocused) : manualCurve(s.equalizerBands);
}

export const equalizerPresetOf = (bands: readonly number[]): EqPresetName => presetMatching(bands);
