import { useEffect } from 'react';
import { useUpgrades } from '@/addons/upgrade';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { DialogButton } from '@/components/Dialog';
import { Modal } from '@/components/Modal';
import { compactCount } from '@/data/music/songInfo';
import type { Track } from '@/data/music/types';
import { usePlayer, type NowPlaying } from '@/state/player';
import { useUi } from '@/state/ui';
import { formatSampleRate } from './audioPipeline';
import { qualityLabel, qualityOf } from './quality';
import { InfoRow, useSongFacts } from './SongInfoDialog';

const close = () => useUi.getState().setQualityInfoOpen(false);

/** What is known of the stream, a label and its value each. A figure nobody has stated is left out. */
export function streamRows(stream: NowPlaying['stream'], format: string | null): [string, string][] {
  if (!stream) return [];
  const channels = stream.channels ? ({ 1: translateUi('ui.mono'), 2: translateUi('ui.stereo') } as Record<number, string>)[stream.channels] : null;
  const rows: [string, string | null | undefined][] = [
    ['ui.source', stream.mode === 'local' ? translateUi('ui.local_file') : stream.mode === 'addon' ? stream.client : 'YouTube'],
    ['ui.format', stream.codec ?? format],
    ['ui.bit_depth', stream.bitDepth ? `${stream.bitDepth}-bit` : null],
    ['ui.sample_rate', stream.sampleRateHz ? formatSampleRate(stream.sampleRateHz) : null],
    ['ui.bitrate', stream.bitrateKbps ? `${stream.bitrateKbps} kbps` : null],
    ['ui.channels', channels ?? (stream.channels ? String(stream.channels) : null)],
  ];
  return rows.flatMap(([key, value]) => (value ? [[translateUi(key), value] as [string, string]] : []));
}

/**
 * What the player's quality bubble turns into (QualityInfoAlert on the phone, AUD-51): the quality the song is heard in, as
 * measured on the stream being decoded, and under it the song's own facts. The path the sound takes is a press further.
 */
function QualityInfo({ track }: { track: Track }) {
  const nowPlaying = usePlayer((s) => s.nowPlaying);
  const isBitPerfect = usePlayer((s) => !s.mixing && Boolean(s.exclusiveState?.active));
  const upgrading = useUpgrades((s) => !!nowPlaying && s.upgrading.includes(nowPlaying.videoId));
  const { info, loading } = useSongFacts(track);
  const stream = nowPlaying?.stream ?? null;
  const quality = qualityOf(stream, upgrading);
  const title = isBitPerfect ? 'Bit-Perfect' : quality ? qualityLabel(quality) : translateUi('ui.song_info');
  const artists = track.artists.map((a) => a.name).join(', ');
  const sound = streamRows(stream, nowPlaying?.format ?? null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <Modal role="dialog" aria-label={title} onClose={close}>
      <header className="shrink-0 px-6 pt-5 pb-3 text-center">
        <h2 className="type-[600_16px/20px]">{title}</h2>
        <p className="mt-1 line-clamp-2 type-[400_13px/17px] text-secondary">{track.title}</p>
        {artists && <p className="truncate type-[400_13px/17px] text-secondary">{artists}</p>}
      </header>
      <div className="min-h-0 slim-scroll overflow-y-auto px-6 pb-1">
        {sound.length > 0 && (
          <dl className="border-t border-(--menu-separator)">
            {sound.map(([label, value]) => (
              <InfoRow key={label} label={label} value={value} />
            ))}
          </dl>
        )}
        {/* The title says it already where there is no quality to announce. */}
        {(quality || isBitPerfect) && (
          <h3 className="border-t border-(--menu-separator) pt-4 pb-1 type-[600_13px/18px] text-secondary">{translateUi('ui.song_info')}</h3>
        )}
        <dl>
          <InfoRow label={translateUi('song_info.album')} value={info?.album ?? track.album?.name} loading={loading} />
          <InfoRow label={translateUi('song_info.release_date')} value={info?.releaseDate ?? info?.releaseYear} loading={loading} />
          <InfoRow label={translateUi('song_info.views')} value={info?.views ? compactCount(info.views) : null} loading={loading} />
          <InfoRow label={translateUi('song_info.likes')} value={info?.likes} loading={loading} />
        </dl>
      </div>
      <div className="flex shrink-0 justify-end gap-2 px-5 pt-3 pb-5">
        <DialogButton
          onClick={() => {
            close();
            useUi.getState().setAudioPipelineOpen(true);
          }}
        >
          {translateUi('ui.audio_pipeline')}
        </DialogButton>
        <DialogButton tone="primary" onClick={close}>
          {translateUi('ui.done')}
        </DialogButton>
      </div>
    </Modal>
  );
}

/** Mounted once in AppShell. It follows the queue, as the bubble does. */
export function QualityInfoDialog() {
  const open = useUi((s) => s.qualityInfoOpen);
  const track = usePlayer((s) => s.queue[s.index]?.track ?? null);
  useEffect(() => {
    if (open && !track) close();
  }, [open, track]);
  return open && track ? <QualityInfo track={track} /> : null;
}
