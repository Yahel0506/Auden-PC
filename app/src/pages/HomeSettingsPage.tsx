import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useHomeSettings } from '@/auden/home/settings';
import { LOCAL_SHELF_KINDS, type LocalShelfKind } from '@/auden/home/shelves';
import { SettingsPageFrame } from './SettingsFrame';
import { SettingsGroup, SettingsRow, SliderRow, Toggle } from './settingsKit';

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
  return (
    <SettingsPageFrame title={translateUi('set.home')}>
      <HomeRows />
    </SettingsPageFrame>
  );
}

export function HomeRows() {
  const home = useHomeSettings();
  return (
    <>
      <SettingsGroup header={translateUi('phone.settings_block_home_sections')}>
        <Toggle label={translateUi('set.hide_recents')} checked={home.hideRecents} onChange={home.setHideRecents} />
        <Toggle label={translateUi('set.hide_videos')} detail={translateUi('set.hide_videos_detail')} checked={home.hideVideos} onChange={home.setHideVideos} />
        <Toggle label={translateUi('set.hide_top_picks')} checked={home.hideTopPicks} onChange={home.setHideTopPicks} />
        <Toggle label={translateUi('set.hide_moods')} checked={home.hideMoods} onChange={home.setHideMoods} />
        <Toggle label={translateUi('set.library_stats')} detail={translateUi('set.library_stats_detail')} checked={home.showLibraryStats} onChange={home.setShowLibraryStats} />
      </SettingsGroup>
      <SettingsGroup header={translateUi('phone.settings_block_home_mix')} footer={translateUi('set.home_shelves_detail')}>
        <SliderRow
          title={translateUi('set.home_mix')}
          detail={translateUi('set.home_mix_detail')}
          text={translateUi('set.home_mix_value', { value: home.localWeight })}
          min={0}
          max={100}
          step={5}
          value={home.localWeight}
          onChange={home.setLocalWeight}
        />
        <SettingsRow title={translateUi('phone.home_shelves_title')} />
        {LOCAL_SHELF_KINDS.map((kind) => (
          <Toggle key={kind} label={translateUi(SHELF_LABEL[kind])} checked={home.enabled[kind]} onChange={(on) => home.setShelf(kind, on)} />
        ))}
      </SettingsGroup>
    </>
  );
}
