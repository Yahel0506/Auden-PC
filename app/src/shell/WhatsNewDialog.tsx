import { useId, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { releaseNotes, releaseVersions, type ReleaseSection } from '@/auden/releases/notes';
import { Dialog, DialogButton } from '@/components/Dialog';
import { LogoMark } from '@/components/icons/LogoMark';
import { SfChevronRight } from '@/components/icons/mobile';
import { LiquidSwitch } from '@/components/LiquidSwitch';
import { SegmentedPills } from '@/components/SegmentedPills';
import { desktop } from '@/desktop';
import { ReleaseNotes } from './ReleaseNotes';
import { closeWhatsNew, openUpdateDialog, useSoftwareUpdate, useWhatsNew } from './softwareUpdate';

/** The versions that can be looked back at. */
const SHOWN = 4;

/** The phone's update page (UpdateScreen.kt) as a dialog: the version that runs, what each brought, and whether betas are offered. */
export function WhatsNewHost() {
  return useWhatsNew((s) => s.open) ? <WhatsNewDialog onClose={closeWhatsNew} /> : null;
}

function WhatsNewDialog({ onClose }: { onClose: () => void }) {
  const running = __APP_VERSION__;
  const update = useSoftwareUpdate();
  const versions = releaseVersions.slice(0, SHOWN);
  const own = running.replace(/-.*$/, '');
  const [version, setVersion] = useState(versions.includes(own) ? own : (versions[0] ?? own));
  const notes = releaseNotes(version);
  const setBetas = async (on: boolean) => {
    const now = await desktop?.updates?.setBetas(on);
    // What that turned up is the news now.
    if (on && now?.available) {
      onClose();
      openUpdateDialog();
    }
  };
  return (
    <Dialog
      title={translateUi('whats_new.title')}
      onClose={onClose}
      width={480}
      actions={
        <>
          {update?.available && (
            <DialogButton
              onClick={() => {
                onClose();
                openUpdateDialog();
              }}
            >
              {translateUi('whats_new.see_update', { version: update.available.version })}
            </DialogButton>
          )}
          <DialogButton tone="primary" autoFocus onClick={onClose}>
            {translateUi('ui.done')}
          </DialogButton>
        </>
      }
    >
      <div className="flex flex-col items-center gap-1 pt-2 pb-1 text-center">
        <LogoMark size={52} className="[color:var(--keyColor)]" />
        <p className="mt-1.5 type-[700_26px/30px] tracking-[-0.02em]">v{running}</p>
        <p className="type-[400_13px/18px] text-secondary">{translateUi('whats_new.installed')}</p>
      </div>
      {versions.length > 1 && (
        <div className="self-center">
          <SegmentedPills label={translateUi('whats_new.version')} value={version} options={versions.map((v) => ({ value: v, label: v }))} onChange={setVersion} />
        </div>
      )}
      <div key={version} className="rounded-[20px] bg-(--alert-quiet) px-4 py-1">
        {!notes ? (
          <p className="py-3 type-[400_13px/18px] text-secondary">{translateUi('whats_new.none')}</p>
        ) : (
          <>
            {notes.intro && (
              <div className="border-b border-(--menu-separator) py-3">
                <ReleaseNotes markdown={notes.intro} />
              </div>
            )}
            {notes.sections.map((section) => (
              <Section key={section.title} section={section} />
            ))}
          </>
        )}
      </div>
      {update && (
        <div className="flex items-center gap-4 px-1 pt-1">
          <span className="min-w-0 flex-1">
            <span className="block type-[500_13px/18px]">{translateUi('whats_new.betas')}</span>
            <span className="block type-[400_12px/16px] text-secondary">{translateUi('whats_new.betas_detail')}</span>
          </span>
          <LiquidSwitch label={translateUi('whats_new.betas')} checked={update.betas} onChange={(on) => void setBetas(on)} />
        </div>
      )}
    </Dialog>
  );
}

/** One part of the app and what changed in it, closed until its row is pressed (ChangelogDropdowns.kt). */
function Section({ section }: { section: ReleaseSection }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-b border-(--menu-separator) last:border-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 py-3 text-start">
        <span className="min-w-0 flex-1 type-[600_14px/18px]">{section.title}</span>
        {section.entries > 0 && <span className="type-[400_13px/18px] text-secondary">{section.entries}</span>}
        <SfChevronRight size={13} aria-hidden className={`flex-none text-secondary transition-transform duration-300 [transition-timing-function:var(--spring-app)] ${open ? 'rotate-90' : ''}`} />
      </button>
      <div id={id} inert={!open} className={`grid transition-[grid-template-rows,opacity] duration-300 [transition-timing-function:var(--spring-app)] ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="pb-3.5">
            <ReleaseNotes markdown={section.body} />
          </div>
        </div>
      </div>
    </div>
  );
}
