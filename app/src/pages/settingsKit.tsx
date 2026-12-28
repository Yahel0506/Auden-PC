import { createContext, useContext, type ReactNode } from 'react';
import { SfChevronRight } from '@/components/icons/mobile';
import { LiquidSwitch } from '@/components/LiquidSwitch';
import { PrefetchLink } from '@/components/PrefetchLink';
import { SegmentedPills } from '@/components/SegmentedPills';
import { Select, type SelectOption } from '@/components/Select';
import { Slider } from '@/components/Slider';
import { settingsUi } from './settingsStyles';

/*
 * The rows of the phone's Settings (SettingsSheet.kt), each in the phone's place and drawn as a computer's (settingsStyles):
 * SettingsGroup, SettingsRow, SliderRow, ActionRow and the choices. While something is searched for, a row that doesn't answer isn't
 * drawn and a card left without rows goes with it, so the main page can lay out every page's rows at once.
 */

/** Accents and capitals don't count: "automatica" finds "Reproducción automática". */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();

/** What is being searched for ('' = nothing), and whether the card's own heading already answers. */
const Search = createContext({ query: '', all: false });

export function SettingsSearch({ query, children }: { query: string; children: ReactNode }) {
  return <Search.Provider value={{ query: plain(query.trim()), all: false }}>{children}</Search.Provider>;
}

/** Whether what is searched for is in any of [texts]: a row draws itself only then. */
export function useAnswers(...texts: (string | null | undefined)[]): boolean {
  const { query, all } = useContext(Search);
  return !query || all || texts.some((text) => !!text && plain(text).includes(query));
}

/** A card with its heading over it and its explanation under it. `top`: the room above a card without a heading. */
export function SettingsGroup({ header, footer, top = 28, disabled, children }: { header?: string; footer?: ReactNode; top?: number; disabled?: boolean; children: ReactNode }) {
  const search = useContext(Search);
  const all = !!search.query && !!header && plain(header).includes(search.query);
  return (
    <Search.Provider value={{ query: search.query, all }}>
      <div
        className={`first:mt-0! ${search.query ? '[&:not(:has(.settings-row,.settings-action))]:hidden' : ''} ${disabled ? 'pointer-events-none opacity-45' : ''}`}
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
  /** 18px glyph; most of the phone's rows have none. */
  icon?: ReactNode;
  /** In the glyph's place, at its own size: the profile's picture. */
  media?: ReactNode;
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

export function SettingsRow({ title, detail, icon, media, value, trailing, chevron, to, onClick, sub, disabled, under, keywords, control }: SettingsRowProps) {
  if (!useAnswers(title, typeof detail === 'string' ? detail : null, keywords)) return null;
  const line = `flex w-full items-center px-4 text-start text-[13px] leading-[18px] text-(--set-ink) ${sub ? 'pb-2' : 'min-h-11 py-2.5'} ${
    to || onClick || control ? 'cursor-pointer hover:bg-(--set-hover)' : ''
  } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`;
  const inside = (
    <>
      {icon && (
        <span data-row-icon="" aria-hidden="true" className="me-3 grid size-[18px] flex-none place-items-center [&_svg]:size-[18px]">
          {icon}
        </span>
      )}
      {media && <span className="me-3 flex flex-none">{media}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{title}</span>
        {detail && <span className={settingsUi.rowDetail}>{detail}</span>}
      </span>
      {(value != null || trailing || chevron || to) && (
        <span className="ms-6 flex max-w-[75%] flex-none items-center gap-2 text-(--set-muted)">
          {value != null && <span className="min-w-0 truncate">{value}</span>}
          {trailing}
          {(chevron || to) && <SfChevronRight size={13} className={settingsUi.chevron} />}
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

/** A name, its slider and its value, on one line. */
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
  return (
    <SettingsRow
      title={title}
      detail={detail}
      icon={icon}
      sub={sub}
      disabled={disabled}
      trailing={
        <span className={`flex items-center gap-3 ${disabled ? 'pointer-events-none' : ''}`}>
          <span className="w-[180px]">
            <Slider min={min} max={max} step={step} value={value} onChange={onChange} label={title} valueText={text} />
          </span>
          <span className="min-w-11 text-end tabular-nums">{text}</span>
        </span>
      }
    />
  );
}

/** The segmented choice at the end of the row it belongs to. */
export function RowPills<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <span className="text-(--set-ink)">
      <SegmentedPills {...props} />
    </span>
  );
}

/** Actions with nothing but their names, in a row under what they act on. */
export function SettingsActions({ children }: { children: ReactNode }) {
  return <div className="mt-2.5 flex flex-wrap gap-2 empty:hidden">{children}</div>;
}

/** One of them: red when it takes something away. */
export function ActionRow({ label, onClick, disabled, red }: { label: string; onClick: () => void; disabled?: boolean; red?: boolean }) {
  if (!useAnswers(label)) return null;
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`settings-action ${settingsUi.secondaryButton} ${red ? 'text-destructive!' : ''}`}>
      {label}
    </button>
  );
}

/** A row whose value is picked from a pop-up button. */
export function ChoiceRow<T extends string | number>({
  options,
  value,
  onChange,
  trailing,
  disabled,
  ...row
}: Pick<SettingsRowProps, 'title' | 'detail' | 'icon' | 'disabled' | 'sub' | 'keywords' | 'under'> & { options: readonly SelectOption<T>[]; value: T; onChange: (value: T) => void; trailing?: ReactNode }) {
  return (
    <SettingsRow
      {...row}
      disabled={disabled}
      trailing={
        <>
          {trailing}
          <Select label={row.title} options={options} value={value} disabled={disabled} onChange={onChange} />
        </>
      }
    />
  );
}
