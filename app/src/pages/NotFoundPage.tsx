import { t as translateUi } from '@/auden/backup/ui/i18n';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';

export default function NotFoundPage() {
  return (
    <>
      <PageHeader title={translateUi('ui.page_not_found')} />
      <p className="mx-(--body-gutter) my-2 type-title-3 text-secondary">
        {translateUi('ui.this_page_doesn_t_exist')} <PrefetchLink to="/home" className="text-key hover:underline">{translateUi('ui.go_to_home')}</PrefetchLink>
      </p>
    </>
  );
}
