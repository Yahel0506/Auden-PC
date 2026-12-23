import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { audenKey } from '@/auden/db/queries';
import { listeningMonths } from '@/auden/stats/listening';
import { computeSummary, earliestDay, type IsoDay, type ReplayPeriod, type ReplaySummary } from '../summary';

/** The listening stored on this device, every month, kept fresh by the store's query sync. */
export function useListeningMonths() {
  return useQuery({ queryKey: audenKey('listening'), queryFn: listeningMonths });
}

/** Whether anything has been listened to on this device. Until the store answers, no: Replay is not offered and then taken away. */
export function useHasReplay(): boolean {
  return useListeningMonths().data?.some((month) => month.tracks.length > 0) ?? false;
}

export interface ReplayState {
  summary: ReplaySummary | null;
  /** The first day with any listening, or null when there is none: how far back the period row goes. */
  earliest: IsoDay | null;
  loading: boolean;
}

/** The Replay of [period] stretches back from now, worked out from the stored months. */
export function useReplaySummary(period: ReplayPeriod, offset: number): ReplayState {
  const months = useListeningMonths();
  const buckets = months.data;
  const summary = useMemo(
    () => (buckets ? computeSummary(buckets, period, offset, new Date()) : null),
    [buckets, period, offset],
  );
  const earliest = useMemo(() => (buckets ? earliestDay(buckets.map((b) => b.month)) : null), [buckets]);
  return { summary, earliest, loading: months.isPending };
}
