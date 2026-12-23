import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { DiscordPresenceOptions } from '@bitchord/shared/bridge';
import { MdAutoAwesome, MdImage, SfEdFilm } from '@/components/icons/mobile';
import type { ReactNode } from 'react';
import { APPLE_ORIGINS, useAppleAccess } from '@/data/apple/artistArt';
import { useAppleSettings } from '@/data/apple/motionArt';
import { useHostAccess } from '@/extension/useHostAccess';
import { LYRIC_EXTENSION_ORIGINS } from '@/lyrics/http';
import { useSpotifySettings } from '@/data/spotify/canvas';
import {
  useDiscord,
  useDiscordConnect,
  useDiscordDisconnect,
  useDiscordEnabled,
  useDiscordOptions,
  type DiscordStatus,
} from '@/extension/useDiscord';
import {
  openSpotifySignIn,
  useRefreshSpotifyAuth,
  useSetSpotifyConnected,
  useSpotifyAuth,
  type SpotifyAuthStatus,
} from '@/extension/useSpotifyAuth';
import { usePlayer } from '@/state/player';
import { discordAudioQualityLine } from '@/playback/discordAudioQuality';
import { settingsUi } from './settingsStyles';
import { LiquidSwitch } from '@/components/LiquidSwitch';
import { Select } from '@/components/Select';

/** Allowed, or an Allow button that opens the extension's permission page. */
function HostAccessValue({ access, request }: ReturnType<typeof useHostAccess>) {
  const text = { checking: translateUi('ui.checking'), unavailable: translateUi('ui.needs_the_extension'), granted: translateUi('ui.allowed'), needed: translateUi('ui.not_allowed') }[access];
  return (
    <span className={settingsUi.value}>
      <span>{text}</span>
      {access === 'needed' && (
        <button className={settingsUi.inlineButton} onClick={request}>
          {translateUi('pc.allow')}
        </button>
      )}
    </span>
  );
}

/** The Apple Music section's access row: one grant covers artist art and animated artwork. */
export function AppleMusicIntegration() {
  return <HostAccessValue {...useAppleAccess()} />;
}

/** The Apple Music section's switches. Neither needs an Apple Music account. */
export function AppleMusicToggles() {
  const { artistArt, motion, setArtistArt, setMotion } = useAppleSettings();
  return (
    <>
      <Toggle
        label={translateUi('pc.artist_art')}
        detail={translateUi('pc.artist_pages_take_apple_music_s')}
        icon={<MdImage size={18} />}
        checked={artistArt}
        onChange={setArtistArt}
      />
      <Toggle
        label={translateUi('pc.animated_artwork')}
        detail={translateUi('pc.apple_music_s_moving_covers_in')}
        icon={<MdAutoAwesome size={18} />}
        checked={motion}
        onChange={setMotion}
      />
    </>
  );
}

/**
 * The lyric sources a page can't ask itself (KuGou, Genius…), as in the
 * Lyrics dialog. Apple's hosts are granted under Apple Music, so they aren't
 * asked for twice.
 */
const LYRIC_ONLY_ORIGINS = LYRIC_EXTENSION_ORIGINS.filter((o) => !APPLE_ORIGINS.includes(o));
export function LyricSourcesAccess() {
  return <HostAccessValue {...useHostAccess(LYRIC_ONLY_ORIGINS)} />;
}

/** The Spotify row's words and button (SpotifyLibraryScreen's states). */
export function SpotifyIntegration() {
  const auth = useSpotifyAuth();
  const connect = useSetSpotifyConnected();
  const retry = useRefreshSpotifyAuth();
  if (auth.state !== 'ready') return <span className={settingsUi.value}>{spotifyText(auth)}</span>;
  const { browserSignedIn, connected, signedIn } = auth.auth;
  const action = !browserSignedIn
    ? { label: translateUi('pc.sign_in'), run: openSpotifySignIn }
    : !connected
      ? { label: translateUi('pc.connect'), run: () => connect.mutate(true) }
      : !signedIn
        ? { label: translateUi('pc.retry'), run: () => retry.mutate() }
        : { label: translateUi('pc.disconnect'), run: () => connect.mutate(false) };
  return (
    <span className={settingsUi.value}>
      <span title={auth.auth.problem ?? undefined}>{spotifyText(auth)}</span>
      <button className={settingsUi.inlineButton} onClick={action.run} disabled={connect.isPending || retry.isPending}>
        {action.label}
      </button>
    </span>
  );
}

