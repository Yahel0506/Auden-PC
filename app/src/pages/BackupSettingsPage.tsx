import { t as translateUi } from '@/auden/backup/ui/i18n';
import { BackupSection } from '@/auden/backup/ui/BackupSection';
import { SettingsPageFrame } from './SettingsFrame';

/** Settings › Your data (SettingsCategory.YOUR_DATA): a copy of everything, and the way back from one. */
export default function BackupSettingsPage() {
  return (
    <SettingsPageFrame title={translateUi('phone.your_data')}>
      <BackupSection />
    </SettingsPageFrame>
  );
}
