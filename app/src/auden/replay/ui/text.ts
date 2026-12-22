import { locale as appLocale, t as translateUi } from '@/auden/backup/ui/i18n';
import { formatHour, periodShort, weekStartFor, type ListeningAmount } from '../rows';
import { ReplayPeriod, type IsoDay, type ReplayLabel, type ReplaySummary } from '../summary';

/**
 * The Replay's words, as the phone's ReplayModel says them. Every string comes from the catalogue under `replay.*`
 * (the phone's replay_* names with the prefix moved); numbers and dates are formatted with Intl in the app's locale.
 */

/** A month's name in the listener's language, capitalised as a title: "November 2026". */
function monthTitle(year: number, month: number, l = appLocale): string {
  const text = new Intl.DateTimeFormat(l, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
  return text.charAt(0).toLocaleUpperCase(l) + text.slice(1);
}

/** English and German write a month with a capital ("in June"); the other languages the catalogue covers do not. */
const CAPITALISED_MONTHS = new Set(['en', 'de']);

/** A month's name alone, for "in June" / "en junio". */
function monthWord(year: number, month: number, l = appLocale): string {
  const text = new Intl.DateTimeFormat(l, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
  return CAPITALISED_MONTHS.has(l.split('-')[0]!.toLowerCase()) ? text : text.toLocaleLowerCase(l);
}

/** The period's own name: "This week", "Nov 3 – Nov 9" (short), "November 2026" or "2026". */
export function labelText(summary: ReplaySummary, l = appLocale): string {
  const label: ReplayLabel = summary.label;
  switch (label.kind) {
    case 'THIS_WEEK':
      return translateUi('replay.this_week');
    case 'WEEK_OF':
      return periodShort(ReplayPeriod.WEEK, summary.offset, summary.rangeStart, l) ?? '';
    case 'MONTH':
      return monthTitle(label.year, label.month, l);
    case 'YEAR':
      return String(label.year);
    case 'ALL_TIME':
      return translateUi('replay.title');
  }
}

/** The short name of a stretch for the period row: "This week", "3 Nov – 9 Nov", "nov". */
export function stretchName(period: ReplayPeriod, offset: number, today: IsoDay, l = appLocale): string {
  if (period === ReplayPeriod.WEEK) {
    if (offset === 0) return translateUi('replay.this_week');
    return periodShort(ReplayPeriod.WEEK, offset, weekStartFor(today, offset), l) ?? '';
  }
  const [y, m] = monthOfOffset(today, offset);
  return periodShort(ReplayPeriod.MONTH, offset, `${y}-${String(m).padStart(2, '0')}-01`, l) ?? '';
}

/** The year and month [offset] months back from [today] (`YYYY-MM-DD`). */
function monthOfOffset(today: IsoDay, offset: number): [number, number] {
  const [y, m] = today.split('-').map(Number) as [number, number, number];
  const idx = y * 12 + (m - 1) + offset;
  const year = Math.floor(idx / 12);
  return [year, idx - year * 12 + 1];
}

/** The tail of "You listened 1,284 minutes ...": "this week", "last week", "the week of ...", "in November". */
export function whenText(summary: ReplaySummary, l = appLocale): string {
  const { label } = summary;
  if (label.kind === 'THIS_WEEK') return translateUi('replay.when_this_week');
  if (label.kind === 'WEEK_OF') {
    if (summary.offset === -1) return translateUi('replay.when_last_week');
    return translateUi('replay.when_week_of', { value: periodShort(ReplayPeriod.WEEK, summary.offset, summary.rangeStart, l) ?? '' });
  }
  if (label.kind === 'MONTH') return translateUi('replay.when_in', { value: monthWord(label.year, label.month, l) });
  if (label.kind === 'YEAR') return translateUi('replay.when_in', { value: String(label.year) });
  return translateUi('replay.title');
}

/** Listening time as the phone's formatListening says it: "45 min", "3h 12m", "1,204 min". */
export function listeningText(amount: ListeningAmount): string {
  switch (amount.kind) {
    case 'MINUTES':
      return translateUi('replay.minutes_short', { minutes: amount.minutes });
    case 'HOURS_MINUTES':
      return translateUi('replay.hours_minutes_short', { hours: amount.hours, minutes: amount.minutes });
    case 'GROUPED_MINUTES':
      return translateUi('replay.minutes_grouped_short', { value: amount.minutes });
  }
}

/** "12 plays" (plural by the listener's language). */
export function playsText(count: number): string {
  return translateUi('replay.play_count', { count });
}

/** The hour's name in the listener's clock: "3 PM", "15 h". */
export const hourText = (hour: number, l = appLocale): string => formatHour(hour, l);
