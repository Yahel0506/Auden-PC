import { SlidersVertical } from 'lucide-react';
import { useRef } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { SegmentedPills } from '@/components/SegmentedPills';
import { MANUAL_BANDS_HZ, MANUAL_RANGE_DB, PRESETS, PRESET_NAMES, TONE_STEPS, type EqPresetName } from '@/playback/equalizer/curve';
import { equalizerPresetOf, useAudioDsp, type EqualizerMode } from '@/state/audioDsp';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

const presetLabel = (name: EqPresetName) => translateUi(`audio.eq_preset_${name.toLowerCase()}`);
const bandLabel = (hz: number) => (hz >= 1000 ? translateUi('audio.eq_band_khz', { hz: String(hz / 1000) }) : translateUi('audio.eq_band_hz', { hz: String(hz) }));

/** Settings › Audio › Equalizer, as on the phone: the tone pad (Dynamic) or seven bands and presets (Manual), and balance. */
export default function EqualizerSettingsPage() {
  const s = useAudioDsp();
  const preset = equalizerPresetOf(s.equalizerBands);
  const presetOptions = [...PRESET_NAMES, 'CUSTOM' as const].map((value) => ({ value, label: presetLabel(value) }));

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('audio.equalizer')} back fallback="/settings/audio" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('audio.equalizer_enable')}
            detail={translateUi('audio.equalizer_enable_detail')}
            icon={<SlidersVertical size={18} />}
            checked={s.equalizerEnabled}
            onChange={(on) => s.set({ equalizerEnabled: on })}
          />
        </section>

        <div className={s.equalizerEnabled ? '' : 'pointer-events-none opacity-50'} aria-disabled={!s.equalizerEnabled}>
          <div className="mx-4 mt-6">
            <SegmentedPills<EqualizerMode>
              label={translateUi('audio.equalizer')}
              value={s.equalizerMode}
              options={[
                { value: 'DYNAMIC', label: translateUi('audio.equalizer_dynamic') },
                { value: 'MANUAL', label: translateUi('audio.equalizer_manual') },
              ]}
              onChange={(equalizerMode) => s.set({ equalizerMode })}
            />
          </div>

          {s.equalizerMode === 'DYNAMIC' ? (
            <>
              <h2 className={settingsUi.sectionHeader}>{translateUi('audio.equalizer_tone')}</h2>
              <section className={`${settingsUi.group} p-4`}>
                <TonePad x={s.equalizerToneX} y={s.equalizerToneY} onChange={(equalizerToneX, equalizerToneY) => s.set({ equalizerToneX, equalizerToneY })} />
                <div className="mt-4 flex justify-center">
                  <SegmentedPills<'broad' | 'focused'>
                    label={translateUi('audio.equalizer_tone')}
                    value={s.equalizerFocused ? 'focused' : 'broad'}
                    options={[
                      { value: 'broad', label: translateUi('audio.equalizer_broad') },
                      { value: 'focused', label: translateUi('audio.equalizer_focused') },
                    ]}
                    onChange={(v) => s.set({ equalizerFocused: v === 'focused' })}
                  />
                </div>
              </section>
              <p className={settingsUi.footer}>{translateUi(s.equalizerFocused ? 'audio.equalizer_focused_footer' : 'audio.equalizer_broad_footer')}</p>
            </>
          ) : (
            <>
              <h2 className={settingsUi.sectionHeader}>{translateUi('audio.equalizer_preset')}</h2>
              <section className={settingsUi.group}>
                <label className={settingsUi.controlRow}>
                  <span className={settingsUi.rowLabel}>{translateUi('audio.equalizer_preset')}</span>
                  <Select<EqPresetName>
                    label={translateUi('audio.equalizer_preset')}
                    value={preset}
                    options={presetOptions}
                    onChange={(name) => name !== 'CUSTOM' && s.set({ equalizerBands: [...PRESETS[name]] })}
                  />
                </label>
              </section>
              <h2 className={settingsUi.sectionHeader}>{translateUi('audio.equalizer_bands')}</h2>
              <section className={`${settingsUi.group} px-4 py-4`}>
                <div className="flex justify-between gap-1">
                  {MANUAL_BANDS_HZ.map((hz, i) => (
                    <BandSlider
                      key={hz}
                      label={bandLabel(hz)}
                      value={s.equalizerBands[i] ?? 0}
                      onChange={(v) => s.set({ equalizerBands: s.equalizerBands.map((b, n) => (n === i ? v : b)) })}
                    />
                  ))}
                </div>
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    className="cursor-pointer rounded-pill bg-quaternary px-4 py-1.5 type-callout text-primary hover:brightness-125 focus-visible:ring-2 focus-visible:ring-key/60 focus-visible:outline-none"
                    onClick={() => s.set({ equalizerBands: [...PRESETS.FLAT] })}
                  >
                    {translateUi('audio.equalizer_reset')}
                  </button>
                </div>
              </section>
              <p className={settingsUi.footer}>{translateUi('audio.equalizer_bands_footer')}</p>
            </>
          )}

          <h2 className={settingsUi.sectionHeader}>{translateUi('audio.equalizer_balance')}</h2>
          <section className={`${settingsUi.group} flex items-center gap-3 px-4 py-4`}>
            <span className="type-callout text-secondary">{translateUi('audio.equalizer_balance_left')}</span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={s.equalizerBalance}
              aria-label={translateUi('audio.equalizer_balance')}
              className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--color-key,currentColor)]"
              onChange={(e) => s.set({ equalizerBalance: Number(e.target.value) })}
              onDoubleClick={() => s.set({ equalizerBalance: 0 })}
            />
            <span className="type-callout text-secondary">{translateUi('audio.equalizer_balance_right')}</span>
          </section>
          <p className={settingsUi.footer}>{translateUi('audio.equalizer_balance_footer')}</p>
        </div>
        <p className={settingsUi.footer}>{translateUi('audio.bit_perfect_note')}</p>
      </div>
    </div>
  );
}

