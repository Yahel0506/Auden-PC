import { lazy, Suspense, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton, dialogField } from '@/components/Dialog';
import { MdAutoAwesome, MdHideImage, MdPhotoLibrary } from '@/components/icons/mobile';
import { toast } from '@/state/toast';
import { refreshCoverFor } from '../covers';
import type { PlaylistRow } from '@/auden/db/schema';
import { getCoverDesign, getCoverImages, isCustomCover, setCoverImages, setPlaylistCover, setPlaylistDetails } from '../store';
import { CoverCropDialog } from './CoverCropDialog';

// The creator is a large module: it loads on the first "Create cover".
const CoverCreatorDialog = lazy(() => import('@/auden/cover/ui/CoverCreatorDialog').then((m) => ({ default: m.CoverCreatorDialog })));

export interface EditPlaylistDialogProps {
  playlist: PlaylistRow;
  /** The cover as shown: the listener's own, or the mosaic. */
  cover: string | null;
  songCount: number;
  onClose(): void;
}

/**
 * The playlist's editor (the phone's EditPlaylistSheet): its cover, which applies at once, and its name and
 * description, which Save keeps. Kept on this device only.
 */
export function EditPlaylistDialog({ playlist, cover, songCount, onClose }: EditPlaylistDialogProps) {
  const [name, setName] = useState(playlist.title);
  const [note, setNote] = useState(playlist.note ?? '');
  const [photo, setPhoto] = useState<Blob | null>(null);
  // The creator opens with the cover's own design and pictures, when it was made in the creator before.
  const [creating, setCreating] = useState<{ design?: string; images: Blob[] } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const noteId = useId();
  // As on the phone, Save waits for an edit to the name or the description (the cover applies at once).
  const changed = name.trim() !== playlist.title || note.trim() !== (playlist.note ?? '').trim();
  const ownCover = isCustomCover(playlist.coverUrl);
  // Escape in a child dialog (the crop, the creator) closes that one only.
  const childOpen = photo !== null || creating !== null;

  const onPicked = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (file) setPhoto(file);
  };

  const cropped = async (blob: Blob) => {
    setPhoto(null);
    await setPlaylistCover(playlist.id, blob);
    toast(translateUi('cover.updated'));
  };

  const created = async (blob: Blob, design: string, images: Blob[]) => {
    setCreating(null);
    await setPlaylistCover(playlist.id, blob, design);
    await setCoverImages(playlist.id, images);
    toast(translateUi('cover.updated'));
  };

  const removeCover = async () => {
    await setPlaylistCover(playlist.id, null);
    void refreshCoverFor(playlist.id); // the mosaic comes back
    toast(translateUi('cover.removed'));
  };

  const openCreator = async () => setCreating({ design: await getCoverDesign(playlist.id), images: await getCoverImages(playlist.id) });

  const save = async () => {
    if (await setPlaylistDetails(playlist.id, { title: name, note })) onClose();
  };

  return (
    <>
      <Dialog
        title={translateUi('playlist_editor.title')}
        onClose={() => {
          if (!childOpen) onClose();
        }}
        actions={
          <>
            <DialogButton onClick={onClose}>{translateUi('playlist_editor.cancel')}</DialogButton>
            <DialogButton tone="primary" disabled={!name.trim() || !changed} onClick={() => void save()}>
              {translateUi('playlist_editor.save')}
            </DialogButton>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <h3 className="type-callout-emphasized text-secondary">{translateUi('playlist_editor.cover')}</h3>
          <div className="flex items-center gap-4">
            <div className="grid size-[120px] shrink-0 place-items-center overflow-hidden squircle-[14px] bg-quinary">
              {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <MdPhotoLibrary size={32} className="text-tertiary" aria-hidden="true" />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden squircle-[12px] bg-quinary">
              <CoverRow icon={<MdPhotoLibrary size={18} />} label={translateUi('playlist_editor.choose_photo')} onClick={() => picker.current?.click()} />
              <CoverRow icon={<MdAutoAwesome size={18} />} label={translateUi('playlist_editor.create_cover')} onClick={() => void openCreator()} divided />
              {ownCover && (
                <CoverRow icon={<MdHideImage size={18} />} label={translateUi('playlist_editor.remove_cover')} onClick={() => void removeCover()} divided destructive />
              )}
            </div>
          </div>
          <input ref={picker} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1} onChange={onPicked} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={nameId} className="type-callout-emphasized text-secondary">
            {translateUi('playlist_editor.name')}
          </label>
          <input id={nameId} className={dialogField} value={name} onChange={(e) => setName(e.currentTarget.value)} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={noteId} className="type-callout-emphasized text-secondary">
            {translateUi('playlist_editor.description')}
          </label>
          <textarea
            id={noteId}
            rows={3}
            className={`${dialogField} resize-none`}
            placeholder={translateUi('playlist_editor.description_hint')}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
          />
        </div>
      </Dialog>

      {photo && <CoverCropDialog file={photo} onCancel={() => setPhoto(null)} onDone={(blob) => void cropped(blob)} />}
      {creating && (
        <Suspense fallback={null}>
          <CoverCreatorDialog
            open
            playlistTitle={name.trim() || playlist.title}
            songCount={songCount}
            initialDesign={creating.design}
            images={creating.images}
            onSave={(blob, design, images) => void created(blob, design, images)}
            onCancel={() => setCreating(null)}
          />
        </Suspense>
      )}
    </>
  );
}

function CoverRow({
  icon,
  label,
  onClick,
  divided = false,
  destructive = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  divided?: boolean;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-3 px-3.5 py-2.5 text-start type-body hover:bg-quaternary ${destructive ? 'text-destructive' : 'text-primary'} ${divided ? 'border-t border-quaternary' : ''}`}
    >
      <span aria-hidden="true" className="flex shrink-0">
        {icon}
      </span>
      {label}
    </button>
  );
}
