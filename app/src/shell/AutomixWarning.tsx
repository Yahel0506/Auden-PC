import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useCallback, type ReactNode } from 'react';
import { useRememberedConfirm } from '@/components/ConfirmDialog';
import { usePlayer } from '@/state/player';

/** Set once the user ticks "Don't show this again". */
const DISMISSED_KEY = 'bitchord:automix-memory-warning';

/**
 * Turning Automix on, through a warning about its memory use until the user
 * dismisses it for good (Settings → Crossfade, and the Up Next menu).
 * Analysing a new song runs essentia and two ONNX models
 * (playback/automix/analysis), measured at up to ~1 GB for about a minute;
 * between songs it uses no more than without Automix.
 *
 * Render `dialog` wherever `turnOn` is called from.
 */
export function useTurnOnAutomix(): { turnOn: () => void; dialog: ReactNode } {
  const enable = useCallback(() => usePlayer.getState().setAutomix(true), []);
  const { ask, dialog } = useRememberedConfirm(DISMISSED_KEY, enable, {
    title: translateUi('ui.automix_uses_more_memory'),
    confirmLabel: translateUi('ui.turn_on_automix'),
    children: (
      <>
        <p>
          {translateUi('ui.automix_listens_to_each_new_song_with_on')}
        </p>
        <p>{translateUi('ui.the_rest_of_the_time_it_uses_no_more_tha')}</p>
      </>
    ),
  });

  const turnOn = useCallback(() => {
    if (!usePlayer.getState().automix) ask();
  }, [ask]);

  return { turnOn, dialog };
}
