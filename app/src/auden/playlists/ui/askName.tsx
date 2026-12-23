import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton, dialogField } from '@/components/Dialog';

function NameDialog({ title, initial, confirm, onDone }: { title: string; initial: string; confirm: string; onDone: (name: string | null) => void }) {
  const [name, setName] = useState(initial);
  return (
    <Dialog
      title={title}
      width={300}
      onClose={() => onDone(null)}
      onSubmit={() => onDone(name.trim() || null)}
      actions={
        <>
          <DialogButton onClick={() => onDone(null)}>{translateUi('playlists_actions.cancel')}</DialogButton>
          <DialogButton tone="primary" type="submit" disabled={!name.trim()}>
            {confirm}
          </DialogButton>
        </>
      }
    >
      <input
        className={dialogField}
        value={name}
        maxLength={120}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setName(e.currentTarget.value)}
        aria-label={translateUi('playlists_actions.name')}
      />
    </Dialog>
  );
}

/** Asks for a name (new playlist, rename) in the app's own dialog. Resolves null when cancelled. Any handler can await it. */
export function askName(title: string, initial = '', confirm = 'Save'): Promise<string | null> {
  return new Promise((resolve) => {
    const root = createRoot(document.createElement('div'));
    root.render(
      <NameDialog
        title={title}
        initial={initial}
        confirm={confirm}
        onDone={(name) => {
          root.unmount();
          resolve(name);
        }}
      />,
    );
  });
}
