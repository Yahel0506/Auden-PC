import { createContext, useContext, useState, type ReactNode } from 'react';
import { MdCheck, SfCheck, SfChevronRight } from '@/components/icons/mobile';
import { Dialog, DialogButton } from '@/components/Dialog';
import { LiquidSwitch } from '@/components/LiquidSwitch';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { SegmentedPills } from '@/components/SegmentedPills';
import { Slider } from '@/components/Slider';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { settingsUi } from './settingsStyles';

/*
 * The rows of the phone's Settings (SettingsSheet.kt), measure for measure: SettingsGroup, SettingsRow, SettingsSubRow,
 * SliderRow, DestructiveRow and the choice pages. While something is searched for, a row that doesn't answer isn't
 * drawn and a card left without rows goes with it, so the main page can lay out every page's rows at once.
 */

/** Accents and capitals don't count: "automatica" finds "Reproducción automática". */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();

/** What is being searched for ('' = nothing), and whether the card's own heading already answers. */
const Search = createContext({ query: '', all: false });

export function SettingsSearch({ query, children }: { query: string; children: ReactNode }) {
  return <Search.Provider value={{ query: plain(query.trim()), all: false }}>{children}</Search.Provider>;
}

function useAnswers(...texts: (string | null | undefined)[]): boolean {
  const { query, all } = useContext(Search);
  return !query || all || texts.some((text) => !!text && plain(text).includes(query));
}

/** One page: its large title and its cards. */
export function SettingsPageFrame({ title, fallback = '/settings', children }: { title: string; fallback?: string; children: ReactNode }) {
  return (
    <div className={settingsUi.centered}>
      <PageHeader title={title} back fallback={fallback} />
      <div className={settingsUi.body}>{children}</div>
    </div>
  );
}

/** A card with its heading over it and its explanation under it. `top`: the room above a card without a heading. */
export function SettingsGroup({ header, footer, top = 26, disabled, children }: { header?: string; footer?: ReactNode; top?: number; disabled?: boolean; children: ReactNode }) {
  const search = useContext(Search);
  const all = !!search.query && !!header && plain(header).includes(search.query);
  return (
    <Search.Provider value={{ query: search.query, all }}>
      <div
        className={`first:mt-0! ${search.query ? '[&:not(:has(.settings-row))]:hidden' : ''} ${disabled ? 'pointer-events-none opacity-45' : ''}`}
        style={{ marginTop: top }}
      >
        {header && <h2 className={settingsUi.sectionHeaderFirst}>{header}</h2>}
        <section className={settingsUi.group}>{children}</section>
        {footer && !search.query && <div className={settingsUi.footer}>{footer}</div>}
      </div>
    </Search.Provider>
  );
}

export interface SettingsRowProps {
  title: string;
  detail?: ReactNode;
  /** 22px glyph; most of the phone's rows have none. */
  icon?: ReactNode;
  /** The value at the end, before what trails. */
  value?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  /** Opens a page. */
  to?: string;
  onClick?: () => void;
  /** Part of the row over it: no line between the two, and tight to it. */
  sub?: boolean;
  disabled?: boolean;
  /** Drawn in the row's own block, under its line: a segmented choice, tiles, a drawing. */
  under?: ReactNode;
  /** Other words it is found by. */
  keywords?: string;
  /** The line is a <label> for the control that trails. */
  control?: boolean;
}

