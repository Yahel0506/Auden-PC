import { Modal } from '@/components/Modal';
import { DialogButton } from '@/components/Dialog';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useQuery } from '@tanstack/react-query';
import { MdContentCopy } from '@/components/icons/mobile';
import { Spinner } from '@/components/icons/MenuIcons';
import { useEffect } from 'react';
import { create } from 'zustand';
import { formatDuration } from '@/components/music/links';
import { compactCount, fetchSongInfo, type SongInfoData } from '@/data/music/songInfo';
import type { Track } from '@/data/music/types';
import { usePlayer } from '@/state/player';
import { copyText } from '@/state/toast';
import { describeStream } from './NerdStats';

/** The phone's Song Info sheet: header, release/stats/credits metadata, and stream details while playing. */
interface SongInfoState {
  track: Track | null;
}

const useSongInfo = create<SongInfoState>()(() => ({ track: null }));

export function openSongInfo(track: Track): void {
  useSongInfo.setState({ track });
}

const close = () => useSongInfo.setState({ track: null });

const YT_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function SongInfoCard({ track }: { track: Track }) {
  const nowPlaying = usePlayer((s) => s.nowPlaying);
  const canFetchRemote = YT_VIDEO_ID.test(track.videoId);

  const query = useQuery<SongInfoData>({
    queryKey: ['music', 'song-info', track.videoId],
    queryFn: () => fetchSongInfo(track.videoId, track),
    enabled: canFetchRemote,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const info: SongInfoData | null = canFetchRemote
    ? (query.data ??
        (query.isError
          ? {
              album: track.album?.name ?? null,
              releaseYear: null,
              releaseDate: null,
              views: null,
              likes: null,
              comments: null,
              credits: [],
              failed: true,
            }
          : null))
    : {
        album: track.album?.name ?? null,
        releaseYear: null,
        releaseDate: null,
        views: null,
        likes: null,
        comments: null,
        credits: [],
        failed: false,
      };

  const playing =
    nowPlaying && (nowPlaying.videoId === track.videoId || nowPlaying.aliasVideoIds?.includes(track.videoId))
      ? nowPlaying
      : null;
  const isAddonSource = track.videoId.startsWith('src:');
  const artists = track.artists.map((a) => a.name).join(', ');
  const loading = canFetchRemote && query.isPending;

  const standardRows: [string, string | null][] = [
    [translateUi('song_info.album'), info?.album ?? track.album?.name ?? null],
    [translateUi('song_info.release_date'), info?.releaseDate ?? info?.releaseYear ?? null],
    [translateUi('song_info.views'), info?.views ? compactCount(info.views) : null],
    [translateUi('song_info.likes'), info?.likes ?? null],
    [translateUi('song_info.comments'), info?.comments ?? null],
  ];

  const extraRows: [string, string | null, boolean?][] = [
    [
      translateUi('song_info.duration'),
      track.durationSec || playing?.durationSec ? formatDuration(track.durationSec ?? playing!.durationSec) : null,
    ],
    [translateUi('song_info.explicit'), track.explicit ? translateUi('song_info.yes') : null],
    [translateUi('song_info.plays'), track.plays],
    [translateUi(isAddonSource ? 'song_info.source_id' : 'song_info.video_id'), track.videoId, true],
    [translateUi('song_info.playing_id'), playing && playing.videoId !== track.videoId ? playing.videoId : null, true],
    [translateUi('song_info.stream'), playing ? describeStream(playing) : null],
    [translateUi('song_info.format'), playing?.format ?? null],
    [translateUi('song_info.loudness'), playing?.loudnessDb != null ? `${playing.loudnessDb.toFixed(1)} dB` : null],
  ];

  return (
    <Modal role="dialog" aria-labelledby="song-info-title" width={340} onClose={close}>
      <div className="px-5 pt-4 pb-3.5 text-center">
        <h2 id="song-info-title" className="text-[17px] leading-[22px] font-bold tracking-[-0.01em]">
          {translateUi('ui.song_info')}
        </h2>
        <p className="mt-1 line-clamp-2 text-[13px] leading-[17px] font-medium text-primary">{track.title}</p>
        {artists && <p className="truncate text-[13px] leading-[17px] text-secondary">{artists}</p>}
      </div>

      <dl className="min-h-0 max-h-[460px] overflow-y-auto border-t border-(--menu-separator) px-5 pb-2 [scrollbar-width:none]">
        {standardRows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 border-t border-(--menu-separator) py-2.5 first:border-t-0">
            <dt className="w-[116px] shrink-0 text-[13px] leading-[18px] text-secondary">{label}</dt>
            <dd className="min-w-0 flex-1 text-right text-[13px] leading-[18px] break-words select-text">
              {value ? (
                <span className="text-primary">{value}</span>
              ) : loading ? (
                <Spinner size={14} className="ml-auto inline-block align-[-2px] text-secondary" aria-label={`${translateUi('ui.loading')} ${label}`} />
              ) : (
                <span className="text-tertiary">{translateUi('ui.unavailable')}</span>
              )}
            </dd>
          </div>
        ))}

        {extraRows
          .filter(([, value]) => value)
          .map(([label, value, copyable]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 border-t border-(--menu-separator) py-2.5">
              <dt className="w-[116px] shrink-0 text-[13px] leading-[18px] text-secondary">{label}</dt>
              <dd className="min-w-0 flex-1 text-right text-[13px] leading-[18px] break-words text-primary select-text">
                {copyable ? (
                  <span className="inline-flex max-w-full items-center justify-end gap-1.5">
                    <button
                      className="shrink-0 rounded-full p-1 text-secondary transition-colors hover:bg-(--menu-pressed) hover:text-primary"
                      aria-label={`${translateUi('ui.copy')} ${label}`}
                      onClick={() => void copyText(value!, translateUi('song_info.copied', { label }))}
                    >
                      <MdContentCopy size={13} />
                    </button>
                    <span className="min-w-0 break-all">{value}</span>
                  </span>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}

        {info?.credits.map((credit) => (
          <div key={`${credit.role}-${credit.text}`} className="flex items-baseline justify-between gap-4 border-t border-(--menu-separator) py-2.5">
            <dt className="w-[116px] shrink-0 text-[13px] leading-[18px] text-secondary">{credit.role}</dt>
            <dd className="min-w-0 flex-1 text-right text-[13px] leading-[18px] break-words text-primary select-text">
              {credit.text}
            </dd>
          </div>
        ))}

        {info?.failed && (
          <p className="pt-1 pb-2 text-[12px] leading-[16px] text-red">{translateUi('ui.couldn_t_load_full_song_info')}</p>
        )}
      </dl>

      <div className="flex shrink-0 flex-col gap-1.5 px-3.5 pt-3.5 pb-3.5">
        {info?.failed && <DialogButton onClick={() => void query.refetch()}>{translateUi('ui.retry')}</DialogButton>}
        <DialogButton tone="primary" onClick={close}>
          {translateUi('ui.done')}
        </DialogButton>
      </div>
    </Modal>
  );
}

/** Mounted once in AppShell. */
export function SongInfoDialog() {
  const track = useSongInfo((s) => s.track);

  useEffect(() => {
    if (!track) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [track]);

  if (!track) return null;

  return <SongInfoCard key={track.videoId} track={track} />;
}
