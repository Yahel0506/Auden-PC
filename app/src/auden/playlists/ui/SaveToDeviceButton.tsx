import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { detailButton } from '@/components/music/DetailHeader';

/** "Save to Device" in a detail header: keeps a copy on this device that gains new songs by itself. */
export function SaveToDeviceButton({ onSave }: { onSave: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={detailButton.circle}
      disabled={busy}
      aria-label={busy ? translateUi("playlists_ui_savetodevicebutton_saving") : translateUi("playlists_ui_savetodevicebutton_save_to_device")}
      title={translateUi("save_to_device_button.keeps_a_copy_on_this")}
      onClick={() => {
        setBusy(true);
        void onSave().finally(() => setBusy(false));
      }}
    >
      <Plus size={18} strokeWidth={2.4} className={busy ? 'opacity-40' : undefined} aria-hidden="true" />
    </button>
  );
}
