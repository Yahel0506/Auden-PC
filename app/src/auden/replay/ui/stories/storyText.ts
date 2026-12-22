import { locale as appLocale, t as translateUi } from '@/auden/backup/ui/i18n';
import { formatListening, type HeadlineRun } from '../../rows';
import { ReplayPeriod, type ReplaySummary } from '../../summary';
import { hourText, labelText, listeningText, playsText } from '../text';

/** A message under the stories' namespace: `replay.stories_<name>`. */
export function sr(key: string, values?: Record<string, string | number>): string {
  return translateUi(`replay.stories_${key}`, values);
}

/** One run of a card's sentence in words, and whether it is the emphasised part. */
export interface StoryRun {
  text: string;
  bold: boolean;
}

/** The sentence at the top of a card, with each key looked up: `replay_songs_end` reads `replay.stories_songs_end`. */
export function headlineRuns(summary: ReplaySummary, runs: HeadlineRun[]): StoryRun[] {
  return runs.map((run) => {
    if ('literal' in run) return { text: run.literal, bold: run.bold };
    if (run.key === 'replay_label') return { text: inSentence(periodName(summary)), bold: run.bold };
    const values: Record<string, string | number> = {};
    for (const [name, value] of Object.entries(run.params)) if (typeof value !== 'object') values[name] = value;
    return { text: sr(run.key.replace(/^replay_/, ''), values), bold: run.bold };
  });
}

/** English and German write a month with a capital in the middle of a sentence; the other languages do not. */
const CAPITALISED = new Set(['en', 'de']);

/** [name] as it reads inside a sentence: lower case at its start in the languages that do not capitalise months. */
export function inSentence(name: string, l = appLocale): string {
  if (CAPITALISED.has(l.split('-')[0]!.toLowerCase())) return name;
  return name.charAt(0).toLocaleLowerCase(l) + name.slice(1);
}

/** The period's name for the story's chrome and its last sentence: "This week", "November 2026", "All time". */
export function periodName(summary: ReplaySummary, l = appLocale): string {
  return summary.period === ReplayPeriod.ALL_TIME ? sr('all_time') : labelText(summary, l);
}

/** The line under the minutes card: the hours (when there is one), the plays and the busiest hour. */
export function minutesLine(summary: ReplaySummary): string {
  const plays = playsText(summary.totalPlays);
  const peak = summary.peakHour;
  if (summary.hours >= 1) {
    const hours = sr('hours', { hours: summary.hours });
    return peak === null ? sr('across_hours_plain', { hours, plays }) : sr('across_hours', { hours, plays, hour: hourText(peak) });
  }
  return peak === null ? sr('across_plain', { plays }) : sr('across', { plays, hour: hourText(peak) });
}

/** "45 min · 12 plays": the lead of a chart. */
export function leadStats(ms: number, plays: number): string {
  return `${listeningText(formatListening(ms))} · ${playsText(plays)}`;
}
