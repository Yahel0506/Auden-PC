import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import { acceptSuggestion, rejectSuggestion } from '../identify/identifier';
import { useReviewRows } from './data';

/** Doubtful matches, one by one: accept the suggested YouTube Music song, or say it isn't it. */
export function ReviewSheet({ onClose }: { onClose: () => void }) {
  const { data: rows = [] } = useReviewRows();
  return (
    <Dialog
      title={translateUi('review_sheet.review_matches')}
      description={translateUi('review_sheet.auden_wasn_t_sure_about')}
      onClose={onClose}
      actions={<DialogButton tone="primary" onClick={onClose}>{translateUi('review_sheet.done')}</DialogButton>}
    >
      <ul>
        {rows.length === 0 && <li className="py-6 text-center type-callout text-secondary">{translateUi("review_sheet.nothing_left_to_review")}</li>}
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-3 border-t-[0.5px] border-t-divider py-2.5 first:border-t-0">
            <div className="min-w-0 flex-1">
              <div className="truncate type-body-emphasized">{row.title}</div>
              <div className="truncate type-callout text-secondary">{row.artist}</div>
              <div className="truncate type-callout text-tertiary">
                → {[row.suggestedTitle, row.suggestedArtist].filter(Boolean).join(' · ')}
              </div>
            </div>
            <button className="type-callout-emphasized text-key" onClick={() => void acceptSuggestion(row.id!)}>{translateUi("review_sheet.accept")}</button>
            <button className="type-callout text-secondary" onClick={() => void rejectSuggestion(row.id!)}>{translateUi("review_sheet.not_this")}</button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
