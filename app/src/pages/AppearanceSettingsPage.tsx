import { lazy, Suspense, useEffect, useState } from 'react';
import { BcLyricsQuote, MdCropSquare, MdImage, MdTextFields, SfAppearance, SfBlurOn, SfChevronRight, SfDraw, SfEdDrop, SfEdLink, SfEdPalette, SfFilterAlt, SfFolder, SfGraphicEq, SfPerformance, SfVisibilityOff } from '@/components/icons/mobile';
import { config } from '@/config';
import { useDisplay, type AppFont } from '@/auden/appearance/display';
import { useHomeSettings } from '@/auden/home/settings';
import { Select } from '@/components/Select';
import { PageHeader } from '@/components/PageHeader';
import { SegmentedPills } from '@/components/SegmentedPills';
import { OPACITY_MAX, OPACITY_MIN, OPACITY_STEP, opacityPercent, useGlass } from '@/auden/appearance/glass';
import { PreviewTiles, backdropArt, materialArt, themeArt } from '@/auden/appearance/PreviewTiles';
import { ACCENTS, useAccent, type Accent } from '@/auden/accent/accent';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useAppleSettings, type MotionQuality } from '@/data/apple/motionArt';
import {
  checkSignatureHealth,
  isValidSignatureApiUrl,
  normalizeSignatureApiUrl,
  useArtistSignatureSettings,
} from '@/data/artistSignature';
import { useExtension } from '@/extension/useExtension';
import { queryClient } from '@/lib/queryClient';
import { useLyricsSettings } from '@/lyrics/settings';
import { AppleMusicToggles, LyricSourcesAccess, Toggle } from './IntegrationSettings';
import { Slider } from '@/components/Slider';
import { settingsUi } from './settingsStyles';
import { useUi, type FullScreenTheme, type ThemePreference } from '@/state/ui';

const LyricsSettings = lazy(() => import('@/shell/LyricsSettings').then((m) => ({ default: m.LyricsSettings })));

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'dark', label: translateUi('pc.dark') },
  { value: 'system', label: translateUi('pc.system') },
  { value: 'light', label: translateUi('pc.light') },
];

const FULLSCREEN_THEME_OPTIONS: { value: FullScreenTheme; label: string }[] = [
  { value: 'simple', label: translateUi('pc.simple') },
  { value: 'glassy', label: translateUi('pc.glassy') },
];

const MOTION_QUALITY_OPTIONS: { value: MotionQuality; label: string }[] = [
  { value: 'auto', label: translateUi('pc.auto') },
  { value: 'high', label: translateUi('pc.high') },
  { value: 'low', label: translateUi('pc.low') },
];

/** The accent picker (mobile: Settings › Accent color). */
function AccentRow() {
  const accent = useAccent((s) => s.accent);
  const setAccent = useAccent((s) => s.setAccent);
  return (
    <div className={`${settingsUi.row} flex-wrap gap-4`}>
      <span className={settingsUi.rowIcon} aria-hidden="true"><SfEdDrop size={18} /></span>
      <span className={settingsUi.rowLabel}>{translateUi('accent.title')}</span>
      <div role="radiogroup" aria-label={translateUi('accent.title')} className="flex flex-wrap gap-2">
        {(Object.keys(ACCENTS) as Accent[]).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={accent === key}
            aria-label={translateUi(`accent.${key}`)}
            title={translateUi(`accent.${key}`)}
            onClick={() => setAccent(key)}
            style={{ backgroundColor: ACCENTS[key] }}
            className="size-6 cursor-pointer rounded-full ring-offset-2 ring-offset-transparent aria-checked:ring-2 aria-checked:ring-white/80"
          />
        ))}
      </div>
    </div>
  );
}

/** Glass or solid surfaces, and how milky the glass is (the phone's reduce blur and glass opacity). */
function GlassRows() {
  const { solid, opacity, setSolid, setOpacity } = useGlass();
  return (
    <>
      <div className={`${settingsUi.row} gap-4`}>
        <span className={settingsUi.rowIcon} aria-hidden="true"><SfBlurOn size={18} /></span>
        <span className={settingsUi.rowLabel}>{translateUi('glass.material')}</span>
        <PreviewTiles
          label={translateUi('glass.material')}
          value={solid ? 'solid' : 'glass'}
          options={[
            { value: 'glass', label: translateUi('glass.glass'), art: materialArt.glass },
            { value: 'solid', label: translateUi('glass.solid'), art: materialArt.solid },
          ]}
          onChange={(v) => setSolid(v === 'solid')}
        />
      </div>
      {!solid && (
        <div className={`${settingsUi.row} gap-4`}>
          <span className={settingsUi.rowIcon} aria-hidden="true"><SfPerformance size={18} /></span>
          <span className={settingsUi.rowLabel}>{translateUi('glass.opacity')}</span>
          <span className="w-56 flex-none">
            <Slider min={OPACITY_MIN} max={OPACITY_MAX} step={OPACITY_STEP} value={opacity} valueText={`${opacityPercent(opacity)}%`} onChange={setOpacity} label={translateUi('glass.opacity')} />
          </span>
          <span className="w-10 text-end text-secondary tabular-nums">{opacityPercent(opacity)}%</span>
        </div>
      )}
    </>
  );
}

