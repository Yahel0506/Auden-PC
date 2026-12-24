import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { number, t as translateUi } from '@/auden/backup/ui/i18n';
import { searchSongs } from '@/data/music/api';
import { cancelIdentify, startIdentify, useIdentify } from '../identify/identifier';
import { refreshRoots, useRoots } from '../roots';
import { scanRoot, useScan } from '../scan/indexer';
import { useReviewRows, useUnlinkedCount } from './data';
import { ReviewSheet } from './ReviewSheet';


export const deviceButton = 'type-callout-emphasized text-key hover:underline disabled:opacity-50';
export const deviceCard = 'mx-(--body-gutter) mb-3 flex items-center gap-3 rounded-[12px] bg-quinary px-4 py-3 type-callout';

let scanned = false;

/**
 * What the device's files need on entry: the folders' access refreshed and the connected ones brought up to date
 * (once per visit to the app, not once per page). Looking the files up on YouTube Music is left to its button: a big
 * folder is thousands of searches, enough for YouTube to cut the connection off.
 */
export function useDeviceSync() {
  const error = useScan((s) => s.error);
  const identifyError = useIdentify((s) => s.error);
  useEffect(() => {
    if (error) console.error('Auden local library scan failed', error);
    if (identifyError) console.error('Auden YouTube Music identification failed', identifyError);
  }, [error, identifyError]);
  useEffect(() => {
    if (scanned) return;
    scanned = true;
    void refreshRoots().then(() => {
      const { roots: rs, access: ac } = useRoots.getState();
      for (const r of rs) if (ac[r.id] === 'granted') void scanRoot(r.id);
    });
  }, []);
}

/** The button that looks the files up on YouTube Music, its progress (a scan's is the job banner, on every page), their errors and the "review" card: shared by Downloads and the library's pages. */
export function DeviceStatus() {
  useDeviceSync();
  const scan = useScan(useShallow((s) => ({ scanning: s.scanning, error: s.error })));
  const identify = useIdentify(useShallow((s) => ({ running: s.running, error: s.error, done: s.done, total: s.total })));
  const review = useReviewRows();
  const unlinked = useUnlinkedCount(identify.running || scan.scanning).data ?? 0;
  const [reviewOpen, setReviewOpen] = useState(false);
  const pendingReview = review.data?.length ?? 0;
  return (
    <>
      {scan.error && !scan.scanning && (
        <div className={deviceCard} role="alert">
          <span className="flex-1">{translateUi('local_library_page.scan_failed')}</span>
        </div>
      )}
      {identify.running && (
        <div className={deviceCard} role="status">
          <span className="flex-1">{translateUi('local_library_page.identification_progress', { done: number(identify.done), total: number(identify.total) })}</span>
          <button className={deviceButton} onClick={cancelIdentify}>{translateUi('local_library_page.stop')}</button>
        </div>
      )}
      {identify.error && !identify.running && (
        <div className={deviceCard} role="alert">
          <span className="flex-1">{translateUi('local_library_page.identification_failed')}</span>
          <button className={deviceButton} onClick={() => void startIdentify(searchSongs)}>{translateUi('local_library_page.try_again')}</button>
        </div>
      )}
      {unlinked > 0 && !identify.running && !identify.error && !scan.scanning && (
        <div className={deviceCard}>
          <span className="flex-1">{translateUi('local_library_page.unlinked_count', { count: unlinked })}</span>
          <button className={deviceButton} onClick={() => void startIdentify(searchSongs)}>{translateUi('local_library_page.identify')}</button>
        </div>
      )}
      {pendingReview > 0 && (
        <div className={deviceCard}>
          <span className="flex-1">{translateUi('local_library_page.pending_review_count', { count: pendingReview })}</span>
          <button className={deviceButton} onClick={() => setReviewOpen(true)}>{translateUi('local_library_page.review')}</button>
        </div>
      )}
      {reviewOpen && <ReviewSheet onClose={() => setReviewOpen(false)} />}
    </>
  );
}
