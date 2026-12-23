import { useQuery } from '@tanstack/react-query';
import { MdCheck, MdClose, MdDownload, MdSearch, SfTrash } from '@/components/icons/mobile';
import { Spinner } from '@/components/icons/MenuIcons';
import { useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { audenKey } from '@/auden/db/queries';
import { chooseProvider, deleteSavedVariant, downloadVariant, saveLyrics } from '@/auden/lyrics/actions';
import { fromStoredProvider, storedProviderLabel, toStoredProvider } from '@/auden/lyrics/names';
import { listVariants } from '@/auden/lyrics/store';
import type { LyricsResult, LyricsTrack, SourceState } from '@/lyrics/repository';
import { useLyricsSettings } from '@/lyrics/settings';
import { sourceById, sourceLabel, type LyricsSourceId } from '@/lyrics/sources';
import { useLyricsUi } from '@/lyrics/useLyrics';
import { LyricsModal } from './LyricsModal';

const section = 'mx-1 mt-4 mb-1.5 type-subhead-emphasized uppercase tracking-[0.06em] text-secondary first:mt-0';
const group = 'overflow-hidden squircle-[14px] bg-quinary';
const iconButton =
  'grid size-8 flex-none place-items-center rounded-full text-secondary transition-colors duration-100 enabled:hover:bg-quaternary enabled:hover:text-primary disabled:opacity-30';

/**
 * The lyrics panel's provider list, as the phone's provider sheet has it: each provider with its state
 * (the check on the one in use, and what each search found), a download or remove for keeping its lyrics
 * for this song, the song's saved variants, and "Best available" to go back to automatic.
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
  /** The provider the song is set to (picked now or remembered); null = Best available. */
  chosen: LyricsSourceId | null;
  result: LyricsResult | null | undefined;
  /** Whether what is on screen is already saved for the song. */
  saved: boolean;
  onClose: () => void;
}) {
  const order = useLyricsSettings((s) => s.order);
  const disabled = useLyricsSettings((s) => s.disabled);
  const sources = order.filter((id) => !disabled.includes(id));
  const states = useLyricsUi((s) => s.states[videoId]) ?? {};
  const variants = useQuery({
    queryKey: audenKey('lyrics_variant', songKey),
    queryFn: () => listVariants(songKey!),
    enabled: !!songKey,
  });
  const [downloading, setDownloading] = useState<LyricsSourceId | null>(null);
  const [message, setMessage] = useState('');
  const storedNames = new Set((variants.data ?? []).map((v) => v.provider));
  const labelOf = (id: LyricsSourceId) => sourceLabel(sourceById(id));

  const pick = (id: LyricsSourceId | null) => {
    onClose();
    void chooseProvider(videoId, id);
  };

  const download = async (id: LyricsSourceId) => {
    if (!songKey) return;
    setDownloading(id);
    setMessage('');
    try {
      const ok = await downloadVariant(songKey, track, id);
      if (!ok) setMessage(translateUi('lyrics_manage.provider_does_not_have_song', { provider: labelOf(id) }));
    } finally {
      setDownloading(null);
    }
  };

  const remove = (provider: string) => {
    void deleteSavedVariant(videoId, provider);
  };

  const canSave = !!result && result.source !== 'local' && !saved && !!songKey;

  return (
    <LyricsModal title={translateUi('lyrics_panel.choose_provider')} label={translateUi('lyrics_panel.choose_provider')} onClose={onClose} wide>
      <ul className={group}>
        <li className="flex items-center gap-3 px-3 py-2.5">
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
            disabled={!chosen}
            onClick={() => pick(null)}
          >
            <span className={`grid size-9 flex-none place-items-center rounded-full ${!chosen ? 'bg-key/20 text-key' : 'bg-quaternary text-secondary'}`}>
              {!chosen ? <MdCheck size={18} /> : <MdSearch size={17} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate type-body-emphasized ${!chosen ? '' : 'text-secondary'}`}>{translateUi('lyrics_panel.best_available')}</span>
              <span className="block truncate type-callout text-secondary">{translateUi('lyrics_panel.reset_to_automatic')}</span>
            </span>
          </button>
        </li>
      </ul>

      <h3 className={section}>{translateUi('lyrics_panel.providers')}</h3>
      <ul className={group}>
        {sources.map((id) => {
          const state: SourceState | undefined = states[id];
          const current = chosen === id;
          const stored = storedNames.has(toStoredProvider(id));
          const isDownloading = downloading === id;
          const enabled = !current && (state !== 'missing' || stored);
          const stateText = current && stored
            ? `${translateUi('lyrics_panel.provider_current')} · ${translateUi('lyrics_panel.provider_downloaded')}`
            : current
              ? translateUi('lyrics_panel.provider_current')
              : stored
                ? translateUi('lyrics_panel.provider_downloaded')
                : state === 'found'
                  ? translateUi('lyrics_panel.provider_found')
                  : state === 'missing'
                    ? translateUi('lyrics_panel.provider_not_found')
                    : state === 'pending'
                      ? translateUi('lyrics_panel.provider_fetching')
                      : translateUi('lyrics_panel.provider_not_fetched');
          const icon = state === 'pending' && !current ? (
            <Spinner size={17} />
          ) : current || state === 'found' ? (
            <MdCheck size={18} />
          ) : state === 'missing' ? (
            <MdClose size={17} />
          ) : (
            <MdSearch size={17} />
          );
          const canDownload = !!songKey && !stored && !isDownloading && state !== 'missing';
          return (
            <li key={id} className="flex items-center gap-2 px-3 py-2.5 [&+&]:border-t-[0.5px] [&+&]:border-t-divider">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
                disabled={!enabled}
                onClick={() => pick(id)}
              >
                <span
                  className={`grid size-9 flex-none place-items-center rounded-full ${current ? 'bg-key/20 text-key' : 'bg-quaternary text-secondary'}`}
                >
                  {icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate type-body-emphasized ${current ? '' : 'text-secondary'}`}>{labelOf(id)}</span>
                  <span className="block truncate type-callout text-secondary">{stateText}</span>
                </span>
              </button>
              {stored ? (
                <button
                  type="button"
                  className={iconButton}
                  aria-label={translateUi('lyrics_panel.remove_download')}
                  title={translateUi('lyrics_panel.remove_download')}
                  onClick={() => remove(toStoredProvider(id))}
                >
                  <SfTrash size={16} />
                </button>
              ) : isDownloading ? (
                <span className="grid size-8 flex-none place-items-center">
                  <Spinner size={16} className="text-secondary" />
                </span>
              ) : (
                <button
                  type="button"
                  className={iconButton}
                  aria-label={translateUi('lyrics_panel.download_lyrics')}
                  title={translateUi('lyrics_panel.download_lyrics')}
                  disabled={!canDownload}
                  onClick={() => void download(id)}
                >
                  <MdDownload size={16} />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {(variants.data?.length ?? 0) > 0 && (
        <>
          <h3 className={section}>{translateUi('lyrics_manage.saved_lyrics')}</h3>
          <ul className={group}>
            {variants.data!.map((variant) => {
              const id = fromStoredProvider(variant.provider);
              const isChosen = !!id && chosen === id;
              const name = id ? labelOf(id) : storedProviderLabel(variant.provider);
              return (
                <li key={variant.provider} className="flex items-center gap-2 px-3 py-2.5 [&+&]:border-t-[0.5px] [&+&]:border-t-divider">
                  <span className="min-w-0 flex-1 truncate type-body-emphasized">{name}</span>
                  {isChosen ? (
                    <span className="flex-none type-callout text-key">{translateUi('lyrics_panel.provider_current')}</span>
                  ) : (
                    <button
                      type="button"
                      className="flex-none squircle-[8px] px-2.5 py-1 type-callout-emphasized text-key transition-colors enabled:hover:bg-quaternary"
                      disabled={!id}
                      onClick={() => id && pick(id)}
                    >
                      {translateUi('lyrics_panel.use_for_this_song')}
                    </button>
                  )}
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={translateUi('lyrics_panel.remove_download')}
                    title={translateUi('lyrics_panel.remove_download')}
                    onClick={() => remove(variant.provider)}
                  >
                    <SfTrash size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {message && <p className="mx-1 mt-3 type-callout text-secondary">{message}</p>}

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          className="rounded-pill px-3 py-1.5 type-callout-emphasized text-key transition-colors enabled:hover:bg-quinary disabled:opacity-40"
          disabled={!canSave}
          onClick={() => {
            if (result) void saveLyrics(track, result);
          }}
        >
          {saved ? translateUi('shell_lyricspanel_saved_for_this_song') : translateUi('shell_lyricspanel_save_these_lyrics')}
        </button>
      </div>
    </LyricsModal>
  );
}