export function SettingsRow({ title, detail, icon, value, trailing, chevron, to, onClick, sub, disabled, under, keywords, control }: SettingsRowProps) {
  if (!useAnswers(title, typeof detail === 'string' ? detail : null, keywords)) return null;
  const line = `flex w-full items-center px-4 text-start text-[16px] leading-5 tracking-[0.2px] text-(--set-ink) ${sub ? 'pb-2.5' : 'min-h-[52px] py-3'} ${
    to || onClick || control ? 'cursor-pointer hover:bg-(--set-hover)' : ''
  } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`;
  const inside = (
    <>
      {icon && (
        <span data-row-icon="" aria-hidden="true" className="me-3.5 grid size-[22px] flex-none place-items-center">
          {icon}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{title}</span>
        {detail && <span className={settingsUi.rowDetail}>{detail}</span>}
      </span>
      {(value != null || trailing || chevron || to) && (
        <span className="ms-3 flex max-w-[55%] flex-none items-center gap-2 text-(--set-muted)">
          {value != null && <span className="min-w-0 truncate">{value}</span>}
          {trailing}
          {(chevron || to) && <SfChevronRight size={20} className={settingsUi.chevron} />}
        </span>
      )}
    </>
  );
  return (
    <div className="settings-row relative" data-sub={sub ? '' : undefined}>
      {to ? (
        <PrefetchLink to={to} className={`${line} no-underline`}>
          {inside}
        </PrefetchLink>
      ) : onClick ? (
        <button type="button" className={line} onClick={onClick} disabled={disabled}>
          {inside}
        </button>
      ) : control ? (
        <label className={line}>{inside}</label>
      ) : (
        <div className={line}>{inside}</div>
      )}
      {under}
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
  ...row
}: Pick<SettingsRowProps, 'detail' | 'icon' | 'sub' | 'under' | 'keywords'> & { label: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return <SettingsRow title={label} disabled={disabled} control trailing={<LiquidSwitch checked={checked} disabled={disabled} onChange={onChange} />} {...row} />;
}

/** A name and its value on one line, the slider under them. */
export function SliderRow({
  title,
  detail,
  icon,
  value,
  text,
  min,
  max,
  step,
  onChange,
  disabled,
  sub,
}: {
  title: string;
  detail?: string;
  icon?: ReactNode;
  value: number;
  /** The value as it is read. */
  text: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  sub?: boolean;
}) {
  if (!useAnswers(title, detail)) return null;
  return (
    <div className={`settings-row relative px-4 pt-3 pb-1 text-[16px] leading-5 tracking-[0.2px] ${disabled ? 'pointer-events-none opacity-45' : ''}`} data-sub={sub ? '' : undefined}>
      <div className="flex items-center">
        {icon && (
          <span data-row-icon="" aria-hidden="true" className="me-3.5 grid size-[22px] flex-none place-items-center">
            {icon}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span>{title}</span>
          {detail && <span className={settingsUi.rowDetail}>{detail}</span>}
        </span>
        <span className="ms-3 text-(--set-muted) tabular-nums">{text}</span>
      </div>
      <div className={icon ? 'ps-9' : ''}>
        <Slider min={min} max={max} step={step} value={value} onChange={onChange} label={title} valueText={text} />
      </div>
    </div>
  );
}

/** The segmented choice under the row it belongs to. */
export function RowPills<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="px-4 pb-3.5">
      <SegmentedPills wide {...props} />
    </div>
  );
}

/** An action with nothing but its name, centred: red when it takes something away. */
export function ActionRow({ label, note, onClick, disabled, red }: { label: string; note?: string; onClick: () => void; disabled?: boolean; red?: boolean }) {
  if (!useAnswers(label)) return null;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`settings-row relative block w-full px-4 py-[15px] text-center text-[16px] leading-5 tracking-[0.2px] enabled:hover:bg-(--set-hover) disabled:*:opacity-45 ${red ? 'text-destructive' : 'text-(--set-ink)'}`}
    >
      <span className="block">{label}</span>
      {note && (
        <span role="status" className={`mt-0.5 block ${settingsUi.rowDetail}`}>
          {note}
        </span>
      )}
    </button>
  );
}

export interface Choice<T> {
  value: T;
  label: string;
  detail?: string;
  /** Before the name: an accent's dot. */
  leading?: ReactNode;
}

/** A question with its options in an alert (ChoiceAlert): a pick is saved at once and closes it. */
export function ChoiceDialog<T extends string | number>({ title, message, options, value, onChange, onClose }: { title: string; message?: string; options: readonly Choice<T>[]; value: T; onChange: (value: T) => void; onClose: () => void }) {
  return (
    <Dialog title={title} description={message} onClose={onClose} width={300} actions={<DialogButton onClick={onClose}>{translateUi('ui.cancel')}</DialogButton>}>
      <div role="radiogroup" aria-label={title} className="-mx-4 -mb-3">
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            onClick={() => {
              onClose();
              if (option.value !== value) onChange(option.value);
            }}
            className="flex min-h-[46px] w-full items-center border-t-[0.5px] border-divider px-4 py-[9px] text-start text-primary hover:bg-(--alert-quiet) active:bg-(--alert-quiet)"
          >
            {option.leading && <span className="me-3 flex-none">{option.leading}</span>}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] leading-5">{option.label}</span>
              {option.detail && <span className="text-[12px] leading-[15px] opacity-55">{option.detail}</span>}
            </span>
            {option.value === value && <MdCheck size={19} className="ms-2.5 flex-none" />}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

/** A row whose value is picked in an alert. */
export function ChoiceRow<T extends string | number>({
  options,
  value,
  onChange,
  message,
  trailing,
  ...row
}: Pick<SettingsRowProps, 'title' | 'detail' | 'icon' | 'disabled' | 'sub' | 'keywords' | 'under'> & { options: readonly Choice<T>[]; value: T; onChange: (value: T) => void; message?: string; trailing?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SettingsRow {...row} value={options.find((o) => o.value === value)?.label ?? ''} trailing={trailing} chevron onClick={() => setOpen(true)} />
      {open && <ChoiceDialog title={row.title} message={message} options={options} value={value} onChange={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A choice's own page (SettingsChoicePage): its options in a card, the one in force ticked. */
export function ChoicePage<T extends string>({ title, options, value, onChange, footer, fallback }: { title: string; options: readonly Choice<T>[]; value: T; onChange: (value: T) => void; footer?: string; fallback: string }) {
  return (
    <SettingsPageFrame title={title} fallback={fallback}>
      <SettingsGroup footer={footer}>
        <div role="radiogroup" aria-label={title}>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={option.value === value}
              onClick={() => onChange(option.value)}
              className="settings-row relative flex min-h-[52px] w-full items-center px-4 py-3 text-start text-[16px] leading-5 tracking-[0.2px] hover:bg-(--set-hover)"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span>{option.label}</span>
                {option.detail && <span className={settingsUi.rowDetail}>{option.detail}</span>}
              </span>
              {option.value === value && <SfCheck size={20} className="ms-3 flex-none" />}
            </button>
          ))}
        </div>
      </SettingsGroup>
    </SettingsPageFrame>
  );
}
