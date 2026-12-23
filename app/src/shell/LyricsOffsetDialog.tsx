import { t as translateUi } from '@/auden/backup/ui/i18n';
import { setOffset, setPerSong, useLyricsOffset } from '@/auden/lyrics/actions';
import { formatOffset } from '@/auden/lyrics/offset';
import { MAX_LYRICS_OFFSET_MS, MIN_LYRICS_OFFSET_MS } from '@/lyrics/settings';
import { LyricsModal } from './LyricsModal';

/** Coarse and fine steps, in ms: the sheet's ±0.5 s and ±0.1 s. */
const STEPS = [
  { ms: -500, label: '−0.5' },
  { ms: -100, label: '−0.1' },
  { ms: 100, label: '+0.1' },
  { ms: 500, label: '+0.5' },
] as const;

/**
 * The lyrics' timing, as the phone's offset sheet has it: whose it is (this song's, or every song's), the
 * value in seconds, steps either way, and reset. It reads the offset the panel plays with, so it moves as
 * the lines do. A song's own offset wins over the global one; "This song" starts from what is applied now.
 */
export function LyricsOffsetDialog({ songKey, onClose }: { songKey: string | null; onClose: () => void }) {
  const offset = useLyricsOffset(songKey);
  // The value this sheet edits: the song's own while "This song" is on, else the global one.
  const value = offset.perSong ? (offset.own ?? 0) : offset.global;
  const scopeButton = (active: boolean) =>
    `flex-1 squircle-[8px] py-1.5 type-callout-emphasized transition-colors ${
      active ? 'bg-page text-primary shadow-glass' : 'text-secondary hover:text-primary'
    } disabled:opacity-40`;

  return (
    <LyricsModal
      title={translateUi('lyrics_panel.offset')}
      description={translateUi('lyrics_panel.offset_description')}
      label={translateUi('lyrics_panel.offset')}
      onClose={onClose}
    >
      <div role="tablist" className="mb-4 flex gap-1 squircle-[10px] bg-quinary p-1">
        <button
          type="button"
          role="tab"
          aria-selected={offset.perSong}
          disabled={!songKey}
          className={scopeButton(offset.perSong)}
          onClick={() => songKey && void setPerSong(songKey, true, offset.effective)}
        >
          {translateUi('lyrics_panel.this_song')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!offset.perSong}
          className={scopeButton(!offset.perSong)}
          onClick={() => songKey && void setPerSong(songKey, false, 0)}
        >
          {translateUi('lyrics_panel.all_songs')}
        </button>
      </div>

      <div className="flex flex-col items-center gap-4 py-2">
        <span className="min-w-28 text-center type-title-1-emphasized tabular-nums" aria-live="polite">
          {formatOffset(value)}
        </span>
        <div className="flex items-center gap-2">
          {STEPS.map((step) => (
            <button
              key={step.label}
              type="button"
              className="min-w-14 rounded-pill bg-quinary px-3 py-2 type-callout-emphasized tabular-nums text-primary transition-colors hover:bg-quaternary disabled:opacity-40"
              aria-label={`${step.ms < 0 ? translateUi('lyrics_panel.decrease_offset') : translateUi('lyrics_panel.increase_offset')} ${Math.abs(step.ms) / 1000} s`}
              disabled={step.ms < 0 ? value <= MIN_LYRICS_OFFSET_MS : value >= MAX_LYRICS_OFFSET_MS}
              onClick={() => void setOffset(songKey, offset.perSong, value + step.ms)}
            >
              {step.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex justify-end">
        <button
          type="button"
          className="rounded-pill px-3 py-1.5 type-callout-emphasized text-key transition-colors enabled:hover:bg-quinary disabled:opacity-40"
          disabled={value === 0}
          onClick={() => void setOffset(songKey, offset.perSong, 0)}
        >
          {translateUi('lyrics_panel.reset')}
        </button>
      </div>
    </LyricsModal>
  );
}
