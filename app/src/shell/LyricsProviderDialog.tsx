import { useQuery } from '@tanstack/react-query';
import { SfDownload, SfDownloaded, SfStarFill, SfTrash } from '@/components/icons/mobile';
import { Spinner } from '@/components/icons/MenuIcons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { audenKey } from '@/auden/db/queries';
import { addOwnLyrics, chooseProvider, deleteSavedVariant, downloadVariant, saveLyrics } from '@/auden/lyrics/actions';
import { fromStoredProvider, storedProviderLabel, toStoredProvider } from '@/auden/lyrics/names';
import { lyricsBeside, NoLyricsInFileError } from '@/auden/lyrics/own';
import { listVariants } from '@/auden/lyrics/store';
import { Modal } from '@/components/Modal';
import { LYRICS_ACCEPT } from '@/lyrics/file';
import type { LyricsResult, LyricsTrack, SourceState } from '@/lyrics/repository';
import { useLyricsSettings } from '@/lyrics/settings';
import { isOwnSource, sourceById, sourceLabel, type LyricsSourceId } from '@/lyrics/sources';
import { useLyricsUi } from '@/lyrics/useLyrics';
import { usePlayer } from '@/state/player';

/**
 * The lyrics provider chooser, as one of the app's alerts (LyricsProviderAlert.kt of the phone): each provider in a box of its own, the one
 * in use lit, with what its search found and a way to keep its lyrics for this song without having to use them. The star is the song's
 * favourite, always asked first for it. Above them, the listener's own words: the file beside the song in their folder, and one they choose.
 */
