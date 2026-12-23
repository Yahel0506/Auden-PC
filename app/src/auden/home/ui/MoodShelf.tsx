import { useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { LogoMark } from '@/components/icons/LogoMark';
import { ShelfScroller, ShelfTitle } from '@/components/music/ShelfView';
import { playList } from '@/components/music/play';
import { shelfHeader, shelfSection } from '@/components/shelf';
import { toast } from '@/state/toast';
import { emblemPaths } from '../moodEmblems';
import { moodQueue } from '../moodStation';
import { CORE_MOODS, MOODS, type Mood } from '../moods';

const moodName = (mood: Mood) => translateUi(`moods.${mood.id}`);

/** A mood's emblem at rest, as the phone draws it: 70% of the tile, 2 px round strokes in the mood's own colour. */
export function MoodEmblem({ mood }: { mood: Mood }) {
  const parts = emblemPaths(mood.id);
  const clips = parts.filter((p) => p.clipCircle);
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-[15%] size-[70%]" fill="none" stroke={mood.light} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" overflow="visible" aria-hidden="true">
      {clips.length > 0 && (
        <defs>
          <clipPath id={`mood-clip-${mood.id}`}>
            <circle cx={clips[0]!.clipCircle![0]} cy={clips[0]!.clipCircle![1]} r={clips[0]!.clipCircle![2]} />
          </clipPath>
        </defs>
      )}
      {parts.map((part, i) => (
        <path
          key={i}
          d={part.d}
          // A dash is a share of the emblem's side, as on the phone, so a dashed line scales with it.
          vectorEffect={part.dash ? undefined : 'non-scaling-stroke'}
          strokeWidth={part.dash ? 1.4 : undefined}
          strokeOpacity={part.fill || part.dot ? 0 : part.opacity}
          fill={part.fill || part.dot ? mood.light : 'none'}
          fillOpacity={part.fill ? part.opacity : 1}
          strokeDasharray={part.dash ? part.dash.join(' ') : undefined}
          clipPath={part.clipCircle ? `url(#mood-clip-${mood.id})` : undefined}
          transform={part.transform}
        />
      ))}
    </svg>
  );
}

/** A mood's square tile and its name under it, the size of a shelf card; it plays the mood's station. */
function MoodTile({ mood, busy, onPlay }: { mood: Mood; busy: boolean; onPlay: (mood: Mood) => void }) {
  return (
    <button type="button" className="group/square flex w-full min-w-0 flex-col gap-2.5 text-left" aria-busy={busy || undefined} onClick={() => onPlay(mood)}>
      <span
        className={`relative isolate block aspect-square w-full overflow-hidden squircle-[12px] artwork-stroke transition-[opacity,scale] duration-150 group-focus-visible/square:scale-[1.02] ${busy ? 'opacity-60' : ''}`}
        style={{ backgroundColor: mood.colour }}
      >
        <MoodEmblem mood={mood} />
        <LogoMark size={13} className="absolute top-2 right-2 text-white" />
      </span>
      <span className="truncate type-body group-hover/square:underline group-focus-visible/square:underline">{moodName(mood)}</span>
    </button>
  );
}

/**
 * Home's Find Your Mood: Apple's seven moods in a row, each a station of the listener's own scene (the phone's
 * FindYourMoodShelf); Show all spreads every mood and activity in place, since the desktop has no page for them.
 */
export function MoodShelf() {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const title = translateUi('moods.find_your_mood');
  const play = (mood: Mood) => {
    if (busy) return;
    setBusy(mood.id);
    const source = { title: moodName(mood), type: 'other' as const, id: `mood-${mood.id}` };
    moodQueue(mood)
      .then((songs) => playList(songs, 0, { source }))
      .catch(() => toast(translateUi('moods.empty')))
      .finally(() => setBusy(null));
  };
  const tiles = (all ? MOODS : MOODS.slice(0, CORE_MOODS)).map((mood) => (
    <li key={mood.id}>
      <MoodTile mood={mood} busy={busy === mood.id} onPlay={play} />
    </li>
  ));
  return (
    <section className={shelfSection} aria-label={title}>
      <div className={`${shelfHeader} justify-between`}>
        <ShelfTitle title={title} className="type-title-2-emphasized" />
        <button type="button" className="type-callout-emphasized text-key hover:underline" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {translateUi(all ? 'moods.show_less' : 'moods.show_all')}
        </button>
      </div>
      {all ? (
        <ul className="mx-(--body-gutter) grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-5 gap-y-6 @min-[1000px]/page:grid-cols-5 @min-[1320px]/page:grid-cols-6">{tiles}</ul>
      ) : (
        <ShelfScroller kind="square">{tiles}</ShelfScroller>
      )}
    </section>
  );
}
