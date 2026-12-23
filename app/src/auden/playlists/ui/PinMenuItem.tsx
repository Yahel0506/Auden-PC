import { SfPin } from '@/components/icons/mobile';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { MenuItem } from '@/components/Menu';
import { toast } from '@/state/toast';
import { MAX_PINNED, usePins } from '../pins';

/** Pin / Unpin for one playlist: the same line in the sidebar, the Playlists page and the playlist's own menu. */
export function PinMenuItem({ id, onDone }: { id: string; onDone: () => void }) {
  const pinned = usePins((s) => s.pinned.includes(id));
  return (
    <MenuItem
      icon={<SfPin size={16} />}
      onSelect={() => {
        if (!usePins.getState().toggle(id)) toast(translateUi('pins.limit', { count: MAX_PINNED }));
        onDone();
      }}
    >
      {translateUi(pinned ? 'pins.unpin' : 'pins.pin')}
    </MenuItem>
  );
}
