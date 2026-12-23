import { useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useDjSettings } from '@/auden/dj/settings';
import { PrefetchLink } from '@/components/PrefetchLink';
import { SfLightbulb } from '@/components/icons/mobile';
import { useAppleSettings } from '@/data/apple/motionArt';
import { useAudioDsp } from '@/state/audioDsp';
import { usePlayer } from '@/state/player';
import { PlaybackRows } from './PlaybackSettingsPage';
import { PAGES, SettingsPageFrame, type PageId } from './SettingsFrame';

/** The way into the settings: the list at the side, what is suggested, and its first page already open. */
export default function SettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('pc.playback')} page="playback" lead={<Recommended />}>
      <PlaybackRows />
    </SettingsPageFrame>
  );
}

/** Up to three things that are off and could suit the listener, never two of one page (RecommendedSettings on the phone). */
function pickTips(): { title: string; page: PageId }[] {
  const player = usePlayer.getState();
  const tips: { title: string; page: PageId; applies: boolean }[] = [
    { title: translateUi('phone.rec_automix'), page: 'playback', applies: !player.automix && player.crossfadeSec === 0 },
    { title: translateUi('phone.rec_loudness'), page: 'audio', applies: !useAudioDsp.getState().loudnessNormalization },
    { title: translateUi('phone.rec_canvas'), page: 'appearance', applies: !useAppleSettings.getState().motion },
    { title: translateUi('phone.rec_dj'), page: 'dj', applies: !useDjSettings.getState().showTab },
    { title: translateUi('phone.rec_backup'), page: 'backup', applies: true },
  ];
  return tips
    .filter((tip) => tip.applies)
    .map((tip) => ({ tip, at: Math.random() }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 3)
    .map(({ tip }) => tip);
}

function Recommended() {
  // Drawn once per visit, so a tip doesn't change under the pointer.
  const [tips] = useState(pickTips);
  if (tips.length === 0) return null;
  return (
    <section aria-labelledby="settings-recommended" className="mb-6">
      <h2 id="settings-recommended" className="mx-4 mb-1.5 flex items-center gap-1.5 text-[12px] leading-4 font-semibold text-(--set-muted)">
        <SfLightbulb size={13} />
        {translateUi('phone.settings_recommended')}
      </h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-2">
        {tips.map((tip) => {
          const page = PAGES.find((p) => p.id === tip.page)!;
          return (
            <PrefetchLink key={tip.page} to={`/settings/${tip.page}`} className="flex items-center gap-2.5 rounded-[24px] bg-(--set-card) px-4 py-2.5 text-(--set-ink) no-underline hover:brightness-110">
              <page.Icon size={18} aria-hidden="true" className="flex-none" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13px] leading-[17px] font-medium">{tip.title}</span>
                <span className="truncate text-[11px] leading-[15px] text-(--set-muted)">{translateUi('phone.settings_crumb', { a: page.title })}</span>
              </span>
            </PrefetchLink>
          );
        })}
      </div>
    </section>
  );
}
