import { MdEmojiEmotions, SfBarChart, SfClock, SfEdFilm, SfStar } from '@/components/icons/mobile';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useHomeSettings } from '@/auden/home/settings';
import { LOCAL_SHELF_KINDS, type LocalShelfKind } from '@/auden/home/shelves';
import { PageHeader } from '@/components/PageHeader';
import { Slider } from '@/components/Slider';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

const SHELF_LABEL: Record<LocalShelfKind, string> = {
  LOOP: 'set.shelf_loop',
  REDISCOVER: 'set.shelf_rediscover',
  RECENTLY_ADDED: 'set.shelf_recently_added',
  PLAYLISTS: 'set.shelf_playlists',
  ARTIST_MIX: 'set.shelf_artist_mix',
  LIBRARY_SHUFFLE: 'set.shelf_library_shuffle',
};

/** Settings › Home (SettingsCategory.HOME): what the page hides, how much of it is yours, and which of your shelves show. */
export default function HomeSettingsPage() {
  const home = useHomeSettings();
  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('set.home')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <h2 className={settingsUi.sectionHeaderFirst}>{translateUi('set.home_sections')}</h2>
        <section className={settingsUi.group}>
          <Toggle label={translateUi('set.hide_recents')} icon={<SfClock size={18} />} checked={home.hideRecents} onChange={home.setHideRecents} />
          <Toggle
            label={translateUi('set.hide_videos')}
            detail={translateUi('set.hide_videos_detail')}
            icon={<SfEdFilm size={18} />}
            checked={home.hideVideos}
            onChange={home.setHideVideos}
          />
          <Toggle label={translateUi('set.hide_top_picks')} icon={<SfStar size={18} />} checked={home.hideTopPicks} onChange={home.setHideTopPicks} />
          <Toggle label={translateUi('set.library_stats')} detail={translateUi('set.library_stats_detail')} icon={<SfBarChart size={18} />} checked={home.showLibraryStats} onChange={home.setShowLibraryStats} />
          <Toggle label={translateUi('set.hide_moods')} icon={<MdEmojiEmotions size={18} />} checked={home.hideMoods} onChange={home.setHideMoods} />
        </section>

        <h2 className={settingsUi.sectionHeader}>{translateUi('set.home_mix_block')}</h2>
        <section className={settingsUi.group}>
          <div className={settingsUi.row}>
            <span className={settingsUi.rowText}>
              <span>{translateUi('set.home_mix')}</span>
              <span className={settingsUi.rowDetail}>{translateUi('set.home_mix_detail')}</span>
            </span>
            <span className={settingsUi.value}>{translateUi('set.home_mix_value', { value: home.localWeight })}</span>
          </div>
          <div className="px-4 pb-3">
            <Slider min={0} max={100} step={5} value={home.localWeight} onChange={home.setLocalWeight} label={translateUi('set.home_mix')} />
          </div>
        </section>

        <h2 className={settingsUi.sectionHeader}>{translateUi('set.home_shelves')}</h2>
        <section className={settingsUi.group}>
          {LOCAL_SHELF_KINDS.map((kind) => (
            <Toggle key={kind} label={translateUi(SHELF_LABEL[kind])} checked={home.enabled[kind]} onChange={(on) => home.setShelf(kind, on)} />
          ))}
        </section>
        <p className={settingsUi.footer}>{translateUi('set.home_shelves_detail')}</p>
      </div>
    </div>
  );
}