export function LyricsProviderDialog({
  videoId,
  songKey,
  track,
  chosen,
  result,
  saved,
  onClose,
}: {
  videoId: string;
  songKey: string | null;
  track: LyricsTrack;
  /** The provider the song is set to (picked now, its favourite or remembered); null = Best available. */
  chosen: LyricsSourceId | null;
  result: LyricsResult | null | undefined;
  /** Whether what is on screen is already saved for the song. */
  saved: boolean;
  onClose: () => void;
}) {
  const order = useLyricsSettings((s) => s.order);
  const disabled = useLyricsSettings((s) => s.disabled);
  const favorite = useLyricsSettings((s) => (songKey ? s.favorites[songKey] : undefined));
  const states = useLyricsUi((s) => s.states[videoId]) ?? {};
  const variants = useQuery({
    queryKey: audenKey('lyrics_variant', songKey),
    queryFn: () => listVariants(songKey!),
    enabled: !!songKey,
  });
  const [downloading, setDownloading] = useState<LyricsSourceId | null>(null);
  const [message, setMessage] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const beside = usePlayer((s) => {
    const playing = s.queue[s.index]?.track;
    return !!playing && playing.videoId === videoId && !!lyricsBeside(playing);
  });
  const kept = (variants.data ?? []).map((v) => v.provider);
  const labelOf = (id: LyricsSourceId) => sourceLabel(sourceById(id));
  // The lyrics on screen say whose they are; a provider picked by hand is current while it is asked, too.
  const current = chosen ?? (result && result.source !== 'local' ? result.source : null);
  const sources = order.filter((id) => !disabled.includes(id) || kept.includes(toStoredProvider(id)) || id === current);
  /** Saved from a provider this app does not ask: there to be read and removed. */
  const unknown = kept.filter((provider) => !fromStoredProvider(provider));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [box, row] = [list.current, list.current?.querySelector('[aria-checked="true"]')?.parentElement];
    if (box && row) box.scrollTop = row.offsetTop - box.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
  }, []);

  const pick = (id: LyricsSourceId | null) => {
    onClose();
    void chooseProvider(videoId, id);
  };

  const download = async (id: LyricsSourceId) => {
    if (!songKey) return;
    setMessage('');
    // What is on screen is kept as it is; anyone else's is asked for.
    if (result?.source === id && !saved) return void saveLyrics(track, result);
    setDownloading(id);
    try {
      const ok = await downloadVariant(songKey, track, id);
      if (!ok) setMessage(translateUi('lyrics_manage.provider_does_not_have_song', { provider: labelOf(id) }));
    } finally {
      setDownloading(null);
    }
  };

  const ownKept = kept.includes(toStoredProvider('own'));
  const addOwn = async (file: File) => {
    setMessage('');
    try {
      await addOwnLyrics(videoId, file);
      onClose();
    } catch (e) {
      if (!(e instanceof NoLyricsInFileError)) console.warn('[lyrics] the chosen file was not kept', e);
      setMessage(translateUi('lyrics_panel.own_unreadable', { name: file.name }));
    }
  };

  const statusOf = (state: SourceState | undefined, isCurrent: boolean, stored: boolean) => {
    if (isCurrent || stored) return [isCurrent && translateUi('lyrics_panel.provider_current'), stored && translateUi('lyrics_panel.provider_downloaded')].filter(Boolean).join(' · ');
    if (state === 'found') return translateUi('lyrics_panel.provider_found');
    if (state === 'missing') return translateUi('lyrics_panel.provider_not_found');
    if (state === 'pending') return translateUi('lyrics_panel.provider_fetching');
    return translateUi('lyrics_panel.provider_not_fetched');
  };

  const isFavorite = !!current && favorite === current;
  const title = translateUi('lyrics_panel.choose_provider');
  return (
    <Modal role="dialog" aria-label={title} width={340} onClose={onClose}>
      <header className="shrink-0 px-5 pt-5 pb-4 text-center">
        <h2 className="type-[600_16px/20px]">{title}</h2>
        {track.title && <p className="mt-1 truncate type-[400_13px/17px] text-secondary">{track.title}</p>}
      </header>

      <div ref={list} className="flex max-h-[380px] min-h-0 flex-col gap-1.5 overflow-y-auto overscroll-contain px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0" role="radiogroup" aria-label={title}>
        {beside && (
          <ProviderRow
            label={labelOf('folder')}
            status={translateUi(current === 'folder' ? 'lyrics_panel.own_in_use' : 'lyrics_panel.folder_found')}
            current={current === 'folder'}
            available
            onClick={() => (current === 'folder' ? undefined : pick('folder'))}
          />
        )}
        <ProviderRow
          label={labelOf('own')}
          status={translateUi(current === 'own' ? 'lyrics_panel.own_current' : ownKept ? 'lyrics_panel.own_saved' : 'lyrics_panel.own_add')}
          current={current === 'own'}
          available
          onClick={() => (ownKept && current !== 'own' ? pick('own') : picker.current?.click())}
          keep={ownKept ? 'kept' : null}
          keepLabel={translateUi('lyrics_panel.own_remove')}
          onKeep={() => void deleteSavedVariant(videoId, toStoredProvider('own'))}
        />
        <input
          ref={picker}
          type="file"
          accept={LYRICS_ACCEPT}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void addOwn(file);
          }}
        />
        {sources.map((id) => {
          const state = states[id];
          const isCurrent = current === id;
          const stored = kept.includes(toStoredProvider(id));
          return (
            <ProviderRow
              key={id}
              label={labelOf(id)}
              status={statusOf(state, isCurrent, stored)}
              current={isCurrent}
              // Saved lyrics need no lookup: they can be chosen whatever the search says.
              available={state !== 'missing' || stored}
              favorite={favorite === id}
              busy={state === 'pending' && !isCurrent && downloading !== id}
              onClick={() => (isCurrent && chosen === id ? undefined : pick(id))}
              keep={
                downloading === id ? 'busy' : stored ? 'kept' : songKey && state !== 'missing' ? 'offered' : null
              }
              onKeep={() => (stored ? void deleteSavedVariant(videoId, toStoredProvider(id)) : void download(id))}
            />
          );
        })}
        {unknown.map((provider) => (
          <ProviderRow
            key={provider}
            label={storedProviderLabel(provider)}
            status={translateUi('lyrics_panel.provider_downloaded')}
            current={false}
            available={false}
            favorite={false}
            busy={false}
            keep="kept"
            onKeep={() => void deleteSavedVariant(videoId, provider)}
          />
        ))}
      </div>

      {message && <p className="shrink-0 px-6 pt-3 text-center type-callout text-secondary" role="status">{message}</p>}

      <div className="flex shrink-0 flex-col gap-1.5 px-4 pt-3.5 pb-4">
        <Answer
          disabled={!songKey || !current || isOwnSource(current)}
          onClick={() => songKey && current && useLyricsSettings.getState().setFavorite(songKey, isFavorite ? null : current)}
        >
          <SfStarFill size={17} aria-hidden className={isFavorite ? '' : 'opacity-60'} />
          {translateUi(isFavorite ? 'lyrics_panel.favorite_remove' : 'lyrics_panel.favorite_set')}
        </Answer>
        {chosen && <Answer onClick={() => pick(null)}>{translateUi('lyrics_panel.reset_to_automatic')}</Answer>}
        <Answer primary onClick={onClose}>{translateUi('ui.done')}</Answer>
      </div>
    </Modal>
  );
}