/** Artist Signatures toggle + inline API URL editor mirroring Android's SignatureApiEditor. */
function ArtistSignatureSettings() {
  const { enabled, apiUrl, setEnabled, setApiUrl } = useArtistSignatureSettings();
  const [draft, setDraft] = useState(apiUrl);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    setDraft(apiUrl);
  }, [apiUrl]);

  const verify = async (saveOnSuccess: boolean) => {
    const normalized = normalizeSignatureApiUrl(draft);
    if (!isValidSignatureApiUrl(normalized)) {
      setStatus({ text: translateUi('pc.enter_a_valid_http_or_https'), ok: false });
      return;
    }
    setBusy(true);
    setStatus(null);
    const ok = await checkSignatureHealth(normalized);
    setBusy(false);
    setStatus({
      text: ok ? translateUi('ui.connected') : translateUi('ui.could_not_reach_the_api_at_that_url'),
      ok,
    });
    if (ok && saveOnSuccess) {
      setApiUrl(normalized);
      void queryClient.invalidateQueries({ queryKey: ['artist-signature'] });
    }
  };

  const removeUrl = () => {
    setApiUrl('');
    setDraft('');
    setStatus(null);
    void queryClient.invalidateQueries({ queryKey: ['artist-signature'] });
  };

  return (
    <>
      <Toggle
        label={translateUi('pc.artist_signatures')}
        detail={translateUi('pc.shows_a_handwritten_signature_when_apple')}
        icon={<SfDraw size={18} />}
        checked={enabled}
        onChange={setEnabled}
      />
      {enabled && (
        <div className="relative flex flex-col items-stretch gap-2 px-4 py-[11px] hairline-[16px]">
          <div className="flex items-center gap-2">
            <span className={settingsUi.rowIcon} aria-hidden="true"><SfEdLink size={18} /></span>
            <input
              type="url"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setStatus(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy && draft.trim()) void verify(true);
              }}
              placeholder="https://signatures.example.com"
              aria-label={translateUi('pc.signature_api_url')}
              className={settingsUi.inputWide}
            />
            <div className="flex flex-none items-center gap-2">
              <button
                type="button"
                disabled={busy || !draft.trim()}
                onClick={() => void verify(false)}
                className={settingsUi.secondaryButton}
              >
                {busy ? translateUi('pc.testing') : translateUi('pc.test')}
              </button>
              <button
                type="button"
                disabled={busy || !draft.trim()}
                onClick={() => void verify(true)}
                className={settingsUi.primaryButton}
              >
                {translateUi('pc.save')}
              </button>
              {apiUrl && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={removeUrl}
                  className={`${settingsUi.secondaryButton} text-destructive!`}
                >
                  {translateUi('pc.remove')}
                </button>
              )}
            </div>
          </div>
          {status && (
            <p className={`pl-8 type-callout ${status.ok ? 'text-green' : 'text-destructive'}`}>
              {status.text}
            </p>
          )}
        </div>
      )}
    </>
  );
}

