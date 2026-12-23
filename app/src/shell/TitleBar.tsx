import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useHasReplay } from '@/auden/replay/ui/useReplaySummary';
import { useDjSettings } from '@/auden/dj/settings';
import { useNewPlaylistFlow } from '@/auden/playlists/ui/newPlaylistFlow';
import { t } from '@/auden/backup/ui/i18n';
import { Dialog, DialogButton } from '@/components/Dialog';
import { Menu, MenuItem, MenuSeparator } from '@/components/Menu';
import { MdCropSquare, SfClose, SfEdMinus } from '@/components/icons/mobile';
import { desktop, type EditCommand } from '@/desktop';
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

const windowButton = 'inline-grid h-full w-11 place-items-center text-secondary transition-colors duration-150 ';

/**
 * The window's own bar on Windows and Linux: the menus at one end, minimise, maximise and close at the other, and the
 * whole of it drags the window. The app is laid out below it. macOS has its own buttons and its menu bar.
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

  const pick = (action: () => void) => () => {
    setOpen(null);
    action();
  };
  const go = (to: string) => pick(() => void navigate(to));
  const edit = (command: EditCommand) =>
    pick(() => {
      field.current?.focus();
      controls.edit?.(command);
    });
  const editItem = (command: EditCommand, label: string, keys: string) => (
    <MenuItem onSelect={edit(command)} disabled={!field.current?.isConnected} trailing={keys}>{label}</MenuItem>
  );

  const items: Record<MenuName, () => ReactNode> = {
    file: () => (
      <>
        <MenuItem onSelect={pick(() => useNewPlaylistFlow.getState().open())} trailing="Ctrl+N">{t('menu.new_playlist')}</MenuItem>
        <MenuItem onSelect={go('/transfer')}>{t('menu.transfer')}</MenuItem>
        <MenuItem onSelect={go('/library/folders')}>{t('menu.add_music')}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={go('/settings')} trailing="Ctrl+,">{t('menu.settings')}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={pick(() => controls.close())} trailing="Ctrl+W">{t('menu.close_window')}</MenuItem>
        <MenuItem onSelect={pick(() => controls.quit?.())} trailing="Ctrl+Q">{t('menu.quit')}</MenuItem>
      </>
    ),
    edit: () => (
      <>
        {editItem('undo', t('menu.undo'), 'Ctrl+Z')}
        {editItem('redo', t('menu.redo'), 'Ctrl+Shift+Z')}
        <MenuSeparator />
        {editItem('cut', t('menu.cut'), 'Ctrl+X')}
        {editItem('copy', t('menu.copy'), 'Ctrl+C')}
        {editItem('paste', t('menu.paste'), 'Ctrl+V')}
        {editItem('selectAll', t('menu.select_all'), 'Ctrl+A')}
        <MenuSeparator />
        <MenuItem onSelect={pick(() => focusSearch(navigate))} trailing="Ctrl+F">{t('menu.find')}</MenuItem>
      </>
    ),
    view: () => (
      <>
        <MenuItem checked={sidePanel === 'up-next'} onSelect={pick(() => useUi.getState().toggleSidePanel('up-next'))}>{t('ui.up_next')}</MenuItem>
        <MenuItem checked={sidePanel === 'lyrics'} onSelect={pick(() => useUi.getState().toggleSidePanel('lyrics'))} trailing="L">{t('ui.lyrics')}</MenuItem>
        <MenuItem disabled={!playing} onSelect={pick(() => useUi.getState().setFullScreen(true))} trailing="F">{t('menu.player')}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={pick(() => controls.zoom?.(1))} trailing="Ctrl++">{t('menu.zoom_in')}</MenuItem>
        <MenuItem onSelect={pick(() => controls.zoom?.(-1))} trailing="Ctrl+-">{t('menu.zoom_out')}</MenuItem>
        <MenuItem onSelect={pick(() => controls.zoom?.(0))} trailing="Ctrl+0">{t('menu.zoom_reset')}</MenuItem>
        <MenuSeparator />
        <MenuItem checked={fullscreen} onSelect={pick(() => void desktop?.window?.setFullScreen(!fullscreen))} trailing="F11">{t('menu.full_screen')}</MenuItem>
      </>
    ),
    go: () => (
      <>
        <MenuItem onSelect={pick(() => navigate(-1))} trailing="Alt+←">{t('menu.back')}</MenuItem>
        <MenuItem onSelect={pick(() => navigate(1))} trailing="Alt+→">{t('menu.forward')}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={go('/home')}>{t('pc.home')}</MenuItem>
        <MenuItem onSelect={go('/new')}>{t('pc.new')}</MenuItem>
        {hasReplay && <MenuItem onSelect={go('/replay')}>{t('pc.replay')}</MenuItem>}
        {djTab && <MenuItem onSelect={go('/dj')}>{t('pc.dj')}</MenuItem>}
        <MenuSeparator />
        <MenuItem onSelect={go('/downloads')}>{t('pc.downloads')}</MenuItem>
        <MenuItem onSelect={go('/library/artists')}>{t('pc.artists')}</MenuItem>
        <MenuItem onSelect={go('/library/albums')}>{t('pc.albums')}</MenuItem>
      </>
    ),
    window: () => (
      <>
        <MenuItem onSelect={pick(() => controls.minimize())}>{t('menu.minimize')}</MenuItem>
        <MenuItem onSelect={pick(() => controls.maximize())}>{t(maximized ? 'menu.restore' : 'menu.maximize')}</MenuItem>
      </>
    ),
    help: () => (
      <>
        <MenuItem onSelect={pick(() => setDialog('shortcuts'))}>{t('menu.shortcuts')}</MenuItem>
        <MenuItem onSelect={pick(() => setDialog('about'))}>{t('menu.about')}</MenuItem>
      </>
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
      <div className="title-bar-menus flex items-center gap-0.5 ps-3" role="menubar" aria-label={t('menu.bar')}>
        {MENUS.map((name) => (
          <button
            key={name}
            ref={(el) => void (buttons.current[name] = el)}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === name}
            className="h-7 squircle-[8px] px-2.5 type-callout text-secondary hover:bg-quinary hover:text-primary aria-expanded:bg-quaternary aria-expanded:text-primary"
            // The field being typed in keeps the focus until the menu has noted it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => show(name)}
          >
            {t(`menu.${name}`)}
          </button>
        ))}
      </div>
      <div className="flex-1" />
      <button type="button" className={`${windowButton}hover:bg-quinary hover:text-primary`} onClick={() => controls.minimize()} aria-label={t('menu.minimize')}>
        <SfEdMinus size={16} />
      </button>
      <button type="button" className={`${windowButton}hover:bg-quinary hover:text-primary`} onClick={() => controls.maximize()} aria-label={t(maximized ? 'menu.restore' : 'menu.maximize')}>
        <MdCropSquare size={13} />
      </button>
      <button type="button" className={`${windowButton}hover:bg-red hover:text-white`} onClick={() => controls.close()} aria-label={t('ui.close')}>
        <SfClose size={16} />
      </button>
      {open && at && (
        <Menu key={open} anchor={buttons.current[open]!} at={{ x: at.left, y: at.bottom + 4 }} label={t(`menu.${open}`)} panelClassName="w-80" onClose={() => setOpen(null)}>
          {items[open]()}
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
