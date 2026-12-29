import { lazy, Suspense, useEffect, useState } from 'react';
import { ACCENTS, useAccent, type Accent } from '@/auden/accent/accent';
import { PreviewTiles, backdropArt, themeArt } from '@/auden/appearance/PreviewTiles';
import { useDisplay } from '@/auden/appearance/display';
import { FontSettings } from '@/auden/appearance/FontTiles';
import { GLASS_STYLES, OPACITY_MAX, OPACITY_MIN, OPACITY_STEP, opacityPercent, useGlass, type GlassStyle } from '@/auden/appearance/glass';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useHomeSettings } from '@/auden/home/settings';
import { config } from '@/config';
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
import { useUi, type BackdropMotion, type PlayerTheme, type ThemePreference } from '@/state/ui';
import { LyricSourcesAccess } from './IntegrationSettings';
import { SettingsPageFrame } from './SettingsFrame';
import { ChoiceRow, RowPills, SettingsGroup, SettingsRow, SliderRow, Toggle } from './settingsKit';
import { settingsUi } from './settingsStyles';

const LyricsSettings = lazy(() => import('@/shell/LyricsSettings').then((m) => ({ default: m.LyricsSettings })));

// The phone's order (ThemeMode): the system's, light, dark.
const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: translateUi('pc.system') },
  { value: 'light', label: translateUi('pc.light') },
  { value: 'dark', label: translateUi('pc.dark') },
];

const PLAYER_THEMES: { value: PlayerTheme; label: string; detail: string }[] = [
  { value: 'continuation', label: translateUi('set.player_theme_continuation'), detail: translateUi('set.player_theme_continuation_detail') },
  { value: 'colors', label: translateUi('set.player_theme_colors'), detail: translateUi('set.player_theme_colors_detail') },
  { value: 'blur', label: translateUi('set.player_theme_blur'), detail: translateUi('set.player_theme_blur_detail') },
];

const BACKDROP_MOTIONS: { value: BackdropMotion; label: string; detail: string }[] = [
  { value: 'static', label: translateUi('set.backdrop_motion_static'), detail: translateUi('set.backdrop_motion_static_detail') },
  { value: 'animated', label: translateUi('set.backdrop_motion_animated'), detail: translateUi('set.backdrop_motion_animated_detail') },
];

const MOTION_QUALITIES: { value: MotionQuality; label: string }[] = [
  { value: 'auto', label: translateUi('pc.auto') },
  { value: 'high', label: translateUi('pc.high') },
  { value: 'low', label: translateUi('pc.low') },
];

const GLASS_NAME: Record<GlassStyle, string> = { LIQUID: 'dynamic', PRISM: 'uniform' };
const GLASS_TYPES = GLASS_STYLES.map((value) => ({ value, label: translateUi(`glass.${GLASS_NAME[value]}`) }));

const Dot = ({ color }: { color: string }) => <span aria-hidden="true" className="block size-3 flex-none rounded-full" style={{ backgroundColor: color }} />;
const ACCENT_OPTIONS = (Object.keys(ACCENTS) as Accent[]).map((value) => ({ value, label: translateUi(`accent.${value}`), leading: <Dot color={ACCENTS[value]} /> }));

/** Settings › Appearance, card for card as on the phone. */
export default function AppearanceSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('pc.appearance')}>
      <AppearanceRows />
    </SettingsPageFrame>
  );
}

