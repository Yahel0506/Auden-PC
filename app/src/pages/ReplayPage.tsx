import { useState } from 'react';
import { maxBack, ReplayPeriod, todayOf } from '@/auden/replay/summary';
import { ReplayView } from '@/auden/replay/ui/ReplayView';
import { useReplaySummary } from '@/auden/replay/ui/useReplaySummary';

/** Replay: the listener's week or month on this device, with the stretches before it one step back at a time. */
export default function ReplayPage() {
  const [period, setPeriod] = useState<ReplayPeriod>(ReplayPeriod.WEEK);
  const [offset, setOffset] = useState(0);
  const { summary, earliest, loading } = useReplaySummary(period, offset);
  const today = todayOf(new Date());
  return (
    <ReplayView
      summary={summary}
      loading={loading}
      period={period}
      offset={offset}
      back={maxBack(period, earliest, today)}
      onPeriod={setPeriod}
      onOffset={setOffset}
      today={today}
    />
  );
}
