import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MdAdd, MdKeyboardArrowDown, MdKeyboardArrowUp, SfTrash } from '@/components/icons/mobile';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Dialog, DialogButton, dialogField } from '@/components/Dialog';
import { toast } from '@/state/toast';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { config } from '@/config';
import { useParty } from '@/party/listenTogether';
import {
  addonName,
  addonsEditor,
  checkHealth,
  DEFAULT_LENGTH_SLACK_SEC,
  duplicateOf,
  ensureAddonsLoaded,
  identifyAddon,
  MAX_LENGTH_SLACK_SEC,
  MIN_LENGTH_SLACK_SEC,
  useAddons,
  type AddonConfig,
  type AddonHealth,
} from '@/addons/store';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** The phone's "Track length tolerance" slider, as a menu: 0 to 10 seconds. */
const SLACK_CHOICES = Array.from({ length: MAX_LENGTH_SLACK_SEC - MIN_LENGTH_SLACK_SEC + 1 }, (_, i) => {
  const sec = MIN_LENGTH_SLACK_SEC + i;
  return { value: sec, label: translateUi(sec === DEFAULT_LENGTH_SLACK_SEC ? 'pc.seconds_default' : 'pc.seconds', { sec }) };
});

/** Addons (the phone's Sources screen, for addons): add, test, order, switch off, pick a quality. */
export default function AddonsPage() {
  const loaded = useAddons((s) => s.loaded);
  const sources = useAddons((s) => s.sources);
  const playFromAddons = useAddons((s) => s.playFromAddons);
  const setPlayFromAddons = useAddons((s) => s.setPlayFromAddons);
  const directSourceStream = useAddons((s) => s.directSourceStream);
  const setDirectSourceStream = useAddons((s) => s.setDirectSourceStream);
  const lengthSlackSec = useAddons((s) => s.lengthSlackSec);
  const setLengthSlackSec = useAddons((s) => s.setLengthSlackSec);
  const inParty = useParty((s) => !!s.code);
  useEffect(() => void ensureAddonsLoaded(), []);

  if (!config.desktop) {
    return (
      <div className={settingsUi.centered}>
        <PageHeader title={translateUi('pc.addons')} back fallback="/settings" />
        <p className={`${settingsUi.footer} mt-5`}>{translateUi('pc.addons_are_available_in_auden_for')}</p>
      </div>
    );
  }

  return (
    <div className={settingsUi.centered}>
      <PageHeader title={translateUi('pc.addons')} back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <Toggle
            label={translateUi('pc.play_from_addons')}
            detail={translateUi('pc.when_an_addon_has_a_song')}
            checked={playFromAddons}
            onChange={setPlayFromAddons}
          />
          {/* Off for the length of a party, as on the phone: a sync must never wait on an addon. */}
          <Toggle
            label={translateUi('pc.direct_source_stream')}
            detail={
              inParty
                ? translateUi('pc.off_while_you_re_in_a')
                : translateUi('pc.wait_for_your_addons_before_a')
            }
            checked={directSourceStream && !inParty}
            onChange={setDirectSourceStream}
            disabled={inParty}
          />
          <div className={`${settingsUi.row} gap-4`}>
            <span className={settingsUi.rowText}>{translateUi('pc.track_length_tolerance_2')}</span>
            <Select<number>
              value={lengthSlackSec}
              options={SLACK_CHOICES}
              onChange={setLengthSlackSec}
              label={translateUi('pc.track_length_tolerance')}
            />
          </div>
        </section>
        <p className={settingsUi.footer}>
          {translateUi('pc.how_far_an_addon_s_copy')} {DEFAULT_LENGTH_SLACK_SEC} {translateUi('pc.seconds_when_a_song_plays_from')}
        </p>

        <h2 className={settingsUi.sectionHeader}>{translateUi('pc.your_addons')}</h2>
        <section className={settingsUi.group}>
          {loaded && sources.map((source, i) => <AddonRow key={source.id} source={source} first={i === 0} last={i === sources.length - 1} />)}
          <AddAddon />
        </section>
        <p className={settingsUi.footer}>
          {translateUi('pc.an_addon_is_a_server_you')}
        </p>
      </div>
    </div>
  );
}

function healthLine(health: AddonHealth | undefined, pending: boolean): { text: string; tone: string } {
  if (pending || !health) return { text: translateUi('pc.checking'), tone: 'text-secondary' };
  if (health.kind === 'ok') return { text: health.detail ? translateUi('set.working_detail', { detail: health.detail }) : translateUi('set.working'), tone: 'text-secondary' };
  if (health.kind === 'rejected') return { text: health.reason, tone: 'text-red' };
  return { text: translateUi('pc.not_answering_reason', { reason: health.reason }), tone: 'text-secondary' };
}

