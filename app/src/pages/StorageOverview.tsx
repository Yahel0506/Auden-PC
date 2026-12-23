import { t as translateUi } from '@/auden/backup/ui/i18n';
import type { DownloadsStorage } from '@/desktop';
import { SettingsGroup } from './settingsKit';

/* The phone's StorageOverview: how full the disk is and with what, then what Auden itself keeps. */

const INK = 'var(--set-ink)';
const MUTED = 'color-mix(in srgb, var(--set-muted) 45%, transparent)';

export function formatBytes(bytes: number): string {
  if (bytes >= 999.5e6) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  if (bytes >= 1e3) return `${Math.round(bytes / 1e3)} KB`;
  return `${bytes} B`;
}

/** 1.4%, or <0.1% for a sliver, so a small app never reads as using nothing. */
export function percentOf(part: number, total: number): string {
  if (total <= 0) return '0%';
  const p = (part * 100) / total;
  return p < 0.1 ? '<0.1%' : p < 10 ? `${p.toFixed(1)}%` : `${Math.trunc(p)}%`;
}

function UsageBar({ parts, total }: { parts: { color: string; bytes: number }[]; total: number }) {
  return (
    <div className="flex h-2.5 overflow-hidden rounded-pill bg-[color-mix(in_srgb,var(--set-line)_50%,transparent)]" aria-hidden="true">
      {parts.map((part) => (
        <span
          key={part.color}
          className="h-full flex-none transition-[width] duration-500 ease-(--spring-soft) motion-reduce:transition-none"
          style={{ backgroundColor: part.color, width: total > 0 && part.bytes > 0 ? `max(3px, ${Math.min(100, (part.bytes / total) * 100)}%)` : 0 }}
        />
      ))}
    </div>
  );
}

const Swatch = ({ color }: { color: string }) => <span aria-hidden="true" className="size-[18px] flex-none squircle-[5px]" style={{ backgroundColor: color }} />;

export function StorageOverview({ usage }: { usage: DownloadsStorage | null }) {
  const downloads = usage ? usage.songs + usage.lyrics + usage.animatedCovers : 0;
  const app = usage ? downloads + usage.caches + usage.images + usage.database + usage.appData : 0;
  const parts = [
    { color: '#f5b26b', label: translateUi('set.storage_caches'), bytes: usage?.caches ?? 0 },
    { color: '#e8d26a', label: translateUi('phone.storage_images'), bytes: usage?.images ?? 0 },
    { color: INK, label: translateUi('pc.downloads'), bytes: downloads },
    { color: '#ee6e5e', label: translateUi('phone.storage_legend_database'), bytes: usage?.database ?? 0 },
    { color: '#6878f0', label: translateUi('phone.storage_legend_app_data'), bytes: usage?.appData ?? 0 },
  ];
  const nearlyFull = !!usage && usage.diskTotal > 0 && usage.diskFree * 10 < usage.diskTotal;
  return (
    <>
      <SettingsGroup>
        <div className="flex flex-col gap-3.5 px-5 py-[18px] text-[16px] leading-5">
          <h2 className="text-[16px] leading-5 font-medium">{translateUi('phone.storage_overall')}</h2>
          <UsageBar
            parts={[
              { color: INK, bytes: app },
              { color: MUTED, bytes: usage ? Math.max(0, usage.diskTotal - usage.diskFree - app) : 0 },
            ]}
            total={usage?.diskTotal ?? 0}
          />
          <div className="flex items-center gap-2">
            <Swatch color={INK} />
            <span>{translateUi('phone.storage_legend_auden')}</span>
            <span className="ms-2 flex">
              <Swatch color={MUTED} />
            </span>
            <span className="min-w-0 flex-1 truncate">{translateUi('phone.storage_legend_other')}</span>
            {!!usage?.diskTotal && <span className="text-[14px] text-(--set-muted)">{translateUi('phone.storage_free', { a: formatBytes(usage.diskFree) })}</span>}
          </div>
        </div>
      </SettingsGroup>
      <SettingsGroup top={14} footer={nearlyFull ? translateUi('phone.storage_hint_full') : undefined}>
        <div className="flex flex-col gap-3.5 px-5 py-[18px] text-[16px] leading-5">
          <h2 className="text-[16px] leading-5 font-medium">
            {usage ? translateUi('phone.storage_uses', { a: percentOf(app, usage.diskTotal), b: formatBytes(app) }) : translateUi('phone.storage_measuring')}
          </h2>
          <UsageBar parts={parts} total={app} />
          <ul className="mt-0.5 flex flex-col gap-2.5">
            {parts.map((part) => (
              <li key={part.color} className="flex items-center gap-2.5">
                <Swatch color={part.color} />
                <span className="min-w-0 flex-1">{part.label}</span>
                <span className="text-[14px] text-(--set-muted) tabular-nums">{usage ? formatBytes(part.bytes) : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      </SettingsGroup>
    </>
  );
}