export function AppearanceRows() {
  const present = useExtension().state === 'present';
  const display = useDisplay();
  const glass = useGlass();
  const accent = useAccent((s) => s.accent);
  const setAccent = useAccent((s) => s.setAccent);
  const squareVideos = useHomeSettings((s) => s.squareVideoThumbnails);
  const setSquareVideos = useHomeSettings((s) => s.setSquareVideoThumbnails);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const { playerTheme, setPlayerTheme, backdropMotion, setBackdropMotion } = useUi();
  const { motion, motionQuality, artistArt, setMotion, setMotionQuality, setArtistArt } = useAppleSettings();
  const { preferSyllables, setPreferSyllables } = useLyricsSettings();
  const [lyrics, setLyrics] = useState(false);

  return (
    <>
      <SettingsGroup header={translateUi('phone.settings_block_style')}>
        <SettingsRow
          title={translateUi('pc.theme')}
          trailing={<PreviewTiles label={translateUi('pc.theme')} value={theme} options={THEMES.map((o) => ({ ...o, art: themeArt[o.value] }))} onChange={setTheme} />}
        />
        <ChoiceRow title={translateUi('accent.title')} options={ACCENT_OPTIONS} value={accent} onChange={setAccent} />
        <SettingsRow title={translateUi('set.font')} detail={translateUi('set.font_detail')} under={<FontSettings />} />
        <SettingsRow
          title={translateUi('glass.material')}
          detail={translateUi('phone.glass_material_subtitle')}
          trailing={
            <RowPills
              label={translateUi('glass.material')}
              value={glass.solid ? 'solid' : 'glass'}
              options={[
                { value: 'glass', label: translateUi('glass.glass') },
                { value: 'solid', label: translateUi('glass.solid') },
              ]}
              onChange={(v) => glass.setSolid(v === 'solid')}
            />
          }
        />
        {!glass.solid && (
          <SettingsRow
            sub
            title={translateUi('glass.type')}
            detail={translateUi(`glass.${GLASS_NAME[glass.style]}_detail`)}
            trailing={<RowPills label={translateUi('glass.type')} value={glass.style} options={GLASS_TYPES} onChange={glass.setStyle} />}
          />
        )}
        {!glass.solid && (
          <SliderRow
            sub
            title={translateUi('glass.opacity')}
            text={`${opacityPercent(glass.opacity)}%`}
            min={OPACITY_MIN}
            max={OPACITY_MAX}
            step={OPACITY_STEP}
            value={glass.opacity}
            onChange={glass.setOpacity}
          />
        )}
        {!glass.solid && <Toggle sub label={translateUi('glass.accent_tint')} checked={glass.accentTint} onChange={glass.setAccentTint} />}
      </SettingsGroup>

      <SettingsGroup header={translateUi('phone.edit_player')}>
        <SettingsRow
          title={translateUi('set.player_theme')}
          detail={PLAYER_THEMES.find((o) => o.value === playerTheme)?.detail}
          trailing={<PreviewTiles label={translateUi('set.player_theme')} value={playerTheme} options={PLAYER_THEMES.map((o) => ({ ...o, art: backdropArt[o.value] }))} onChange={setPlayerTheme} />}
        />
        {playerTheme === 'continuation' && (
          <SettingsRow
            title={translateUi('set.backdrop_motion')}
            detail={BACKDROP_MOTIONS.find((o) => o.value === backdropMotion)?.detail}
            trailing={<RowPills label={translateUi('set.backdrop_motion')} value={backdropMotion} options={BACKDROP_MOTIONS} onChange={setBackdropMotion} />}
          />
        )}
        <Toggle label={translateUi('pc.animated_artwork')} detail={translateUi('pc.apple_music_s_moving_covers_in')} checked={motion} onChange={setMotion} />
        {motion && (
          <SettingsRow
            title={translateUi('pc.animated_artwork_quality')}
            detail={translateUi('pc.auto_adjusts_to_your_connection_speed')}
            trailing={<RowPills label={translateUi('pc.animated_artwork_quality')} value={motionQuality} options={MOTION_QUALITIES} onChange={setMotionQuality} />}
          />
        )}
        <Toggle label={translateUi('set.square_videos')} detail={translateUi('set.square_videos_detail')} checked={squareVideos} onChange={setSquareVideos} />
        <SettingsRow title={translateUi('pc.lyric_sources')} detail={translateUi('pc.order_and_enabled_providers')} chevron onClick={() => setLyrics(true)} />
        <Toggle label={translateUi('pc.prefer_syllable_timing')} detail={translateUi('pc.keep_looking_past_a_line_timed')} checked={preferSyllables} onChange={setPreferSyllables} />
        {!config.desktop && (
          <SettingsRow title={translateUi('pc.lyric_sources_access')} value={present ? undefined : translateUi('pc.needs_the_extension')} trailing={present && <LyricSourcesAccess />} />
        )}
      </SettingsGroup>

      <SettingsGroup header={translateUi('phone.settings_block_pages')}>
        <Toggle
          label={translateUi('phone.full_screen_detail_cover')}
          detail={translateUi('set.full_bleed_detail_detail')}
          checked={display.fullBleedDetail}
          onChange={display.setFullBleedDetail}
        />
        <Toggle label={translateUi('pc.artist_art')} detail={translateUi('pc.artist_pages_take_apple_music_s')} checked={artistArt} onChange={setArtistArt} />
        <ArtistSignatures />
      </SettingsGroup>

      <SettingsGroup header={translateUi('phone.library')}>
        <Toggle label={translateUi('set.separate_local')} detail={translateUi('set.separate_local_detail')} checked={display.separateLocalFolders} onChange={display.setSeparateLocalFolders} />
        <Toggle label={translateUi('set.filter_local')} detail={translateUi('set.filter_local_detail')} checked={display.filterLocalMusic} onChange={display.setFilterLocalMusic} />
      </SettingsGroup>

      {lyrics && (
        <Suspense fallback={null}>
          <LyricsSettings onClose={() => setLyrics(false)} />
        </Suspense>
      )}
    </>
  );
}

/** Artist signatures, and the address they are asked for at, checked before it is kept (the phone's SignatureApiEditor). */
function ArtistSignatures() {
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
    <Toggle
      label={translateUi('pc.artist_signatures')}
      detail={translateUi('pc.shows_a_handwritten_signature_when_apple')}
      checked={enabled}
      onChange={setEnabled}
      under={
        enabled && (
          <div className="flex flex-col gap-1.5 px-4 pb-2.5">
            <div className="flex items-center gap-2">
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
              <button type="button" disabled={busy || !draft.trim()} onClick={() => void verify(false)} className={settingsUi.secondaryButton}>
                {translateUi(busy ? 'pc.testing' : 'pc.test')}
              </button>
              <button type="button" disabled={busy || !draft.trim()} onClick={() => void verify(true)} className={settingsUi.primaryButton}>
                {translateUi('pc.save')}
              </button>
              {apiUrl && (
                <button type="button" disabled={busy} onClick={removeUrl} className={`${settingsUi.secondaryButton} text-destructive!`}>
                  {translateUi('pc.remove')}
                </button>
              )}
            </div>
            {status && <p className={`text-[12px] leading-4 ${status.ok ? 'text-green' : 'text-destructive'}`}>{status.text}</p>}
          </div>
        )
      }
    />
  );
}
