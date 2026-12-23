import { t as translateUi } from '@/auden/backup/ui/i18n';
import { NETWORK_FAILURE } from '@/playback/errorText';
import { PrefetchLink } from '@/components/PrefetchLink';

/** A page-sized message, centred: also the Spotify page's sign-in invitation. */
export const stateStyles = {
  state: 'mx-auto my-20 flex max-w-[420px] flex-col items-center gap-2 px-(--body-gutter) text-center',
  title: 'type-title-2-emphasized',
  detail: 'type-body-tall text-secondary',
  button: 'mt-3 inline-flex h-8 items-center rounded-pill bg-key-bg px-4 type-body-emphasized text-white',
};

/** In place of a YouTube page when the extension isn't installed (prompt §1): an invitation, not an error. */
export function NeedsExtension({ what = 'YouTube Music' }: { what?: string }) {
  return (
    <div className={stateStyles.state}>
      <p className={stateStyles.title}>{translateUi('states.browse_with_extension', { what })}</p>
      <p className={stateStyles.detail}>
        {translateUi('states.extension_detail')}
      </p>
      <PrefetchLink to="/extension" className={stateStyles.button}>
        {translateUi('pc.get_the_extension_2')}
      </PrefetchLink>
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div className={stateStyles.state}>
      <p className={stateStyles.title}>{translateUi('states.load_failed')}</p>
      <p className={stateStyles.detail}>{translateUi('states.load_failed_detail')}</p>
      {/* A request that got no answer has nothing to add to "check your connection". */}
      {!NETWORK_FAILURE.test(message) && (
        <p className="max-w-full truncate type-footnote text-tertiary" title={message}>
          {message}
        </p>
      )}
      <button className={stateStyles.button} onClick={onRetry}>
        {translateUi('ui.try_again')}
      </button>
    </div>
  );
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className={stateStyles.state}>
      <p className={stateStyles.title}>{title}</p>
      {detail && <p className={stateStyles.detail}>{detail}</p>}
    </div>
  );
}

/** A later page of a long list failed: what's loaded stays, with a way to try again. */
export function LoadMoreError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex items-center justify-center gap-2.5 px-(--body-gutter) pt-6 pb-10 type-callout text-secondary">
      <span>{translateUi('ui.couldn_t_load_more')}</span>
      <button className="type-callout-emphasized text-key" onClick={onRetry}>
        {translateUi('ui.try_again')}
      </button>
    </div>
  );
}
