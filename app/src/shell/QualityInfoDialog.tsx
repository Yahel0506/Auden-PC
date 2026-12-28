import { useEffect } from 'react';
import { useUpgrades } from '@/addons/upgrade';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { DialogButton } from '@/components/Dialog';
import { Modal } from '@/components/Modal';
import { usePlayer, type NowPlaying } from '@/state/player';
import { useUi } from '@/state/ui';
import { formatSampleRate } from './audioPipeline';
import { qualityLabel, qualityOf } from './quality';
import { InfoRow } from './SongInfoDialog';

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
 * What the player's quality card turns into (QualityInfoAlert on the phone, AUD-51): the quality the song is heard in, as
 * measured on the stream being decoded, and nothing else: plain lines on the glass, a hairline between them. The path the
 * sound takes is a press further.
 */
function QualityInfo() {
  const nowPlaying = usePlayer((s) => s.nowPlaying);
  const isBitPerfect = usePlayer((s) => !s.mixing && Boolean(s.exclusiveState?.active));
  const upgrading = useUpgrades((s) => !!nowPlaying && s.upgrading.includes(nowPlaying.videoId));
  const stream = nowPlaying?.stream ?? null;
  const quality = qualityOf(stream, upgrading);
  const title = isBitPerfect ? 'Bit-Perfect' : quality ? qualityLabel(quality) : translateUi('settings_group.audio');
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
      <h2 className="shrink-0 px-6 pt-5 pb-3 text-center type-[600_16px/20px]">{title}</h2>
      <dl className="min-h-0 slim-scroll overflow-y-auto px-6 pb-1">
        {sound.map(([label, value]) => (
          <InfoRow key={label} label={label} value={value} />
        ))}
      </dl>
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

/** Mounted once in AppShell. It follows the queue, as the card does. */
export function QualityInfoDialog() {
  const open = useUi((s) => s.qualityInfoOpen);
  const playing = usePlayer((s) => s.queue[s.index] !== undefined);
  useEffect(() => {
    if (open && !playing) close();
  }, [open, playing]);
  return open && playing ? <QualityInfo /> : null;
}