function spotifyText(auth: SpotifyAuthStatus): string {
  if (auth.state === 'checking') return translateUi('ui.checking');
  if (auth.state === 'unavailable') return translateUi('ui.not_available_in_this_version_yet');
  const { browserSignedIn, connected, signedIn, user } = auth.auth;
  if (!browserSignedIn) return translateUi('ui.not_signed_in_in_this_browser');
  if (!connected) return translateUi('set.disconnected');
  return signedIn ? translateUi('set.signed_in_as', { name: user?.name ?? translateUi('set.your_account') }) : translateUi('set.spotify_unreadable');
}

export function DiscordIntegration() {
  const status = useDiscord();
  const connect = useDiscordConnect();
  const disconnect = useDiscordDisconnect();
  const text = discordText(status);
  if (status.state !== 'ready' || !status.discord.available) return <span className={settingsUi.value}>{text}</span>;
  const connected = status.discord.connected;
  return (
    <span className={settingsUi.value}>
      <span title={status.discord.problem ?? undefined}>{text}</span>
      <button
        className={settingsUi.inlineButton}
        onClick={() => (connected ? disconnect.mutate() : connect.mutate())}
        disabled={connect.isPending || disconnect.isPending}
      >
        {connected ? translateUi('pc.disconnect') : translateUi('pc.connect')}
      </button>
    </span>
  );
}

function discordText(status: DiscordStatus): string {
  if (status.state === 'checking') return translateUi('ui.checking');
  if (status.state === 'unavailable') return translateUi('set.discord_not_in_build');
  const { available, connected, enabled, user, gateway, problem } = status.discord;
  if (!available) return translateUi('set.discord_not_in_build');
  if (!connected || !user) return translateUi('set.not_connected');
  if (!enabled) return translateUi('set.discord_presence_off', { name: user.name });
  if (gateway === 'error') return problem ?? translateUi('set.discord_error');
  if (gateway === 'ready') return translateUi('set.discord_showing', { name: user.name });
  if (gateway === 'connecting') return translateUi('set.discord_connecting', { name: user.name });
  return translateUi('set.discord_on', { name: user.name });
}

