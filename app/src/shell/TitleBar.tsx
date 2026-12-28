import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useHasReplay } from '@/auden/replay/ui/useReplaySummary';
import { useDjSettings } from '@/auden/dj/settings';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { t } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import { Menu, MenuItem, MenuSeparator } from '@/components/Menu';
import { MdCropSquare, SfClose, SfEdMinus } from '@/components/icons/mobile';
import { desktop, type EditCommand, type SystemMenuItem, type WindowButton } from '@/desktop';
import { useCurrentPageTint } from '@/lib/usePageTint';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { focusSearch } from './useKeyboardShortcuts';

type WindowState = { maximized: boolean; fullscreen: boolean };
let windowState: WindowState = { maximized: false, fullscreen: false };

function watchWindow(onChange: () => void): () => void {
  const set = (next: WindowState | null) => {
    if (!next) return;
    windowState = next;
    onChange();
  };
  void desktop?.window?.state().then(set, () => {});
  return desktop?.window?.onStateChange?.(set) ?? (() => {});
}

const editable = (el: Element | null): HTMLElement | null =>
  el instanceof HTMLElement && el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, [contenteditable=true]') ? el : null;

const MENUS = ['file', 'edit', 'view', 'go', 'window', 'help'] as const;
type MenuName = (typeof MENUS)[number];
type Item = SystemMenuItem & { run: () => void };
const USUAL_BUTTONS: WindowButton[] = ['minimize', 'maximize', 'close'];

const isTyping = () => editable(document.activeElement) !== null;
function watchFocus(onChange: () => void): () => void {
  document.addEventListener('focusin', onChange);
  document.addEventListener('focusout', onChange);
  return () => {
    document.removeEventListener('focusin', onChange);
    document.removeEventListener('focusout', onChange);
  };
}

const windowButton = 'inline-grid h-full w-11 place-items-center text-secondary transition-colors duration-150 ';

/**
 * The window's own bar on Windows and Linux: the menus at one end, minimise, maximise and close at the other, and the
 * whole of it drags the window. The app is laid out below it. A desktop with a menu bar of its own (Plasma's global menu)
 * gets the menus there instead, and the buttons go where that desktop puts them. macOS has its own buttons and its menu bar.
 */
export function TitleBar() {
  if (!desktop?.windowControls || desktop.platform === 'darwin') return null;
  return <Bar controls={desktop.windowControls} />;
}

