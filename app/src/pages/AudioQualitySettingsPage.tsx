import { useSearchParams } from 'react-router';
import EqualizerSettingsPage from './EqualizerSettingsPage';
import PlaybackSettingsPage from './PlaybackSettingsPage';

/** Settings › Audio quality, as on the phone: the sources a song is played from and the output it goes to; its Equalizer is `?equalizer`. */
export default function AudioQualitySettingsPage() {
  const [params] = useSearchParams();
  return params.has('equalizer') ? <EqualizerSettingsPage /> : <PlaybackSettingsPage part="audio" />;
}
