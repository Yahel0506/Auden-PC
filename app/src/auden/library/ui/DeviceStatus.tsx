import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { number, t as translateUi } from '@/auden/backup/ui/i18n';
import { searchSongs } from '@/data/music/api';
import { tracks as trackDao } from '@/auden/db/dao';
import { cancelIdentify, needsIdentifying, startIdentify, useIdentify } from '../identify/identifier';
import { refreshRoots, useRoots } from '../roots';
import { scanRoot, useScan } from '../scan/indexer';
import { useReviewRows } from './data';
import { ReviewSheet } from './ReviewSheet';


export const deviceButton = 'type-callout-emphasized text-key hover:underline disabled:opacity-50';
export const deviceCard = 'mx-(--body-gutter) mb-3 flex items-center gap-3 squircle-[12px] bg-quinary px-4 py-3 type-callout';

let scanned = false;

/**
 * What the device's files need on entry: the folders' access refreshed and the connected ones brought up to date
 * (once per visit to the app, not once per page), then the new files looked up on YouTube Music.
 */
export function useDeviceSync() {
  const scan = useScan((s) => s.scanning);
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
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !scan && !error) {
      void trackDao.all().then((rows) => {
        if (rows.some(needsIdentifying)) void startIdentify(searchSongs);
      });
    }
    was.current = scan;
  }, [scan, error]);
}

/** Scan and identification progress, their errors and the "review" card: shared by Downloads and Folders. */
export function DeviceStatus() {
  useDeviceSync();
  const scan = useScan(useShallow((s) => ({ scanning: s.scanning, error: s.error, seen: s.seen, parsed: s.parsed })));
  const identify = useIdentify(useShallow((s) => ({ running: s.running, error: s.error, done: s.done, total: s.total })));
  const review = useReviewRows();
  const [reviewOpen, setReviewOpen] = useState(false);
  const pendingReview = review.data?.length ?? 0;
  return (
    <>
      {scan.scanning && (
        <div className={deviceCard} role="status">
          <span className="flex-1">{translateUi(scan.parsed ? 'local_library_page.index_progress_parsed' : 'local_library_page.index_progress', { seen: number(scan.seen), parsed: number(scan.parsed) })}</span>
        </div>
      )}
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