export function Toggle({
  label,
  detail,
  icon,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  detail?: string;
  icon?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`${settingsUi.controlRow} ${disabled ? 'opacity-50' : ''}`}>
      {icon && (
        <span className={settingsUi.rowIcon} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className={settingsUi.rowText}>
        <span>{label}</span>
        {detail && <span className={settingsUi.rowDetail}>{detail}</span>}
      </span>
      <LiquidSwitch checked={checked} disabled={disabled} onChange={onChange} />
    </label>
  );
}

/** Spotify Canvas behind the lyrics; only offered once signed in to Spotify. */
export function CanvasToggle() {
  const auth = useSpotifyAuth();
  const canvas = useSpotifySettings((s) => s.canvas);
  const setCanvas = useSpotifySettings((s) => s.setCanvas);
  if (auth.state !== 'ready' || !auth.auth.signedIn) return null;
  return (
    <Toggle
      label={translateUi('pc.spotify_canvas')}
      detail={translateUi('pc.spotify_s_looping_clip_behind_the')}
      icon={<SfEdFilm size={18} />}
      checked={canvas}
      onChange={setCanvas}
    />
  );
}

const ACTIVITY_TYPES: { value: DiscordPresenceOptions['activityType']; label: string }[] = [
  { value: 'listening', label: translateUi('pc.listening_to') },
  { value: 'playing', label: translateUi('pc.playing') },
  { value: 'watching', label: translateUi('pc.watching') },
  { value: 'competing', label: translateUi('pc.competing_in') },
];

const STATUSES: { value: DiscordPresenceOptions['status']; label: string }[] = [
  { value: 'online', label: translateUi('pc.online') },
  { value: 'idle', label: translateUi('pc.idle') },
  { value: 'dnd', label: translateUi('pc.do_not_disturb') },
  { value: 'invisible', label: translateUi('pc.invisible') },
];

/** The card as Discord will draw it, from the song playing and the options (DiscordScreen's preview). */
function DiscordPreview() {
  const np = usePlayer((s) => s.nowPlaying);
  const options = useDiscordOptions((s) => s.options);
  const verb = { listening: 'pc.listening_to', playing: 'pc.playing', watching: 'pc.watching', competing: 'pc.competing_in' }[options.activityType];
  const quality = options.showAudioQuality ? discordAudioQualityLine(np?.stream) : null;
  return (
    <section className={`${settingsUi.group} mt-3 p-4`} aria-label={translateUi('set.preview')}>
      <p className="mb-2 type-callout-emphasized text-secondary">
        {translateUi(verb)} {options.activityName.trim() || 'Auden'}
      </p>
      {np ? (
        <div className="flex items-center gap-3">
          {np.artworkUrl ? <img src={np.artworkUrl} alt="" className="size-16 flex-none squircle-[8px] object-cover" /> : <span className="size-16 flex-none squircle-[8px] bg-quaternary" />}
          <div className="min-w-0">
            <p className="truncate type-body-emphasized">{options.useDetails ? np.artist : np.title}</p>
            <p className="truncate type-body text-secondary">{options.useDetails ? np.title : np.artist}</p>
            {quality && <p className="truncate type-caption-1 text-key">{quality}</p>}
          </div>
        </div>
      ) : (
        <p className="type-body text-secondary">{translateUi('set.preview_idle')}</p>
      )}
    </section>
  );
}

/** Discord presence (prompt §7.3): opt-in, with the one-line warning, then how the card reads. */
export function DiscordSettings() {
  const status = useDiscord();
  const setEnabled = useDiscordEnabled();
  const options = useDiscordOptions((s) => s.options);
  const set = useDiscordOptions((s) => s.set);
  if (status.state !== 'ready' || !status.discord.available || !status.discord.connected) return null;
  const on = status.discord.enabled;
  return (
    <>
      <section className={settingsUi.group}>
        <Toggle label={translateUi('pc.show_what_you_re_playing')} checked={on} onChange={(v) => setEnabled.mutate(v)} />
      </section>
      <p className={settingsUi.footer}>{translateUi('set.presence_footer')}</p>
      <DiscordPreview />
      {on && (
        <>
          <h2 className={settingsUi.sectionHeader}>{translateUi('set.customize_card')}</h2>
          <section className={settingsUi.group}>
            <label className={settingsUi.controlRow}>
              <span>{translateUi('pc.activity')}</span>
              <Select
                label={translateUi('pc.activity')}
                value={options.activityType}
                options={ACTIVITY_TYPES}
                onChange={(activityType) => set({ activityType })}
              />
            </label>
            <label className={settingsUi.controlRow}>
              <span>{translateUi('pc.name')}</span>
              <input
                className={settingsUi.input}
                placeholder="Auden"
                value={options.activityName}
                onChange={(e) => set({ activityName: e.currentTarget.value })}
              />
            </label>
            <label className={settingsUi.controlRow}>
              <span>{translateUi('pc.status')}</span>
              <Select label={translateUi('pc.status')} value={options.status} options={STATUSES} onChange={(status) => set({ status })} />
            </label>
            <Toggle
              label={translateUi('pc.lead_with_the_song')}
              detail={translateUi('pc.member_lists_show_the_song_title')}
              checked={options.useDetails}
              onChange={(v) => set({ useDetails: v })}
            />
            <Toggle
              label={translateUi('set.discord_quality')}
              detail={translateUi('set.discord_quality_detail')}
              checked={options.showAudioQuality ?? false}
              onChange={(v) => set({ showAudioQuality: v })}
            />
          </section>
          <h2 className={settingsUi.sectionHeader}>{translateUi('set.buttons')}</h2>
          <section className={settingsUi.group}>
            <Toggle label={translateUi('pc.listen_button')} checked={options.button1Visible} onChange={(v) => set({ button1Visible: v })} />
            {options.button1Visible && (
              <label className={settingsUi.controlRow}>
                <span>{translateUi('pc.listen_button_text')}</span>
                <input
                  className={settingsUi.input}
                  placeholder={translateUi('ui.listen_on_youtube_music')}
                  value={options.button1Text}
                  onChange={(e) => set({ button1Text: e.currentTarget.value })}
                />
              </label>
            )}
            <Toggle label={translateUi('pc.auden_button')} checked={options.button2Visible} onChange={(v) => set({ button2Visible: v })} />
            {options.button2Visible && (
              <label className={settingsUi.controlRow}>
                <span>{translateUi('pc.auden_button_text')}</span>
                <input
                  className={settingsUi.input}
                  placeholder={translateUi('ui.visit_auden')}
                  value={options.button2Text}
                  onChange={(e) => set({ button2Text: e.currentTarget.value })}
                />
              </label>
            )}
          </section>
          <p className={settingsUi.footer}>
            {translateUi('pc.this_uses_your_discord_account_s')} {'{song_name}'},{' '}
            {'{artist_name}'} {translateUi('pc.and')} {'{album_name}'}.
          </p>
        </>
      )}
    </>
  );
}
