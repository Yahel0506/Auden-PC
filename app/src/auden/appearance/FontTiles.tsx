import { useEffect, useRef, useState } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { MdAdd, SfClose } from '@/components/icons/mobile';
import { toast } from '@/state/toast';
import { useDisplay } from './display';
import { BUILT_IN_FONTS, DEFAULT_FONT, fontStack, importedColours, useFonts, type BuiltInFont, type ImportedFont } from './fonts';

/** Blobs of colour melted together, as the player's backdrop is. */
function Blobs({ colours: [ground, a, b, c] }: { colours: BuiltInFont['colours'] }) {
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
      <defs>
        <filter id="font-blobs" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="13" />
        </filter>
      </defs>
      <rect width="100" height="100" fill={ground} />
      <g filter="url(#font-blobs)">
        <ellipse cx="85" cy="75" rx="42" ry="30" fill={c} />
        <ellipse cx="20" cy="95" rx="37" ry="27" fill={b} />
        <ellipse cx="22" cy="15" rx="40" ry="27" fill={a} />
        <ellipse cx="95" cy="10" rx="20" ry="22" fill={b} />
      </g>
    </svg>
  );
}

const plate =
  'relative grid size-[50px] place-items-center rounded-[14px] bg-black/45 text-[22px] leading-none font-semibold text-white shadow-[inset_0_0_0_0.7px_rgb(255_255_255/0.2)]';

/**
 * One face: "Aa" in it on a dark plate over the face's own colours, and its name. The one in use draws in a little and a
 * ring of the accent closes round it.
 */
function FontTile({ id, name, note, colours, selected, onSelect, onRemove }: { id: string; name: string; note?: string; colours: BuiltInFont['colours']; selected: boolean; onSelect: () => void; onRemove?: () => void }) {
  return (
    <div className="group/font relative flex w-[76px] flex-col items-center">
      <button type="button" role="radio" aria-checked={selected} onClick={onSelect} className="peer flex w-full flex-col items-center gap-1.5 text-[12px] leading-4 text-(--set-muted) aria-checked:font-semibold aria-checked:text-(--set-ink)">
        <span className={`block rounded-[20px] transition-[box-shadow] duration-300 ${selected ? 'shadow-[inset_0_0_0_2.5px_var(--keyColor)]' : ''}`}>
          <span className={`relative grid size-[76px] place-items-center overflow-hidden rounded-[19px] transition-[scale] duration-[530ms] ease-(--spring-app) ${selected ? 'scale-88' : ''}`}>
            <Blobs colours={colours} />
            <span className={plate} style={{ fontFamily: fontStack(id) }}>Aa</span>
          </span>
        </span>
        <span className="w-full truncate text-center" title={name}>{name}</span>
        {note && <span className="-mt-1.5 text-[11px] font-normal text-(--set-muted)">{note}</span>}
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={`${translateUi('set.font_remove')} ${name}`}
          onClick={onRemove}
          className="glass-round glass-dark lens-28 absolute -top-1.5 -right-1.5 grid size-7 scale-75 place-items-center text-white opacity-0 transition-opacity group-hover/font:opacity-100 focus-visible:opacity-100"
        >
          <SfClose size={13} />
        </button>
      )}
    </div>
  );
}

/** Settings › Appearance › Font: a few words in the face in use, the faces, and the listener's own files (FontSettings.kt). */
export function FontSettings() {
  const { font, setFont } = useDisplay();
  const { imported, load, add, remove } = useFonts();
  const picker = useRef<HTMLInputElement>(null);
  const [leaving, setLeaving] = useState<ImportedFont | null>(null);
  useEffect(() => void load(), [load]);

  const take = async (file: File | undefined) => {
    if (!file) return;
    const id = await add(file);
    if (id) setFont(id);
    else toast(translateUi('set.font_import_failed'));
  };

  return (
    <div className="px-4 pb-4">
      <div className="mb-4 rounded-[14px] bg-(--set-page) px-4 py-3.5" style={{ fontFamily: 'var(--font-family)' }}>
        <p className="text-[22px] leading-7 font-bold">{translateUi('set.font_sample_title')}</p>
        <p className="mt-1 text-[14px] leading-5 text-(--set-muted)">{translateUi('set.font_sample_subtitle')}</p>
      </div>
      <div role="radiogroup" aria-label={translateUi('set.font')} className="flex flex-wrap gap-x-3 gap-y-3.5">
        {BUILT_IN_FONTS.map((f) => (
          <FontTile key={f.id} id={f.id} name={f.name ?? translateUi('set.font_system')} colours={f.colours} selected={font === f.id} onSelect={() => setFont(f.id)} />
        ))}
        {imported.map((f, i) => (
          <FontTile key={f.id} id={f.id} name={f.name} note={translateUi('set.font_custom')} colours={importedColours(i)} selected={font === f.id} onSelect={() => setFont(f.id)} onRemove={() => setLeaving(f)} />
        ))}
        <button type="button" onClick={() => picker.current?.click()} className="flex w-[76px] flex-col items-center gap-1.5 text-[12px] leading-4 text-(--set-muted) hover:text-(--set-ink)">
          <span className="grid size-[76px] place-items-center rounded-[19px] bg-(--set-line)">
            <span className={plate}><MdAdd size={24} /></span>
          </span>
          {translateUi('set.font_add')}
        </button>
      </div>
      <input
        ref={picker}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/*"
        className="hidden"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {leaving && (
        <ConfirmDialog
          title={translateUi('set.font_delete_title', { name: leaving.name })}
          confirmLabel={translateUi('set.font_remove')}
          destructive
          onCancel={() => setLeaving(null)}
          onConfirm={() => {
            if (font === leaving.id) setFont(DEFAULT_FONT);
            void remove(leaving.id);
            setLeaving(null);
          }}
        >
          {translateUi('set.font_delete_message')}
        </ConfirmDialog>
      )}
    </div>
  );
}