function BandSlider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex w-14 flex-col items-center gap-2">
      <span className="type-caption-1 text-secondary tabular-nums">{value > 0 ? '+' : ''}{value.toFixed(1)}</span>
      <input
        type="range"
        min={-MANUAL_RANGE_DB}
        max={MANUAL_RANGE_DB}
        step={0.5}
        value={value}
        aria-label={label}
        aria-orientation="vertical"
        className="h-40 w-6 cursor-pointer accent-[var(--color-key,currentColor)] [writing-mode:vertical-lr] [direction:rtl]"
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(0)}
      />
      <span className="type-caption-1 whitespace-nowrap text-secondary">{label}</span>
    </div>
  );
}

/** The Dynamic pad: left-right tilts warm to bright, up-down lifts or scoops the middle, five steps each way. */
function TonePad({ x, y, onChange }: { x: number; y: number; onChange: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const place = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    const fx = Math.min(Math.max((clientX - r.left) / r.width, 0), 1);
    const fy = Math.min(Math.max((clientY - r.top) / r.height, 0), 1);
    onChange(Math.round((fx * 2 - 1) * TONE_STEPS), Math.round((1 - fy * 2) * TONE_STEPS));
  };
  const clamp = (v: number) => Math.min(Math.max(v, -TONE_STEPS), TONE_STEPS);
  return (
    <div className="relative">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={translateUi('audio.equalizer_tone')}
        aria-valuemin={-TONE_STEPS}
        aria-valuemax={TONE_STEPS}
        aria-valuenow={x}
        aria-valuetext={`${translateUi('audio.equalizer_tilt')} ${x}, ${translateUi('audio.equalizer_contour')} ${y}`}
        className="relative mx-auto aspect-[2/1] w-full max-w-[420px] cursor-pointer touch-none rounded-[14px] bg-quaternary ring-1 ring-white/10 focus-visible:ring-2 focus-visible:ring-key/60 focus-visible:outline-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          place(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => e.buttons && place(e.clientX, e.clientY)}
        onDoubleClick={() => onChange(0, 0)}
        onKeyDown={(e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
          if (e.key === 'Home') return (e.preventDefault(), onChange(0, 0));
          if (!d) return;
          e.preventDefault();
          onChange(clamp(x + d[0]!), clamp(y + d[1]!));
        }}
      >
        <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/10" />
        <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/10" />
        <span
          className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-key shadow-[0_2px_8px_rgb(0_0_0/0.4)]"
          style={{ left: `${((x / TONE_STEPS + 1) / 2) * 100}%`, top: `${(1 - (y / TONE_STEPS + 1) / 2) * 100}%` }}
        />
      </div>
      <p className="mt-2 text-center type-caption-1 text-secondary">
        {translateUi('audio.equalizer_tilt')} ({x > 0 ? '+' : ''}{x}) · {translateUi('audio.equalizer_contour')} ({y > 0 ? '+' : ''}{y})
      </p>
    </div>
  );
}
