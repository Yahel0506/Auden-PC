import { useId, useRef, useState, type FormEvent } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { SfPencil } from '@/components/icons/mobile';
import { Unfold } from '@/components/Unfold';
import { rename } from '@/party/listenTogether';
import { SettingsGroup, useAnswers } from '@/pages/settingsKit';
import { settingsUi } from '@/pages/settingsStyles';
import { ProfilePicture } from './ProfilePicture';
import { MAX_NAME, photoDataUrl, useProfile } from './store';

/**
 * The Auden profile in Settings, one plain card (the phone's ProfileCard, AUD-72): the picture and the name, both this
 * computer's own. Pressed, the card itself becomes the place to change them, with Save and Cancel at its foot: nothing is
 * kept until it is saved.
 */
export function ProfileSettings() {
  const name = useProfile((s) => s.name);
  const [editing, setEditing] = useState(false);
  if (!useAnswers(name, translateUi('profile.account'), translateUi('profile.account_sub'), translateUi('profile.name'), translateUi('profile.change_photo'))) return null;
  return (
    <SettingsGroup footer={translateUi('profile.name_footer')}>
      <div className="settings-row">
        <Unfold open={!editing}>
          <button
            type="button"
            className="group/profile flex w-full items-center gap-4 p-4 text-start hover:bg-(--set-hover)"
            aria-label={translateUi('acct.edit')}
            onClick={() => setEditing(true)}
          >
            <ProfilePicture size={60} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[18px] leading-[23px] font-semibold">{name || translateUi('profile.default_name')}</span>
              <span className={`mt-0.5 block ${settingsUi.rowDetail}`}>{translateUi('profile.account')}</span>
            </span>
            <span className="grid size-8 flex-none place-items-center rounded-full bg-(--segmentTrack)" aria-hidden="true">
              <SfPencil size={15} />
            </span>
          </button>
        </Unfold>
        <Unfold open={editing}>
          <ProfileEditor onDone={() => setEditing(false)} />
        </Unfold>
      </div>
    </SettingsGroup>
  );
}

function ProfileEditor({ onDone }: { onDone: () => void }) {
  const saved = useProfile();
  const field = useId();
  const [name, setName] = useState(saved.name);
  const [photo, setPhoto] = useState(saved.photo);
  const [failed, setFailed] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // A name can be changed but not taken off: the profile always has one.
  const canSave = name.trim() !== '' || !saved.name;
  const pick = () => file.current?.click();

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    if (photo !== saved.photo) saved.setPhoto(photo);
    const wanted = name.trim();
    if (wanted && wanted !== saved.name) rename(wanted);
    onDone();
  };

  return (
    <form
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onDone();
      }}
      className="p-4"
      aria-label={translateUi('acct.edit')}
    >
      <div className="flex items-center gap-5">
        <div className="flex flex-none flex-col items-center gap-2">
          <button type="button" className="rounded-full transition-[filter] duration-150 hover:brightness-90" aria-label={translateUi('profile.change_photo')} onClick={pick}>
            <ProfilePicture size={88} photo={photo} name={name} />
          </button>
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor={field} className={`mb-1.5 block ${settingsUi.rowDetail}`}>
            {translateUi('profile.name')}
          </label>
          <input
            id={field}
            autoFocus
            className="h-9 w-full rounded-[13px] border-0 bg-(--segmentTrack) px-3 text-[14px] leading-5 text-(--set-ink) outline-none placeholder:text-(--set-muted)"
            value={name}
            maxLength={MAX_NAME}
            placeholder={translateUi('profile.default_name')}
            autoComplete="off"
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button type="button" className={settingsUi.secondaryButton} onClick={pick}>
              {translateUi('profile.change_photo')}
            </button>
            {photo && (
              <button type="button" className={settingsUi.secondaryButton} onClick={() => setPhoto(null)}>
                {translateUi('profile.remove_photo')}
              </button>
            )}
            {failed && <span role="alert" className="text-[12px] leading-4 text-destructive">{translateUi('profile.photo_error')}</span>}
          </div>
        </div>
        <input
          ref={file}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const picked = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            setFailed(false);
            if (picked) void photoDataUrl(picked).then(setPhoto, () => setFailed(true));
          }}
        />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={settingsUi.secondaryButton} onClick={onDone}>
          {translateUi('ui.cancel')}
        </button>
        <button type="submit" className={settingsUi.primaryButton} disabled={!canSave}>
          {translateUi('acct.save')}
        </button>
      </div>
    </form>
  );
}
