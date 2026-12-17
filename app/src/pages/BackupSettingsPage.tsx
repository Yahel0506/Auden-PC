import { PageHeader } from '@/components/PageHeader';
import { BackupSection } from '@/auden/backup/ui/BackupSection';
import { settingsUi } from './settingsStyles';

export default function BackupSettingsPage() {
  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Backup & restore" back fallback="/settings" />
      <div className={settingsUi.body}>
        <BackupSection />
      </div>
    </div>
  );
}