function Answer({ primary, disabled, onClick, children }: { primary?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex h-10 w-full items-center justify-center gap-2 rounded-pill px-4 type-[500_14px/18px] transition-[filter] duration-150 enabled:hover:brightness-110 enabled:active:brightness-90 disabled:opacity-40 ${
        primary ? 'bg-key font-semibold text-white' : 'bg-(--alert-quiet)'
      }`}
    >
      {children}
    </button>
  );
}

function ProviderRow({ label, status, current, available, favorite = false, busy = false, keep = null, keepLabel: ownKeepLabel, onClick, onKeep }: {
  label: string;
  status: string;
  current: boolean;
  available: boolean;
  favorite?: boolean;
  busy?: boolean;
  /** Its lyrics for this song: kept, on their way, offered, or nothing to keep. */
  keep?: 'kept' | 'busy' | 'offered' | null;
  /** What the button beside it does, where it is not a download. */
  keepLabel?: string;
  onClick?: () => void;
  onKeep?: () => void;
}) {
  const keepLabel = ownKeepLabel ?? translateUi(keep === 'kept' ? 'lyrics_panel.remove_download' : 'lyrics_panel.download_lyrics');
  return (
    <div
      className={`flex min-h-[54px] items-center rounded-[18px] pe-2 transition-colors duration-(--spring-app-duration,300ms) ${
        current ? 'bg-current/24' : available ? 'bg-current/8 has-[[role=radio]:hover]:bg-current/13' : 'bg-current/8'
      }`}
    >
      <button
        type="button"
        role="radio"
        aria-checked={current}
        disabled={!available}
        onClick={onClick}
        // Only the words fade where there is nothing to choose: the box stays as the others are.
        className="flex min-w-0 flex-1 items-center self-stretch py-1.5 ps-4 text-start disabled:opacity-40"
      >
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${current ? 'type-[600_15px/19px]' : 'type-[400_15px/19px]'}`}>{label}</span>
          <span className="block truncate type-[400_12px/15px] opacity-65">{status}</span>
        </span>
      </button>
      {busy && <Spinner size={16} className="ms-2 opacity-70" />}
      <SfStarFill
        size={18}
        role="img"
        aria-hidden={!favorite}
        aria-label={favorite ? translateUi('lyrics_panel.favorite') : undefined}
        className={`ms-1 flex-none transition-[scale,opacity,width] duration-300 [transition-timing-function:var(--spring-app)] ${favorite ? '' : 'w-0 scale-0 opacity-0'}`}
      />
      {keep === 'busy' ? (
        <span className="grid size-9 flex-none place-items-center"><Spinner size={17} className="opacity-70" /></span>
      ) : (
        keep && (
          <button
            type="button"
            className="grid size-9 flex-none place-items-center rounded-full transition-colors duration-100 hover:bg-current/12"
            aria-label={`${keepLabel}: ${label}`}
            title={keepLabel}
            onClick={onKeep}
          >
            {keep === 'kept' && ownKeepLabel ? <SfTrash size={18} aria-hidden /> : keep === 'kept' ? <SfDownloaded size={20} aria-hidden /> : <SfDownload size={21} aria-hidden />}
          </button>
        )
      )}
    </div>
  );
}
