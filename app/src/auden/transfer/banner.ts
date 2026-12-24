import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useJobs } from '../jobs/jobs';
import { useTransfer } from './session';

/**
 * A transfer goes on when its page is left: then, and only then, it is one line on the job banner (the page has its own
 * bar), whatever the number of lists being copied.
 */
const JOB = 'transfer';
let away = false;
let unsubscribe: (() => void) | null = null;

function sync(): void {
  const jobs = useJobs.getState();
  const job = jobs.jobs.find((j) => j.id === JOB);
  const { phase, progress, results } = useTransfer.getState();
  if (!away) {
    if (job) jobs.dismiss(JOB);
    return;
  }
  if (phase === 'running') {
    if (!job) jobs.start({ id: JOB, title: translateUi('transfer.title'), total: 1, cancel: () => useTransfer.getState().cancel() });
    if (progress) jobs.update(JOB, { done: progress.index + 1, total: progress.units, detail: `${Math.round(progress.fraction * 100)} %` });
  } else if (job && !job.finished) {
    if (phase === 'done') jobs.finish(JOB, translateUi(results.some((r) => r.error === 'blocked') ? 'transfer.blocked_title' : 'transfer.done_title'));
    else if (phase === 'failed') jobs.finish(JOB, translateUi('transfer.error'));
    else jobs.dismiss(JOB);
  }
}

/** Whether the transfer's page is away, so its progress belongs on the banner. */
export function showTransferOnBanner(show: boolean): void {
  away = show;
  unsubscribe ??= useTransfer.subscribe(sync);
  sync();
}
