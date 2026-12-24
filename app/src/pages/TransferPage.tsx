import { AppleMusicMark, SpotifyMark, YtMusicMark } from '@/components/icons/brands';
import { MdCheck, MdDescription, MdKeyboardArrowDown, MdUndo, SfHeartFill, SfTransfer, ServiceTidal } from '@/components/icons/mobile';
import { SegmentedPills } from '@/components/SegmentedPills';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t as translateUi } from '@/auden/backup/ui/i18n';
import { useMatchReview } from '@/auden/playlists/matchReview';
import type { Progress } from '@/auden/transfer/engine';
import { support, targetsFor, unitId, type Kind, type SourceId, type TargetId, type Unit } from '@/auden/transfer/model';
import { useTransfer } from '@/auden/transfer/session';
import { showTransferOnBanner } from '@/auden/transfer/banner';
import { BackButton } from '@/components/BackButton';
import { useSignedIn } from '@/data/music/queries';
import { useExtension } from '@/extension/useExtension';
import { openSpotifySignIn, useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { settingsUi } from './settingsStyles';

/**
 * Settings › Transfer music (TransferScreen.kt): pick where from and where to, tick what to bring, see how many items
 * go where and confirm, then watch it, stop it, carry on with it later, and read what found no match. A write to the
 * listener's account is only reachable through the confirmation step.
 */

const sourceName = (s: SourceId | null): string => (s === 'spotify' ? translateUi('transfer.source_spotify') : s === 'files' ? translateUi('transfer.source_files') : translateUi('transfer.source_ytmusic'));
const targetName = (t: TargetId | null): string => (t === 'ytmusic' ? translateUi('transfer.target_ytmusic') : translateUi('transfer.target_device'));

const primary = `${settingsUi.primaryButton} cursor-pointer `;
const secondary = `${settingsUi.secondaryButton} cursor-pointer `;
const note = 'type-callout text-secondary';

/** A choice among a few: one pressed. Unavailable ones are plain text with the reason, never a button that does nothing. */
/** The line between rows is the list item's here: the button inside has no sibling to draw it against. */
const choiceRow = 'settings-row relative';

function Choice({ pressed, onPick, title, detail, icon }: { pressed: boolean; onPick: () => void; title: string; detail: string; icon: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onPick}
      className={`${settingsUi.row} w-full cursor-pointer gap-3 text-start `}
    >
      <span data-row-icon className={settingsUi.rowIcon} aria-hidden="true">{icon}</span>
      <span className={settingsUi.rowText}>
        <span>{title}</span>
        <span className={settingsUi.rowDetail}>{detail}</span>
      </span>
      <span className={`grid size-5 flex-none place-items-center rounded-full ring-1 ring-inset ${pressed ? 'bg-key-bg text-white ring-transparent' : 'ring-tertiary/60'}`} aria-hidden="true">
        {pressed && <MdCheck size={13} />}
      </span>
    </button>
  );
}

function Unavailable({ title, reason, icon, action }: { title: string; reason: string; icon: ReactNode; action?: ReactNode }) {
  return (
    <li className={`${settingsUi.row} gap-3 opacity-80`}>
      <span data-row-icon className={settingsUi.rowIcon} aria-hidden="true">{icon}</span>
      <span className={settingsUi.rowText}>
        <span>{title}</span>
        <span className={settingsUi.rowDetail}>{reason}</span>
      </span>
      {action}
    </li>
  );
}

const markOf = (s: 'ytmusic' | 'spotify') => (s === 'ytmusic' ? <YtMusicMark size={22} /> : <SpotifyMark size={22} />);

