import { useRef, useState } from 'react';
import { useConnectSettings } from '@/auden/connect/store';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { config } from '@/config';
import { useSpotifyAuth } from '@/extension/useSpotifyAuth';
import { useYtAuth } from '@/extension/useYtAuth';
import { rename } from '@/party/listenTogether';
import { SettingsGroup, SettingsRow } from '@/pages/settingsKit';
import { settingsUi } from '@/pages/settingsStyles';
import { ProfilePicture } from './ProfilePicture';
import { MAX_NAME, photoDataUrl, useProfile } from './store';

/** The Auden profile in Settings: the picture and the name, both this computer's own. */
export function ProfileSettings() {
  const { name, photo, setPhoto } = useProfile();
  const [draft, setDraft] = useState(name);
  const file = useRef<HTMLInputElement>(null);
  const [failed, setFailed] = useState(false);
  // Renaming moves the local Connect room of someone with no account (useConnectSession): say so, only then.
  const connectOn = useConnectSettings((c) => c.enabled);
  const yt = useYtAuth();
  const spotify = useSpotifyAuth();
  const noAccount = yt.state === 'ready' && !yt.auth.active && spotify.state === 'ready' && !spotify.auth.signedIn;
  const movesRoom = Boolean(config.connectUrl) && connectOn && noAccount;
  return (
    <SettingsGroup header={translateUi('profile.account')} footer={translateUi(movesRoom ? 'profile.name_footer_room' : 'profile.name_footer')}>
      <SettingsRow
        media={<ProfilePicture size={44} />}
        title={name || translateUi('profile.default_name')}
        detail={
          failed ? (
            <span role="alert" className="text-destructive">{translateUi('profile.photo_error')}</span>
          ) : (
            translateUi(photo ? 'profile.account_sub' : 'profile.photo_none')
          )
        }
        keywords={`${translateUi('profile.account_sub')} ${translateUi('profile.change_photo')}`}
        trailing={
          <>
            {photo && (
              <button type="button" className={settingsUi.secondaryButton} onClick={() => setPhoto(null)}>
                {translateUi('profile.remove_photo')}
              </button>
            )}
            <button type="button" className={settingsUi.secondaryButton} onClick={() => file.current?.click()}>
              {translateUi('profile.change_photo')}
            </button>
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
          </>
        }
      />
      <SettingsRow
        title={translateUi('profile.name')}
        control
        trailing={
          <input
            className={settingsUi.input}
            value={draft}
            maxLength={MAX_NAME}
            placeholder={translateUi('profile.default_name')}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onBlur={() => rename(draft)}
            onKeyDown={(e) => e.key === 'Enter' && rename(draft)}
          />
        }
      />
    </SettingsGroup>
  );
}
