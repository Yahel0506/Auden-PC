/*
 * The phone's grouped settings (SettingsSheet.kt): cards of 24px with continuous corners, no border and no shadow, rows
 * of 52px and up. The colours are the `--set-*` of `[data-grouped]` (global.css), and so is the line between two rows.
 * The pages made of ready-made rows use settingsKit.tsx; these are the same measures for the ones that lay out their own.
 */

const row = 'settings-row relative flex min-h-[52px] items-center justify-between px-4 py-3 text-[16px] leading-5 tracking-[0.2px] text-(--set-ink)';
const integration = 'settings-row relative grid min-h-[52px] items-center gap-x-3.5 px-4 py-3 text-[16px] leading-5 tracking-[0.2px] text-(--set-ink)';
const fieldLook = 'squircle-[11px] border-0 bg-(--segmentTrack) px-3 py-2 text-[15px] leading-5 text-(--set-ink) outline-none placeholder:text-(--set-muted) ';
const field = `w-[220px] flex-none ${fieldLook}`;
const header = 'mx-1 mb-2 text-[11px] leading-[14px] font-medium uppercase tracking-[0.3px] text-(--set-muted)';

export const settingsUi = {
  /** The page title and its rows as one column, centred in the page. */
  centered: 'mx-auto max-w-[calc(640px+2*var(--body-gutter))]',
  body: 'mx-(--body-gutter) mt-3.5 mb-[120px] max-w-[640px] text-(--set-ink)',
  group: 'overflow-hidden squircle-[24px] bg-(--set-card)',
  sectionHeader: `${header} mt-[26px]`,
  sectionHeaderFirst: `${header} mt-0`,
  footer: 'mx-1 mt-2 text-[14px] leading-[18px] tracking-[0.3px] text-(--set-muted)',

  row,
  /** A row holding a switch, a select or a field: the whole row is its label. */
  controlRow: `${row} cursor-pointer gap-3`,
  rowText: 'flex min-w-0 flex-1 flex-col gap-0.5',
  /** A row's glyph: 22px, 14 from the text. */
  rowIcon: 'me-0.5 grid size-[22px] flex-none place-items-center',
  /** A row's name where the control follows it rather than the label wrapping both. */
  rowLabel: 'flex-1',
  rowDetail: 'text-[14px] leading-[18px] tracking-[0.3px] text-(--set-muted)',
  value: 'inline-flex items-center gap-1.5 text-right text-[16px] leading-5 text-(--set-muted)',
  dot: 'size-2 rounded-full bg-green',

  /** Download rows: browser logo, title and detail, chevron. */
  download: 'settings-row relative grid min-h-[52px] grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3 hover:bg-(--set-hover)',
  updateDot: 'size-2.5 justify-self-center rounded-full bg-key',
  downloadText: 'flex min-w-0 flex-col gap-0.5',
  downloadTitle: 'text-[16px] leading-5 text-key',
  downloadDetail: 'text-[14px] leading-[18px] text-(--set-muted)',
  chevron: 'flex-none text-(--set-muted) opacity-70',
  steps: 'mx-1 mt-2.5 list-decimal ps-[18px] text-[14px] leading-[18px] text-(--set-muted) [&>li+li]:mt-1',

  /** Integration rows: the service's mark, the name, the state. */
  integration: `${integration} grid-cols-[22px_minmax(0,1fr)_auto]`,
  /** An integration row without the mark. */
  integrationPlain: `${integration} grid-cols-[minmax(0,1fr)_auto]`,
  integrationName: 'min-w-0',
  /** Settings: an integration row that opens a page of its own. */
  linkRow: 'w-full cursor-pointer text-start hover:bg-(--set-hover)',
  /** A row's own action, after its status (Connect, Disconnect). */
  inlineButton: 'ml-2 flex-none rounded-pill bg-(--segmentTrack) px-3 py-1.5 text-[14px] leading-4 font-medium text-(--set-ink) disabled:opacity-45',
  inlineLink: 'text-key',

  input: field,
  /** The same field, filling what the row leaves (a URL). */
  inputWide: `min-w-0 flex-1 ${fieldLook}`,
  /** A row's main action beside a field (Join, Add). */
  primaryButton: 'flex-none rounded-pill bg-key-bg px-4 py-2 text-[14px] leading-4 font-medium text-white disabled:opacity-45',
  /** Its quieter sibling (Test, Remove), the same size. */
  secondaryButton: 'flex-none rounded-pill bg-(--segmentTrack) px-4 py-2 text-[14px] leading-4 font-medium text-(--set-ink) disabled:opacity-45',
};