function AddonRow({ source, first, last }: { source: AddonConfig; first: boolean; last: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const health = useQuery({
    queryKey: ['addons', 'health', source.id, source.baseUrl, source.pickedQuality],
    queryFn: () => checkHealth(source),
    staleTime: 60_000,
    enabled: source.enabled,
  });
  const line = source.enabled ? healthLine(health.data, health.isFetching) : { text: translateUi('pc.off'), tone: 'text-secondary' };
  const dot = !source.enabled ? 'bg-tertiary' : health.data?.kind === 'ok' ? 'bg-green' : health.data?.kind === 'rejected' ? 'bg-red' : 'bg-tertiary';
  let host = '';
  try {
    host = new URL(source.baseUrl).host;
  } catch {
    host = source.baseUrl;
  }

  return (
    <div className={`${settingsUi.row} flex-wrap gap-y-2`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={`mt-[7px] size-2 flex-none rounded-full ${dot}`} aria-hidden />
        <div className={`${settingsUi.rowText} min-w-0`}>
          <span className="truncate">{addonName(source)}</span>
          <span className={`${settingsUi.rowDetail} truncate`}>{host}</span>
          <span className={`${settingsUi.rowDetail} ${line.tone}`}>{line.text}</span>
          {source.bitchordAuth === true && <span className={settingsUi.rowDetail}>{translateUi('pc.asks_for_auden_verification')}</span>}
        </div>
      </div>
      <div className="flex flex-none items-center gap-1.5">
        {source.qualityOptions.length > 1 && (
          <Select<string>
            label={translateUi('pc.quality_for_name', { name: addonName(source) })}
            value={source.pickedQuality ?? source.qualityOptions[0]!.value}
            options={source.qualityOptions.map((o) => ({ value: o.value, label: o.label }))}
            onChange={(value) => addonsEditor.setPickedQuality(source.id, value === source.qualityOptions[0]!.value ? null : value)}
          />
        )}
        <button className={iconButton} disabled={first} onClick={() => addonsEditor.move(source.id, -1)} aria-label={translateUi('pc.ask_it_earlier')}>
          <MdKeyboardArrowUp size={16} />
        </button>
        <button className={iconButton} disabled={last} onClick={() => addonsEditor.move(source.id, 1)} aria-label={translateUi('pc.ask_it_later')}>
          <MdKeyboardArrowDown size={16} />
        </button>
        <button className={iconButton} onClick={() => setConfirming(true)} aria-label={translateUi('pc.remove_name_2', { name: addonName(source) })}>
          <SfTrash size={15} />
        </button>
        <input
          type="checkbox"
          className={settingsUi.switch}
          checked={source.enabled}
          onChange={(e) => addonsEditor.setEnabled(source.id, e.currentTarget.checked)}
          aria-label={translateUi('pc.use_name', { name: addonName(source) })}
        />
      </div>
      {confirming && (
        <ConfirmDialog
          title={translateUi('pc.remove_name', { name: addonName(source) })}
          destructive
          confirmLabel={translateUi('pc.remove')}
          onConfirm={() => {
            setConfirming(false);
            addonsEditor.remove(source.id);
          }}
          onCancel={() => setConfirming(false)}
        >
          {translateUi('pc.auden_stops_asking_it_for_songs')}
        </ConfirmDialog>
      )}
    </div>
  );
}

const iconButton = 'grid size-7 place-items-center rounded-full text-secondary hover:bg-quaternary disabled:opacity-30 disabled:hover:bg-transparent';

/** The phone's "Add an addon" row: a popup asks for the URL and identifies the addon before saving it. */
function AddAddon() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={`${settingsUi.row} w-full cursor-pointer gap-3 text-start`} onClick={() => setOpen(true)}>
        <span className="grid size-7 flex-none place-items-center rounded-full bg-key-bg text-white" aria-hidden="true">
          <MdAdd size={16} />
        </span>
        <span className={settingsUi.rowText}>
          <span className="text-key">{translateUi('pc.add_an_addon')}</span>
          <span className={settingsUi.rowDetail}>{translateUi('pc.point_auden_at_an_addon_server')}</span>
        </span>
      </button>
      {open && <AddAddonDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function AddAddonDialog({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState('');
  const add = useMutation({
    mutationFn: async (raw: string) => {
      const duplicate = duplicateOf(raw);
      if (duplicate) throw new Error(translateUi('addon.duplicate', { name: addonName(duplicate) }));
      return identifyAddon(raw);
    },
    onSuccess: (source) => {
      addonsEditor.add(source);
      toast(translateUi('pc.added_name', { name: addonName(source) }));
      onClose();
    },
  });
  const submit = () => {
    if (url.trim() && !add.isPending) add.mutate(url.trim());
  };
  return (
    <Dialog
      title={translateUi('pc.add_an_addon')}
      description={translateUi('pc.paste_the_addon_s_url_either')}
      onClose={onClose}
      onSubmit={submit}
      actions={
        <>
          <DialogButton onClick={onClose}>{translateUi('pc.cancel')}</DialogButton>
          <DialogButton tone="primary" type="submit" disabled={!url.trim() || add.isPending}>
            {add.isPending ? translateUi('pc.checking') : translateUi('pc.add')}
          </DialogButton>
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <input
          className={dialogField}
          type="url"
          placeholder="https://addon.example.com"
          value={url}
          spellCheck={false}
          autoComplete="off"
          autoFocus
          onChange={(e) => {
            setUrl(e.currentTarget.value);
            add.reset();
          }}
          aria-label={translateUi('pc.addon_url')}
          aria-invalid={!!add.error}
        />
        {add.error && <span className="type-callout text-red">{add.error.message}</span>}
      </div>
    </Dialog>
  );
}