/** Appearance: theme, artwork and lyric sources. */
export default function AppearanceSettingsPage() {
  const extension = useExtension();
  const present = extension.state === 'present';
  const display = useDisplay();
  const squareVideos = useHomeSettings((s) => s.squareVideoThumbnails);
  const setSquareVideos = useHomeSettings((s) => s.setSquareVideoThumbnails);
  const [lyrics, setLyrics] = useState(false);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const fullScreenTheme = useUi((s) => s.fullScreenTheme);
  const setFullScreenTheme = useUi((s) => s.setFullScreenTheme);
  const motion = useAppleSettings((s) => s.motion);
  const motionQuality = useAppleSettings((s) => s.motionQuality);
  const setMotionQuality = useAppleSettings((s) => s.setMotionQuality);
  const { preferSyllables, setPreferSyllables } = useLyricsSettings();

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.appearance')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <div className={`${settingsUi.row} gap-4`}>
            <span className={settingsUi.rowIcon} aria-hidden="true"><SfEdPalette size={18} /></span>
            <span className={settingsUi.rowLabel}>{translateUi('pc.theme')}</span>
            <PreviewTiles
              label={translateUi('pc.theme')}
              value={theme}
              options={THEME_OPTIONS.map((o) => ({ ...o, art: themeArt[o.value] }))}
              onChange={setTheme}
            />
          </div>
          <AccentRow />
          <GlassRows />
        </section>

        <section className={`${settingsUi.group} mt-3`}>
          <label className={settingsUi.controlRow}>
            <span className={settingsUi.rowIcon} aria-hidden="true"><MdTextFields size={18} /></span>
            <span className={settingsUi.rowText}>
              <span>{translateUi('set.font')}</span>
              <span className={settingsUi.rowDetail}>{display.font === 'system' ? translateUi('set.font_system_detail') : translateUi('set.font_default_detail')}</span>
            </span>
            <Select<AppFont>
              label={translateUi('set.font')}
              value={display.font}
              options={[
                { value: 'default', label: translateUi('set.font_default') },
                { value: 'system', label: translateUi('set.font_system') },
              ]}
              onChange={display.setFont}
            />
          </label>
          <Toggle
            label={translateUi('set.full_bleed_detail')}
            detail={translateUi('set.full_bleed_detail_detail')}
            icon={<MdImage size={18} />}
            checked={display.fullBleedDetail}
            onChange={display.setFullBleedDetail}
          />
          <Toggle
            label={translateUi('set.filter_local')}
            detail={translateUi('set.filter_local_detail')}
            icon={<SfFilterAlt size={18} />}
            checked={display.filterLocalMusic}
            onChange={display.setFilterLocalMusic}
          />
          <Toggle
            label={translateUi('set.separate_local')}
            detail={translateUi('set.separate_local_detail')}
            icon={<SfFolder size={18} />}
            checked={display.separateLocalFolders}
            onChange={display.setSeparateLocalFolders}
          />
          <Toggle
            label={translateUi('set.square_videos')}
            detail={translateUi('set.square_videos_detail')}
            icon={<MdCropSquare size={18} />}
            checked={squareVideos}
            onChange={setSquareVideos}
          />
        </section>

        <section className={`${settingsUi.group} mt-3`}>
          <AppleMusicToggles />
          {motion && (
            <div className={`${settingsUi.row} gap-4`}>
              <span className={settingsUi.rowIcon} aria-hidden="true"><SfPerformance size={18} /></span>
              <span className={settingsUi.rowText}>
                <span>{translateUi('pc.animated_artwork_quality')}</span>
                <span className={settingsUi.rowDetail}>{translateUi('pc.auto_adjusts_to_your_connection_speed')}</span>
              </span>
              <SegmentedPills
                label={translateUi('pc.animated_artwork_quality')}
                value={motionQuality}
                options={MOTION_QUALITY_OPTIONS}
                onChange={setMotionQuality}
              />
            </div>
          )}
          <div className={`${settingsUi.row} gap-4`}>
            <span className={settingsUi.rowIcon} aria-hidden="true"><SfAppearance size={18} /></span>
            <span className={settingsUi.rowLabel}>{translateUi('pc.full_screen_theme')}</span>
            <PreviewTiles
              label={translateUi('pc.full_screen_theme')}
              value={fullScreenTheme}
              options={FULLSCREEN_THEME_OPTIONS.map((o) => ({ ...o, art: backdropArt[o.value] }))}
              onChange={setFullScreenTheme}
            />
          </div>
        </section>

        {!config.desktop && (
          <section className={`${settingsUi.group} mt-3`}>
            <div className={settingsUi.integration}>
              <span className={settingsUi.rowIcon} aria-hidden="true"><SfVisibilityOff size={18} /></span>
              <span className={settingsUi.integrationName}>{translateUi('pc.lyric_sources_access')}</span>
              {present ? <LyricSourcesAccess /> : <span className={settingsUi.value}>{translateUi('pc.needs_the_extension')}</span>}
            </div>
          </section>
        )}

        <section className={`${settingsUi.group} mt-3`}>
          <ArtistSignatureSettings />
          <button
            type="button"
            className={`${settingsUi.controlRow} w-full text-start`}
            onClick={() => setLyrics(true)}
          >
            <span className={settingsUi.rowIcon} aria-hidden="true"><BcLyricsQuote size={18} /></span>
            <span className={settingsUi.rowText}>
              <span>{translateUi('pc.lyric_sources')}</span>
              <span className={settingsUi.rowDetail}>{translateUi('pc.order_and_enabled_providers')}</span>
            </span>
            <SfChevronRight size={16} className={settingsUi.chevron} />
          </button>
        </section>

        <section className={`${settingsUi.group} mt-3`}>
          <Toggle
            label={translateUi('pc.prefer_syllable_timing')}
            detail={translateUi('pc.keep_looking_past_a_line_timed')}
            icon={<SfGraphicEq size={18} />}
            checked={preferSyllables}
            onChange={setPreferSyllables}
          />
        </section>
      </div>
      {lyrics && (
        <Suspense fallback={null}>
          <LyricsSettings onClose={() => setLyrics(false)} />
        </Suspense>
      )}
    </div>
  );
}