function Start() {
  const extension = useExtension();
  const ytSignedIn = useSignedIn();
  const spotifySignedIn = useSpotifySignedIn();
  const source = useTransfer((s) => s.source);
  const target = useTransfer((s) => s.target);
  const resumable = useTransfer((s) => s.resumable);
  const picker = useRef<HTMLInputElement>(null);
  const hasExtension = extension.state === 'present';

  const sourceReady = (s: SourceId): boolean => (s === 'files' ? true : s === 'ytmusic' ? ytSignedIn : hasExtension && spotifySignedIn);
  const targets = source ? targetsFor(source).filter((t) => t !== 'ytmusic' || ytSignedIn) : [];
  const chosenTarget = target && targets.includes(target) ? target : null;
  const set = (s: SourceId, t: TargetId) => useTransfer.getState().setRoute(s, t);

  return (
    <>
      {resumable && (
        <section className={`${settingsUi.group} mb-6 flex flex-wrap items-center gap-3 p-4`} role="status">
          <span className={`${settingsUi.rowText} min-w-[220px]`}>
            <span className="text-[13px] leading-[18px] font-semibold">{translateUi('transfer.resume_title')}</span>
            <span className={settingsUi.rowDetail}>{translateUi('transfer.resume_detail', { done: resumable.done.length, total: resumable.units.length })}</span>
          </span>
          <button type="button" className={primary} onClick={() => useTransfer.getState().resume()}>{translateUi('transfer.resume')}</button>
          <button type="button" className={secondary} onClick={() => useTransfer.getState().discardResume()}>{translateUi('transfer.discard')}</button>
        </section>
      )}

      <h2 className={settingsUi.sectionHeaderFirst}>{translateUi('transfer.from')}</h2>
      <ul className={settingsUi.group} aria-label={translateUi('transfer.from')}>
        {(['ytmusic', 'spotify'] as const).map((s) =>
          sourceReady(s) ? (
            <li key={s} className={choiceRow}>
              <Choice
                pressed={source === s}
                onPick={() => set(s, targetsFor(s)[0]!)}
                title={sourceName(s)}
                detail={translateUi('transfer.connected')}
                icon={markOf(s)}
              />
            </li>
          ) : (
            <Unavailable
              key={s}
              title={sourceName(s)}
              icon={markOf(s)}
              reason={s === 'ytmusic' ? translateUi('transfer.sign_in_ytmusic') : !hasExtension ? translateUi('transfer.extension_needed') : translateUi('transfer.sign_in_spotify')}
              action={s === 'spotify' && hasExtension ? <button type="button" className={secondary} onClick={() => openSpotifySignIn()}>{translateUi('transfer.open_spotify_sign_in')}</button> : undefined}
            />
          ),
        )}
        <li className={choiceRow}>
          <Choice pressed={source === 'files'} onPick={() => set('files', 'device')} title={sourceName('files')} detail={translateUi('transfer.source_files_detail')} icon={<MdDescription size={22} />} />
        </li>
      </ul>

      {source && source !== 'files' && (
        <>
          <h2 className={settingsUi.sectionHeader}>{translateUi('transfer.to')}</h2>
          <ul className={settingsUi.group} aria-label={translateUi('transfer.to')}>
            {targets.map((t) => (
              <li key={t} className={choiceRow}>
                <Choice
                  pressed={chosenTarget === t}
                  onPick={() => set(source, t)}
                  title={targetName(t)}
                  detail={translateUi(t === 'ytmusic' ? 'transfer.target_ytmusic_detail' : 'transfer.target_device_detail')}
                  icon={<SfTransfer size={22} />}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 flex items-center gap-3">
        {source === 'files' ? (
          <>
            <button type="button" className={primary} onClick={() => picker.current?.click()}>{translateUi('transfer.pick_files')}</button>
            <input
              ref={picker}
              type="file"
              hidden
              multiple
              accept=".m3u,.m3u8,.xspf,.json"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = '';
                if (files.length) useTransfer.getState().openFiles(files);
              }}
            />
          </>
        ) : (
          <button type="button" className={primary} disabled={!source || !chosenTarget} onClick={() => void useTransfer.getState().open()}>{translateUi('transfer.see_music')}</button>
        )}
      </div>

      <h2 className={settingsUi.sectionHeader}>{translateUi('transfer.not_applicable')}</h2>
      <ul className={settingsUi.group}>
        {([['Apple Music', <AppleMusicMark key="a" size={22} />], ['Tidal', <ServiceTidal key="t" size={22} />]] as const).map(([service, icon]) => (
          <Unavailable key={service} title={service} icon={icon} reason={translateUi('transfer.no_signin_service')} />
        ))}
      </ul>
    </>
  );
}

function Tick({ checked, onChange, children, label }: { checked: boolean; onChange: () => void; children: ReactNode; label: string }) {
  return (
    <label className={`${settingsUi.row} cursor-pointer gap-3`}>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={onChange} aria-label={label} />
      <span className="grid size-5 flex-none place-items-center rounded-[6px] text-transparent ring-1 ring-inset ring-tertiary/60 peer-checked:bg-key-bg peer-checked:text-white peer-checked:ring-transparent " aria-hidden="true">
        <MdCheck size={13} />
      </span>
      {children}
    </label>
  );
}

function Cover({ url, round }: { url?: string | null; round: boolean }) {
  const shape = `size-10 flex-none ${round ? 'rounded-full' : 'rounded-[6px]'}`;
  return url ? <img src={url} alt="" loading="lazy" className={`${shape} object-cover`} /> : <span className={`${shape} bg-quaternary`} aria-hidden="true" />;
}

function Section({ kind, title, units, unreadable, reason }: { kind: Kind; title: string; units: Unit[]; unreadable?: boolean; reason?: string }) {
  const ticked = useTransfer((s) => s.ticked);
  const all = units.length > 0 && units.every((u) => ticked.includes(u.id));
  return (
    <section>
      <div className="mx-4 mt-6 mb-2 flex min-h-5 items-center gap-3">
        <h2 className="type-subhead-emphasized uppercase text-secondary tracking-[0.12em] opacity-80">{title}</h2>
        {units.length > 0 && (
          <button type="button" className="ms-auto cursor-pointer type-callout text-key " onClick={() => useTransfer.getState().toggleAll(kind)}>
            {all ? translateUi('transfer.clear_all') : translateUi('transfer.select_all')}
          </button>
        )}
      </div>
      {reason ? (
        <p className={`${note} mx-4`}>{reason}</p>
      ) : unreadable ? (
        <p className={`${note} mx-4`} role="status">{translateUi('transfer.category_unreadable', { what: title.toLowerCase() })}</p>
      ) : units.length === 0 ? (
        <p className={`${note} mx-4`}>{translateUi('transfer.none_here')}</p>
      ) : (
        <ul className={settingsUi.group}>
          {units.map((u) => (
            // A long library is hundreds of rows: those off screen are not laid out.
            <li key={u.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_56px]">
              <Tick checked={ticked.includes(u.id)} onChange={() => useTransfer.getState().toggle(u.id)} label={u.title}>
                <Cover url={u.thumbnail} round={kind === 'artist'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] leading-[18px]">{u.title}</span>
                  {u.subtitle && <span className={`${settingsUi.rowDetail} block truncate`}>{u.subtitle}</span>}
                </span>
              </Tick>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Choosing() {
  const offer = useTransfer((s) => s.offer);
  const source = useTransfer((s) => s.source)!;
  const target = useTransfer((s) => s.target)!;
  const ticked = useTransfer((s) => s.ticked);
  const likesId = unitId('likes', 'liked');
  const reasonFor = (kind: Kind): string | undefined => {
    const s = support(source, target, kind);
    return s.ok ? undefined : translateUi(s.reason);
  };
  // One kind at a time: with a few hundred playlists the albums and artists would be a long scroll away.
  const [shown, setShown] = useState<'playlist' | 'album' | 'artist'>('playlist');
  if (!offer) return null;
  const files = source === 'files';
  const categories = [
    { kind: 'playlist', title: translateUi('transfer.playlists'), units: offer.playlists },
    { kind: 'album', title: translateUi('transfer.albums'), units: offer.albums },
    { kind: 'artist', title: translateUi('transfer.artists'), units: offer.artists },
  ] as const;
  return (
    <>
      <p className={note}>{sourceName(source)} → {targetName(target)}</p>
      {files ? (
        <Section kind="file" title={translateUi('transfer.files')} units={offer.playlists} />
      ) : (
        <>
          {offer.likes && (
            <section>
              <h2 className="mx-4 mt-6 mb-2 type-subhead-emphasized uppercase text-secondary tracking-[0.12em] opacity-80">{translateUi('transfer.liked_songs')}</h2>
              <ul className={settingsUi.group}>
                <li>
                  <Tick checked={ticked.includes(likesId)} onChange={() => useTransfer.getState().toggle(likesId)} label={translateUi('transfer.liked_songs')}>
                    <span className="grid size-10 flex-none place-items-center rounded-[6px] bg-quaternary text-key" aria-hidden="true"><SfHeartFill size={20} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-[18px]">{translateUi('transfer.liked_songs')}</span>
                      <span className={settingsUi.rowDetail}>{translateUi('transfer.liked_songs_detail')}</span>
                    </span>
                  </Tick>
                </li>
              </ul>
            </section>
          )}
          <div className="mt-8">
            <SegmentedPills
              wide
              label={translateUi('transfer.see_music')}
              value={shown}
              onChange={setShown}
              options={categories.map((c) => ({ value: c.kind, label: c.units.length ? `${c.title} (${c.units.length})` : c.title }))}
            />
          </div>
          <Section key={shown} {...categories.find((c) => c.kind === shown)!} unreadable={offer.unreadable.has(shown)} reason={reasonFor(shown)} />
        </>
      )}
      <div className="sticky bottom-(--bar-clearance) mt-8 flex items-center gap-3 rounded-pill bg-(--pageBG) bg-linear-to-r from-quinary to-quinary px-4 py-2 shadow-[0_4px_20px_rgb(0_0_0/0.25)] ring-1 ring-white/10">
        <span className="min-w-0 flex-1 type-body">{translateUi('transfer.selected', { count: ticked.length })}</span>
        <button type="button" className={secondary} onClick={() => useTransfer.getState().back()}>{translateUi('transfer.back')}</button>
        <button type="button" className={primary} disabled={ticked.length === 0} onClick={() => useTransfer.getState().review()}>{translateUi('transfer.review')}</button>
      </div>
    </>
  );
}

function Confirming() {
  const summary = useTransfer((s) => s.summary)!;
  const source = useTransfer((s) => s.source);
  const carried = useTransfer((s) => s.carriedIds.length);
  const what = [
    summary.likes && translateUi('transfer.count_likes'),
    summary.playlists > 0 && translateUi('transfer.count_playlists', { count: summary.playlists }),
    summary.albums > 0 && translateUi('transfer.count_albums', { count: summary.albums }),
    summary.artists > 0 && translateUi('replay.share_artist_count', { count: summary.artists }),
    summary.files > 0 && translateUi('transfer.count_files', { count: summary.files }),
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <section className={`${settingsUi.group} p-5`} aria-labelledby="transfer-confirm">
      <h2 id="transfer-confirm" className="text-[15px] leading-5 font-semibold">{translateUi('transfer.confirm_title')}</h2>
      <p className="mt-1 type-callout text-secondary">{translateUi('transfer.confirm_from_to', { source: sourceName(source), target: targetName(summary.target) })}</p>
      <p className="mt-4 type-body">{translateUi(summary.writesAccount ? 'transfer.confirm_account' : 'transfer.confirm_device', { what: what.charAt(0).toUpperCase() + what.slice(1) })}</p>
      {carried > 0 && <p className={`${note} mt-2`}>{translateUi('transfer.already_done', { count: carried })}</p>}
      <div className="mt-5 flex items-center gap-3">
        <button type="button" className={secondary} onClick={() => useTransfer.getState().back()}>{translateUi('transfer.back')}</button>
        <button type="button" className={primary} onClick={() => void useTransfer.getState().confirm()}>
          {translateUi(summary.writesAccount ? 'transfer.confirm_button_account' : 'transfer.confirm_button_device')}
        </button>
      </div>
    </section>
  );
}

/** What is happening to the unit in hand, with how many of its songs are looked up: a long list is seen to move. */
function itemsLine({ unit, items }: Progress): string {
  if (!items || items.stage === 'reading') return translateUi('transfer.reading');
  return translateUi(unit.kind === 'artist' ? 'transfer.artists_of' : 'transfer.songs_of', { done: items.done, total: items.total });
}

function Running() {
  const progress = useTransfer((s) => s.progress);
  const fraction = progress?.fraction ?? 0;
  return (
    <section className={`${settingsUi.group} p-5`}>
      <h2 className="text-[15px] leading-5 font-semibold" aria-live="polite">
        {progress ? (progress.unit.kind === 'likes' ? translateUi('transfer.running_likes') : progress.unit.kind === 'artist' ? translateUi('transfer.running_artists') : translateUi('transfer.running', { title: progress.unit.title })) : translateUi('transfer.preparing')}
      </h2>
      <div className="mt-4 h-1.5 overflow-hidden rounded-pill bg-quaternary" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}>
        <div className="h-full origin-left rounded-pill bg-key-bg transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${Math.max(0.02, fraction)})` }} />
      </div>
      {progress && (
        <p className={`${note} mt-2 flex justify-between gap-3 tabular-nums`}>
          <span>{progress.unit.kind === 'file' ? '' : itemsLine(progress)}</span>
          <span>{translateUi('transfer.unit_of', { index: progress.index + 1, units: progress.units })}</span>
        </p>
      )}
      <p className={`${note} mt-3`}>{translateUi('transfer.stop_note')}</p>
      <div className="mt-4">
        <button type="button" className={secondary} onClick={() => useTransfer.getState().cancel()}>{translateUi('transfer.cancel')}</button>
      </div>
    </section>
  );
}

function Missing({ names }: { names: string[] }) {
  const [open, setOpen] = useState(false);
  const shown = useMemo(() => names.slice(0, 300), [names]);
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} className="inline-flex cursor-pointer items-center gap-1 type-callout text-key " onClick={() => setOpen(!open)}>
        {translateUi('transfer.not_found_count', { count: names.length })}
        <MdKeyboardArrowDown size={14} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className="mt-2 max-h-64 slim-scroll overflow-y-auto rounded-[10px] bg-quaternary/60 px-3 py-2 type-callout text-secondary" aria-label={translateUi('transfer.not_found')}>
          {shown.map((n, i) => (
            <li key={`${i}-${n}`} className="truncate py-0.5">{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Done() {
  const results = useTransfer((s) => s.results);
  const target = useTransfer((s) => s.target);
  const resumable = useTransfer((s) => s.resumable);
  const blocked = results.some((r) => r.error === 'blocked');
  const done = results.filter((r) => r.status === 'done').length;
  return (
    <>
      <section className={`${settingsUi.group} p-5`}>
        <h2 className="text-[15px] leading-5 font-semibold">{translateUi(blocked ? 'transfer.blocked_title' : 'transfer.done_title')}</h2>
        <p className="mt-1 type-callout text-secondary">{blocked ? translateUi('playlists_cloud_saver.search_limited') : translateUi('transfer.done_summary', { done, total: results.length })}</p>
      </section>
      <ul className={`${settingsUi.group} mt-6`}>
        {results.map((r) => (
          <li key={r.unit.id} className={`${settingsUi.row} items-start gap-3`}>
            <span className={`${settingsUi.rowText} min-w-0`}>
              <span className="truncate text-[13px] leading-[18px] font-semibold">{r.unit.kind === 'likes' ? translateUi('transfer.liked_songs') : r.unit.kind === 'artist' ? translateUi('transfer.artists') : r.unit.title}</span>
              {r.status === 'failed' ? (
                <span className={settingsUi.rowDetail}>{translateUi(r.error === 'not_found' ? 'transfer.album_not_found' : 'transfer.failed_unit')}</span>
              ) : (
                <span className={settingsUi.rowDetail}>{r.matched > 0 ? translateUi(r.unit.kind === 'artist' ? 'replay.share_artist_count' : 'transfer.matched_count', { count: r.matched }) : ''}</span>
              )}
              {!!r.unsearched && <span className={settingsUi.rowDetail}>{translateUi('transfer.unsearched', { count: r.unsearched })}</span>}
              {r.missing.length > 0 && <Missing names={r.missing} />}
            </span>
            {r.status === 'done' && r.missing.length > 0 && target === 'device' && r.playlistId && (
              <button type="button" className={secondary} onClick={() => useMatchReview.getState().open(r.playlistId!)}>{translateUi('transfer.review_matches')}</button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex items-center gap-3">
        {resumable && (
          <button type="button" className={secondary} onClick={() => useTransfer.getState().resume()}>
            <MdUndo size={14} className="me-1.5 inline" aria-hidden="true" />
            {translateUi('transfer.retry_failed')}
          </button>
        )}
        <button type="button" className={primary} onClick={() => useTransfer.getState().reset()}>{translateUi('transfer.finish')}</button>
      </div>
    </>
  );
}

export default function TransferPage() {
  const phase = useTransfer((s) => s.phase);
  const source = useTransfer((s) => s.source);
  const error = useTransfer((s) => s.error);
  // While the page is left, the transfer goes on under the player.
  useEffect(() => {
    showTransferOnBanner(false);
    return () => showTransferOnBanner(true);
  }, []);
  return (
    <div className="mx-auto w-full max-w-[760px] pb-[60px] text-(--set-ink)">
      <div className="mx-(--body-gutter) flex min-h-7 items-center gap-2 pt-7">
        <BackButton small fallback="/home" />
        <h1 className="min-w-0 text-[20px] leading-6 font-semibold">{translateUi('transfer.title')}</h1>
      </div>
      <div className="mx-(--body-gutter) mt-4">
        {phase === 'idle' && <p className={`${note} mb-6`}>{translateUi('transfer.intro')}</p>}
        {phase === 'idle' && <Start />}
        {phase === 'loading' && <p className="type-body text-secondary" role="status">{translateUi('transfer.loading', { source: sourceName(source) })}</p>}
        {phase === 'failed' && (
          <section className={`${settingsUi.group} p-5`} role="alert">
            <p className="type-body">{error === 'unreadable' ? translateUi('transfer.unreadable', { source: sourceName(source) }) : translateUi('transfer.error')}</p>
            <div className="mt-4 flex items-center gap-3">
              <button type="button" className={secondary} onClick={() => useTransfer.getState().back()}>{translateUi('transfer.back')}</button>
            </div>
          </section>
        )}
        {phase === 'choosing' && <Choosing />}
        {phase === 'confirming' && <Confirming />}
        {phase === 'running' && <Running />}
        {phase === 'done' && <Done />}
      </div>
    </div>
  );
}
