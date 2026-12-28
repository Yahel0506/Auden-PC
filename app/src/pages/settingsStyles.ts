/*
 * The phone's grouped settings, block for block and in its order, drawn as a computer's: rows of 44px and up with the
 * control on the row itself, in the phone's cards of 24px. The colours are the `--set-*` of `[data-grouped]` (global.css), and so
 * is the line between two rows. The pages made of ready-made rows use settingsKit.tsx; these are the same measures for
 * the ones that lay out their own.
 */

const text = 'text-[13px] leading-[18px]';
const row = `settings-row relative flex min-h-11 items-center justify-between px-4 py-2.5 ${text} text-(--set-ink)`;
const integration = `settings-row relative grid min-h-11 items-center gap-x-3 px-4 py-2.5 ${text} text-(--set-ink)`;
const fieldLook = 'h-7 rounded-[11px] border-0 bg-(--segmentTrack) px-2.5 text-[13px] leading-5 text-(--set-ink) outline-none placeholder:text-(--set-muted) ';
const field = `w-[220px] flex-none ${fieldLook}`;
const header = 'mx-4 mb-2 text-[12px] leading-4 font-semibold text-(--set-muted)';
const button = 'h-7 flex-none rounded-pill px-3.5 text-[13px] leading-5 font-medium whitespace-nowrap enabled:hover:brightness-110 disabled:opacity-45';

export const settingsUi = {
  group: 'overflow-hidden rounded-[24px] bg-(--set-card)',
  sectionHeader: `${header} mt-8`,
  sectionHeaderFirst: `${header} mt-0`,
  footer: 'mx-4 mt-2.5 text-[12px] leading-4 text-(--set-muted)',

  row,
  /** A row holding a switch, a select or a field: the whole row is its label. */
  controlRow: `${row} cursor-pointer gap-3`,
  rowText: 'flex min-w-0 flex-1 flex-col gap-0.5',
  /** A row's glyph: 18px. */
  rowIcon: 'me-0.5 grid size-[18px] flex-none place-items-center',
  /** A row's name where the control follows it rather than the label wrapping both. */
  rowLabel: 'flex-1',
  rowDetail: 'text-[12px] leading-4 text-(--set-muted)',
  value: 'inline-flex items-center gap-1.5 text-right text-[13px] leading-[18px] text-(--set-muted)',
  dot: 'size-2 rounded-full bg-green',

  /** Download rows: browser logo, title and detail, chevron. */
  download: 'settings-row relative grid min-h-9 grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-[7px] hover:bg-(--set-hover)',
  updateDot: 'size-2.5 justify-self-center rounded-full bg-key',
  downloadText: 'flex min-w-0 flex-col gap-0.5',
  downloadTitle: 'text-[13px] leading-[18px] text-key',
  downloadDetail: 'text-[12px] leading-4 text-(--set-muted)',
  chevron: 'flex-none text-(--set-muted) opacity-70',
  steps: 'mx-4 mt-2 list-decimal ps-[18px] text-[12px] leading-4 text-(--set-muted) [&>li+li]:mt-1',

  /** Integration rows: the service's mark, the name, the state. */
  integration: `${integration} grid-cols-[18px_minmax(0,1fr)_auto]`,
  /** An integration row without the mark. */
  integrationPlain: `${integration} grid-cols-[minmax(0,1fr)_auto]`,
  integrationName: 'min-w-0',
  /** Settings: an integration row that opens a page of its own. */
  linkRow: 'w-full cursor-pointer text-start hover:bg-(--set-hover)',
  /** A row's own action, after its status (Connect, Disconnect). */
  inlineButton: `ml-2 ${button} bg-(--segmentTrack) text-(--set-ink)`,
  /** What a service that isn't connected offers at the end of its row. */
  connectButton: `${button} bg-key/14 text-key`,
  inlineLink: 'text-key',

  input: field,
  /** The same field, filling what the row leaves (a URL). */
  inputWide: `min-w-0 flex-1 ${fieldLook}`,
  /** A row's main action beside a field (Join, Add). */
  primaryButton: `${button} bg-key-bg text-white`,
  /** Its quieter sibling (Test, Remove), the same size. */
  secondaryButton: `${button} bg-(--segmentTrack) text-(--set-ink)`,
};
