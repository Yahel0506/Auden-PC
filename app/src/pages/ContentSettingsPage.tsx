import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PageHeader } from '@/components/PageHeader';
import { usePlayer } from '@/state/player';
import { Toggle } from './settingsKit';
import { settingsUi } from './settingsStyles';

/** Content preference: music-only playback. */
export default function ContentSettingsPage() {
  const preferMusicOnly = usePlayer((s) => s.preferMusicOnly);
  const setPreferMusicOnly = usePlayer.getState().setPreferMusicOnly;

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.content_preference')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('pc.prefer_music_only')}
            detail={translateUi('pc.music_videos_play_their_catalogue_song')}
            checked={preferMusicOnly}
            onChange={setPreferMusicOnly}
          />
        </section>
      </div>
    </div>
  );
}