function Bar({ controls }: { controls: NonNullable<NonNullable<typeof desktop>['windowControls']> }) {
  const navigate = useNavigate();
  const pageTint = useCurrentPageTint();
  const { maximized, fullscreen } = useSyncExternalStore(watchWindow, () => windowState);
  const sidePanel = useUi((s) => s.sidePanel);
  const playing = usePlayer((s) => s.nowPlaying !== null);
  const hasReplay = useHasReplay();
  const djTab = useDjSettings((s) => s.showTab);
  const chrome = desktop?.systemChrome;
  const native = !!chrome?.menuBar && !!controls.setMenus;
  const typingNow = useSyncExternalStore(watchFocus, isTyping);
  const [open, setOpen] = useState<MenuName | null>(null);
  const [dialog, setDialog] = useState<'shortcuts' | 'about' | null>(null);
  const buttons = useRef<Partial<Record<MenuName, HTMLButtonElement | null>>>({});
  // The field being typed in when a menu opened: the menu takes the focus, and Edit works on that field.
  const field = useRef<HTMLElement | null>(null);

  const show = (name: MenuName) => {
    if (open === null) field.current = editable(document.activeElement);
    setOpen(name);
  };

  // With one menu open, the pointer or the arrow keys go along the bar to the next. The menu's scrim lies over the bar,
  // so the pointer is matched against the buttons' places.
  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      for (const name of MENUS) {
        const r = buttons.current[name]?.getBoundingClientRect();
        if (r && name !== open && e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom) return setOpen(name);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(MENUS[(MENUS.indexOf(open) + step + MENUS.length) % MENUS.length]!);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const command = e.ctrlKey && !e.altKey;
      const run =
        e.key === 'F11' ? () => void desktop?.window?.setFullScreen(!windowState.fullscreen)
        : e.altKey && !e.ctrlKey && e.key === 'ArrowLeft' ? () => navigate(-1)
        : e.altKey && !e.ctrlKey && e.key === 'ArrowRight' ? () => navigate(1)
        : command && e.key === ',' ? () => navigate('/settings')
        : command && e.key.toLowerCase() === 'n' ? () => useNewPlaylistFlow.getState().open()
        : command && e.key.toLowerCase() === 'w' ? () => controls.close()
        : command && e.key.toLowerCase() === 'q' ? () => controls.quit?.()
        : command && (e.key === '+' || e.key === '=') ? () => controls.zoom?.(1)
        : command && e.key === '-' ? () => controls.zoom?.(-1)
        : command && e.key === '0' ? () => controls.zoom?.(0)
        : null;
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controls, navigate]);

  const go = (to: string) => () => void navigate(to);
  const typing = native ? typingNow : !!field.current?.isConnected;
  const edit = (id: EditCommand, label: string, keys: string): Item => ({
    id,
    label,
    keys,
    disabled: !typing,
    run: () => {
      if (!native) field.current?.focus();
      controls.edit?.(id);
    },
  });
  const ui = useUi.getState;
  const menus: Record<MenuName, Array<Item | null>> = {
    file: [
      { id: 'new-playlist', label: t('menu.new_playlist'), keys: 'Ctrl+N', run: () => useNewPlaylistFlow.getState().open() },
      { id: 'transfer', label: t('menu.transfer'), run: go('/transfer') },
      { id: 'add-music', label: t('menu.add_music'), run: go('/library/folders') },
      null,
      { id: 'settings', label: t('menu.settings'), keys: 'Ctrl+,', run: go('/settings') },
      null,
      { id: 'close', label: t('menu.close_window'), keys: 'Ctrl+W', run: () => controls.close() },
      { id: 'quit', label: t('menu.quit'), keys: 'Ctrl+Q', run: () => controls.quit?.() },
    ],
    edit: [
      edit('undo', t('menu.undo'), 'Ctrl+Z'),
      edit('redo', t('menu.redo'), 'Ctrl+Shift+Z'),
      null,
      edit('cut', t('menu.cut'), 'Ctrl+X'),
      edit('copy', t('menu.copy'), 'Ctrl+C'),
      edit('paste', t('menu.paste'), 'Ctrl+V'),
      edit('selectAll', t('menu.select_all'), 'Ctrl+A'),
      null,
      { id: 'find', label: t('menu.find'), keys: 'Ctrl+F', run: () => focusSearch(navigate) },
    ],
    view: [
      { id: 'up-next', label: t('ui.up_next'), checked: sidePanel === 'up-next', run: () => ui().toggleSidePanel('up-next') },
      { id: 'lyrics', label: t('ui.lyrics'), keys: 'L', checked: sidePanel === 'lyrics', run: () => ui().toggleSidePanel('lyrics') },
      { id: 'player', label: t('menu.player'), keys: 'F', disabled: !playing, run: () => ui().setFullScreen(true) },
      null,
      { id: 'zoom-in', label: t('menu.zoom_in'), keys: 'Ctrl++', run: () => controls.zoom?.(1) },
      { id: 'zoom-out', label: t('menu.zoom_out'), keys: 'Ctrl+-', run: () => controls.zoom?.(-1) },
      { id: 'zoom-reset', label: t('menu.zoom_reset'), keys: 'Ctrl+0', run: () => controls.zoom?.(0) },
      null,
      { id: 'full-screen', label: t('menu.full_screen'), keys: 'F11', checked: fullscreen, run: () => void desktop?.window?.setFullScreen(!fullscreen) },
    ],
    go: [
      { id: 'back', label: t('menu.back'), keys: 'Alt+←', run: () => navigate(-1) },
      { id: 'forward', label: t('menu.forward'), keys: 'Alt+→', run: () => navigate(1) },
      null,
      { id: 'home', label: t('pc.home'), run: go('/home') },
      { id: 'new', label: t('pc.new'), run: go('/new') },
      ...(hasReplay ? [{ id: 'replay', label: t('pc.replay'), run: go('/replay') }] : []),
      ...(djTab ? [{ id: 'dj', label: t('pc.dj'), run: go('/dj') }] : []),
      null,
      { id: 'downloads', label: t('pc.downloads'), run: go('/downloads') },
      { id: 'artists', label: t('pc.artists'), run: go('/library/artists') },
      { id: 'albums', label: t('pc.albums'), run: go('/library/albums') },
    ],
    window: [
      { id: 'minimize', label: t('menu.minimize'), run: () => controls.minimize() },
      { id: 'maximize', label: t(maximized ? 'menu.restore' : 'menu.maximize'), run: () => controls.maximize() },
    ],
    help: [
      { id: 'shortcuts', label: t('menu.shortcuts'), run: () => setDialog('shortcuts') },
      { id: 'about', label: t('menu.about'), run: () => setDialog('about') },
    ],
  };

  // The desktop's own menu bar: it gets the menus again only when something in them changed.
  const current = useRef(menus);
  useEffect(() => void (current.current = menus));
  const sent = native ? JSON.stringify(MENUS.map((name) => ({ label: t(`menu.${name}`), items: menus[name] }))) : null;
  useEffect(() => {
    if (sent) controls.setMenus?.(JSON.parse(sent));
  }, [controls, sent]);
  useEffect(() => {
    if (!native) return;
    return controls.onMenuPick?.((id) => Object.values(current.current).flat().find((item) => item?.id === id)?.run());
  }, [controls, native]);

  const windowButtons: Record<WindowButton, () => ReactNode> = {
    minimize: () => (
      <button key="minimize" type="button" className={`${windowButton}hover:bg-quinary hover:text-primary`} onClick={() => controls.minimize()} aria-label={t('menu.minimize')}>
        <SfEdMinus size={16} />
      </button>
    ),
    maximize: () => (
      <button key="maximize" type="button" className={`${windowButton}hover:bg-quinary hover:text-primary`} onClick={() => controls.maximize()} aria-label={t(maximized ? 'menu.restore' : 'menu.maximize')}>
        <MdCropSquare size={13} />
      </button>
    ),
    close: () => (
      <button key="close" type="button" className={`${windowButton}hover:bg-red hover:text-white`} onClick={() => controls.close()} aria-label={t('ui.close')}>
        <SfClose size={16} />
      </button>
    ),
  };

  const at = open ? buttons.current[open]?.getBoundingClientRect() : null;
  return (
    <header
      className="relative z-(--z-web-chrome) flex h-9 items-stretch bg-page select-none data-tint:bg-(--page-tint)"
      data-tint={pageTint ? (pageTint.dark ? 'dark' : 'light') : undefined}
      // While a menu is open a click here closes it: a draggable area would keep the click for itself.
      style={{ WebkitAppRegion: open ? 'no-drag' : 'drag', ...(pageTint ? { '--page-tint': pageTint.background } : {}) } as CSSProperties}
    >
      {chrome?.left.map((name) => windowButtons[name]())}
      {!native && <div className="title-bar-menus flex items-center gap-0.5 ps-3" role="menubar" aria-label={t('menu.bar')}>
        {MENUS.map((name) => (
          <button
            key={name}
            ref={(el) => void (buttons.current[name] = el)}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === name}
            className="h-7 rounded-[8px] px-2.5 type-callout text-secondary hover:bg-quinary hover:text-primary aria-expanded:bg-quaternary aria-expanded:text-primary"
            // The field being typed in keeps the focus until the menu has noted it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => show(name)}
          >
            {t(`menu.${name}`)}
          </button>
        ))}
      </div>}
      <div className="flex-1" />
      {(chrome?.right ?? USUAL_BUTTONS).map((name) => windowButtons[name]())}
      {open && at && (
        <Menu key={open} plain anchor={buttons.current[open]!} at={{ x: at.left, y: at.bottom + 4 }} label={t(`menu.${open}`)} panelClassName="min-w-60" onClose={() => setOpen(null)}>
          {menus[open].map((item, i) =>
            item ? (
              <MenuItem key={item.id} checked={item.checked} disabled={item.disabled} trailing={item.keys} onSelect={() => { setOpen(null); item.run(); }}>{item.label}</MenuItem>
            ) : (
              <MenuSeparator key={i} />
            ),
          )}
        </Menu>
      )}
      {dialog === 'shortcuts' && <Shortcuts onClose={() => setDialog(null)} />}
      {dialog === 'about' && (
        <Dialog title="Auden" description={t('profile.version', { version: __APP_VERSION__ })} onClose={() => setDialog(null)} role="alertdialog" actions={<DialogButton autoFocus onClick={() => setDialog(null)}>{t('menu.done')}</DialogButton>} />
      )}
    </header>
  );
}

function Shortcuts({ onClose }: { onClose: () => void }) {
  const rows: Array<[string, string]> = [
    [t('menu.play_pause'), t('menu.key_space')],
    [t('menu.next'), 'Ctrl+→'],
    [t('menu.previous'), 'Ctrl+←'],
    [t('menu.volume'), '↑ ↓'],
    [t('menu.mute'), 'M'],
    [t('ui.lyrics'), 'L'],
    [t('menu.player'), 'F'],
    [t('menu.find'), 'Ctrl+F'],
    [t('menu.back'), 'Alt+←'],
    [t('menu.forward'), 'Alt+→'],
    [t('menu.full_screen'), 'F11'],
  ];
  return (
    <Dialog title={t('menu.shortcuts')} onClose={onClose} actions={<DialogButton autoFocus onClick={onClose}>{t('menu.done')}</DialogButton>}>
      <dl className="flex flex-col">
        {rows.map(([label, keys]) => (
          <div key={label} className="flex justify-between gap-4 py-1.5 type-body">
            <dt>{label.replace('…', '')}</dt>
            <dd className="text-secondary">{keys}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
